# NGSL Vocabulary Galaxy

A **Next.js** app that turns the [New General Service List (NGSL)](https://www.newgeneralservicelist.com/new-general-service-list) family of vocabulary lists into an explorable **3D universe of words**. Every word is a star; every line is a real relationship (synonym, antonym, "level-up" ladder). Learners orbit the galaxy, open a star for a dictionary-style entry, **collect** words into their own space, and explore other people's spaces to discover vocabulary they don't have yet.

It began as a flashcard trainer and was rebuilt around a versioned vocabulary corpus: canonical NDJSON records maintain the learner content and typed relationships that power the graph.

**Live demo:** https://english-learning-website-ngsl.vercel.app

---

## What's in it

- **3D vocabulary galaxy** (raw Three.js progressive constellations) — per list (NGSL, TOEIC, Business, Academic, Fitness) or "All". Orbit, zoom, search, and click a star to fly to it.
- **Evidence-aware word cards** — IPA + UK/US audio from the [Free Dictionary API](https://dictionaryapi.dev/), definitions, examples, the **advanced-word ladder** (`buy → purchase → procure`), synonyms/antonyms, and word family. The Free Dictionary API is not Cambridge Dictionary and its content is never labelled Cambridge.
- **AI assistant** — a floating DeepSeek-powered tutor that writes with a list's real vocabulary, explains/quizzes words, and checks your writing.
- **Collection spaces (Phase 1)** — collect words to earn XP, build **Your Space**, and share it (`/g/<slug>`). Visiting a space highlights the words you *don't* have in magenta.
- **Rarity & leaderboard (Phase 2)** — each word shows how rare it is across explorers; spaces are ranked by XP at `/leaderboard`.

---

## Architecture

### Canonical vocabulary is NDJSON

- `content/vocabulary/*.ndjson` is the only editable source of truth: one JSON vocabulary record per line, distributed across the 32 deterministic shards `00.ndjson` through `1f.ndjson`.
- Every record follows the v1 schema in `content/vocabulary/schema.json`: identity (`schemaVersion`, `lemma`, `display`, `tier`), grammatical/list metadata, source-backed senses and examples, pronunciation, usage guidance, typed connections, domains, and chart/region assignments. Runtime validation lives in `lib/vocabulary/schema.ts`.
- Normalize a lemma by trimming, lowercasing, and collapsing whitespace; its shard is `sha256(normalizedLemma)[0] & 31`, formatted as two lowercase hex digits. Keep records sorted by normalized lemma within each shard.
- `content/vocabulary/sources.json` is the source registry. Each source reference in a record must use a registered ID and retain its factual/provenance status.
- `wiki/raw/` remains the immutable clipping inbox. It is not an active vocabulary source. Markdown conversion code (`lib/vocabulary/legacy-markdown.ts`, `lib/vocabulary/migrate-markdown.ts`, and `scripts/migrate-wiki-to-ndjson.ts`) is **recovery-only**.

### Vocabulary v2 operating contract

Canonical NDJSON is the editable source of truth; this README and `wiki/CLAUDE.md`
describe the operating rules, while `wiki/raw/` is a provenance-only clipping inbox.
Do not use Markdown pages as a second corpus. Source precedence is authored
`curated` content first, then factual imports (`wordnet`, `oewn`, `wiktionary`,
`dictionaryapi`, `tatoeba`), then `llm` drafting provenance. LLM output is never factual evidence by
itself, and all source references must remain attached to the content they support.

Records move deliberately through `draft` (work in progress), `review` (awaiting
editorial decision), `published` (learner-visible), and `hidden` (quarantined or
retained editorial material). Hidden drafts are excluded from public word and graph
artifacts, including public star counts; they remain available to enrichment and
quality audits.

### Normalized learner profile

When a learner selects a word, the app keeps a compatibility-shaped projection of the
canonical record and the Free Dictionary API response, then builds a normalized learner profile. It prioritizes a
verified or factual-source-backed primary meaning, preserves authored examples and
connection glosses verbatim, carries each published sense's exact usage labels into
the drawer and tutor context, labels unsupported content as an AI draft, and allows a
new claim when a trustworthy meaning has either a sourced example or an explicit,
current limited-example review. This
detail remains demand-loaded and is not included in the galaxy manifests.

Claims are for one exact selected canonical sense, not merely the word. The record
and sense must both be published, the definition must be complete, the sense must be
factual-source-backed (or verified under the established editorial rule), and that
same sense needs a sourced example unless it has a content-bound `meaningReview`
approval under `limited-examples-v1`. Meaning-only releases use definition quizzes;
the drawer labels limited examples and disables sentence practice until a sourced
example is reviewed. Server practice endpoints enforce the same restriction.
A published connection is learner-facing only
when its target is also published and it has an authored, non-empty gloss; unreviewed
and hidden connections stay editorial debt rather than public guidance.

The 1 December 2026 API-content release adds explicitly labelled `aiLearning`
supplements to 3,257 exact senses, plus 152 AI-voice recordings. At the user's
request, model review recommendations do not gate this publication. The latest
non-empty November text is used, with 75 October proposals filling otherwise
empty cards; 260 campaign records contain no learning text. Supplements retain
`editorialReview: "not-reviewed"`, stay separate from factual examples and the
meaning-review snapshot, and cannot unlock claims or sentence practice. Earlier
source-reviewed guidance is preserved. See
[`content/releases/2026-12-01-api-learning.json`](content/releases/2026-12-01-api-learning.json)
for the complete release disposition. `python3 -B scripts/publish_api_learning.py`
checks the saved inputs without writing; `--apply` imports the release and copies
the recordings. The original campaign evidence remains in `outputs/`.

### From NDJSON → generated learner artifacts (build-time)
`npm run build:graphs` reads the canonical corpus and pre-computes graph JSON, word shards, and progressive galaxy assets. Pages read the generated lite graphs (`lib/wiki/graph-store.ts`), and word detail is fetched per-click via `/api/word/[lemma]`.
> ⚠️ **After any canonical vocabulary change, run `npm run build:graphs` and commit the generated artifacts**, or the deployed galaxy can be stale.

### Progressive Star Atlas delivery
- The production `/network/[listSlug]` route is **manifest-only on the server**. It embeds a list manifest, not the whole chart graph.
- `npm run build:graphs` emits both the server graph JSON and the public progressive assets under `public/generated/galaxy/`:
  - one manifest per list
  - chart shards
  - search catalogs
  - optional full-list binaries
- `components/network/star-atlas.tsx` mounts the active client atlas: raw Three.js `ProgressiveStarEngine` plus `GalaxyController`, `ChartShardStore`, and `GalaxySearchCatalog`.
- The server/client boundary carries a compact manifest only; the first paint is a tiny CSS observatory shell with one lightweight chart proxy per manifest chart, then the controls and renderer boot after the browser is idle. `galaxy:constellation-visible` measures that first CSS constellation paint, while the deferred Three.js first frame is tracked separately at `galaxy:renderer-visible`. Chart shards and search catalogs are loaded lazily, and the **full** binary is never requested unless the learner explicitly opts into full-list mode.
- Full mode is optional and scoped to the selected list. Returning to constellation view drops back to the lighter progressive path.
- After chart names, canonical vocabulary, or generated search data change, rebuild the galaxy assets with `npm run build:graphs` and commit the refreshed outputs.

### User data → Postgres
Collections are per-user and mutable, so they live in **Postgres** (via **Prisma 7** with the `@prisma/adapter-pg` driver). Identity is an anonymous `ownerToken` cookie — no login. Models: `Collection`, `CollectedWord` (`prisma/schema.prisma`). Canonical vocabulary remains in Git; only "who collected what" is in the DB.

---

## Scripts

```bash
# Canonical vocabulary pipeline
npm run lint:vocabulary      # validate schemas, shards, sources, links, and reciprocity
npm run audit:dictionary     # read-only quality totals and per-list coverage
npm run audit:dictionary -- --strict # fail only published-content release blockers
npm run build:graphs         # regenerate committed word, graph, and galaxy artifacts
npm run validate:vocabulary-migration # recovery parity check while legacy Markdown is available
npm run migrate:vocabulary -- --source=<legacy-pages> --out=<output> --force # RECOVERY-ONLY
npm run seed:spaces          # seed curated public explore-spaces (needs a DB)

# App
npm run dev                  # local dev
npm run build && npm start   # production
npm test                     # vitest (xp + graph logic)
npm run test:e2e             # progressive browser flow checks (Playwright)
npm run test:perf            # throttled browser performance gates (Playwright)
npm run lint
```

### Reviewed vocabulary enrichment

Canonical vocabulary lives in `content/vocabulary/*.ndjson`; edit those records, never generated output. To preview a local enrichment without changing files, run:

```bash
npm run enrich:vocabulary -- --stage=ngsl --limit=20 --dry-run
```

After an intentional local enrichment, run `npm run lint:vocabulary`,
`npm run audit:dictionary`, `npm run audit:dictionary -- --strict`, `npm test`, `npx tsc --noEmit`, `npm run lint`,
`npm run build:graphs`, and `npm run build`. `build:graphs` regenerates the
committed graph data, public galaxy assets, and `data/generated/vocabulary/`
word shards (including that directory's manifest).

For production enrichment, manually run the **Vocabulary enrichment** GitHub
Actions workflow. Configure `LLM_API_KEY` as a repository Actions secret; set
`LLM_BASE_URL` and `LLM_MODEL` as optional repository variables. Keep
`dry_run` enabled to validate the full pipeline without creating a branch or
pull request. With `dry_run` disabled, the workflow validates every changed
or deleted path, then opens one `automation/vocabulary-<run-id>` pull request
only when validated changes exist. Review that PR before merging; the workflow
never pushes to the default branch. Review the generated diff and merge the PR only after the canonical records and generated artifacts are acceptable.

Enrichment works core-first in deterministic NGSL/Academic/Business/TOEIC/Fitness
order, with supported hidden advanced drafts last. Use the workflow’s required
`limit`, `max_input_tokens`, and `max_output_tokens` budgets; do not raise them to
force a larger batch. Before proposing changes it captures JSON strict-audit and
vocabulary-lint baselines. The strict-audit gate blocks both a category increase and
any newly introduced strict violation identity; the lint gate permits unchanged or
reduced inherited errors but rejects new error identities or malformed/crashed lint
output. This permits review PRs that reduce inherited debt without permitting new
debt. The ordinary `npm run lint:vocabulary` and `--strict` audit remain local release
gates: `--strict` fails for every remaining blocking category—published placeholders,
unsupported published senses (including stale meaning reviews), otherwise-claimable
senses lacking sourced examples without an approved limited-example exception,
public connections to hidden or missing targets, and learner-facing connections
without glosses. Missing optional patterns or mistakes, plus hidden/unreviewed debt,
are reported but non-blocking.

### Limited-example releases

`content/vocabulary/limited-example-release.json` pins individually reviewed senses
and the pre-release record hashes. `meaningReview` stores the policy, review date,
rationale, and an exact content snapshot binding the headword, editorial scope,
definition, attribution, examples and guidance. It is an editorial receipt, not a
cryptographic signature. Editing those fields requires renewed review. It never
makes AI-only evidence factual or overrides an archive.

```bash
node --import tsx scripts/release-limited-examples.ts          # preview the explicit manifest
node --import tsx scripts/release-limited-examples.ts --write  # apply; repeat runs are no-ops
npm run build:graphs
```

The offline applicator uses the recovery worker lock, validates all selected
records before writing, and backs up changed records under
`.cache/vocabulary-repair/limited-example-release-v1/`. Unselected senses are hidden,
not deleted; source text and relationship statuses are preserved. The drawer does
not mix unreviewed live dictionary alternatives into these specifically reviewed
entries. No API calls or database migration are needed.

The first two 2026-10-16 local releases approved 54 advanced words (53 meaning-only and
one with sourced examples). The first released 26 words and withheld four. The
follow-up reviewed all 49 then-hidden words with newly extracted free-text usage
qualifiers, released 28, and withheld 21. Its exact sense choices, learning scopes
and withholding reasons are in
`content/vocabulary/usage-evidence-review-2026-10-16.json`. Original candidate
meanings and examples remain preserved but hidden; the new meaning-only versions
retain relevant source qualifiers without promoting unreviewed examples or links.
At that checkpoint there were 10,906 public records and 1,209 hidden advanced records;
the 115 unclaimable core words are unchanged. New releases are searchable in
**All words** as unconnected stars until their relationships receive separate
review. This local result does not imply a Vercel deployment.

The subsequent free-only backlog review is complete. Batches **001–031** give all
1,209 words explicit decisions: **753 further releases, 456 withheld, none
pending**. The final 430-word continuation released 279 and withheld 151. That
checkpoint had **11,659 public / 456 hidden advanced** records. Reviewed batches,
reasons, exact source sense IDs and pinned
record hashes are tracked under `content/vocabulary/free-review-batches/`.
Original source prose/examples and connection statuses are preserved; the new
meaning-only versions are claimable but do not unlock sentence practice. No new
official memberships or relationships are invented. See
`docs/superpowers/plans/2026-10-16-remaining-free-review.md` for verification and
the retained audit trail. Withheld words have final review decisions, not publication
approval: unresolved identities, unclear definitions and inappropriate specialist
senses remain hidden. No commit, push or deployment was made by this review.

The subsequent spelling/phrase/dictionary-matching pass assessed those 456 holds
and released **130 more words**, leaving **326 hidden**, including the same six
archives. That checkpoint had **11,789 public records**. Of those releases,
36 have corrected display headwords; all stable IDs are preserved. Explicit
dictionary form/variant links are joined to individually reviewed base meanings,
with both source texts and attributions retained. Original examples, official list
membership, prior public/core content and connection statuses are unchanged.
All 130 new meanings support claims but **not sentence practice**. They are
searchable in **All words**; this pass does not approve their old suggested links
or add them to official lists. Decisions are in
`content/vocabulary/matching-review-batches/001.json`–`008.json`; see
`docs/superpowers/plans/2026-10-16-spelling-matching-repair.md` for the audit trail.
Only cached/local evidence and bounded free sources were used. No paid calls,
commit, push or deployment are part of this pass.

The next spelling/definition follow-up reviewed all 326 remaining records and
released **92 more**, leaving **234 hidden**, including the six archives. The local
corpus at that checkpoint had **11,881 public records**. Seven further display spellings were
corrected, without changing stable IDs. Short derivative definitions are clarified
with explicitly named, individually reviewed base-word definitions; both exact
source texts and their attributions are retained. Ambiguous senses, identity
collisions, unclear definitions and unrelated specialist meanings stay hidden.
All 92 releases support meaning-based claims, not example-dependent sentence
practice, and are searchable in **All words** without promoting their old links.
Decisions are in `content/vocabulary/definition-review-batches/001.json`–`006.json`;
see `docs/superpowers/plans/2026-10-16-definition-followup.md` for verification.
Only free sources were used. Changes remain local, with no commit, push or deployment.

The final review and user-approved discard pass assessed those 234 holds:
**11 more words were published and 223 unresolved entries were retired** from
the active NDJSON library. The active corpus now contains **11,892 public records
and no hidden advanced records**. The 115 unclaimable core words remain unchanged;
publication does not mean that every core word is claimable. New releases support
meaning-based claims only and are searchable in **All words**. NHGRI and NLM MeSH
provide two individually reviewed, attributed glossary definitions; other releases
use the existing free dictionary evidence. Source wording and qualifiers remain
preserved, including the obsolete label on *negatron*.

The discard also removed 1,046 **unpublished** incoming links to the retired IDs.
All published relationships, official memberships, retained IDs, definitions and
examples are preserved. The 223 retired records (including the six earlier
archives), indexed incoming links and original metadata are recoverable from
`content/vocabulary-retired/2026-10-16/archive.json` (3.84 MiB, about 4 MB). They are not
runtime vocabulary or an enrichment backlog. See that directory's `README.md`
for guarded recovery instructions and
`docs/superpowers/plans/2026-10-16-final-review-and-retirement.md` for checks.
Historical review batches remain an audit trail, not commands to rerun against
the reduced corpus. This pass makes no paid calls, database changes, commit,
push or deployment.

Read the audit’s global and per-list totals as coverage, not generated content: it
counts publication state, sense evidence/examples, usage debt, connection status,
advanced quarantine, claim readiness, provider coverage, and strict blockers. Its
JSON report also contains a deterministic, sorted `strictViolations` identity list.
Audit never calls dictionary, LLM, or other remote providers.

Never commit `.env` files or put `LLM_API_KEY` in workflow arguments, logs,
or generated artifacts. The workflow passes the key only through a masked
environment variable and rejects any diff outside canonical vocabulary or its
generated graph, word, and galaxy outputs.

### Local source-backed advanced verification

Run this verifier locally only; it does not run in Vercel. The first successful
invocation atomically saves an active batch inside the selected cache root. Dry
runs and writes thereafter replay that exact batch, so a write cannot advance to
the next hidden words. To begin a later batch, delete only
`.cache/vocabulary-verification/active-batch-v3.json`; retain the provider/model cache.
Offline fixture state uses a digest-named directory below `fixture/`, so one fixture
cannot reuse another fixture's evidence or pin synthetic words for a later live run.
`--write` is rejected until a successful dry-run has created the live active-batch
manifest. A live run with a provider, model, or budget failure writes its report but
does not create that manifest and therefore cannot authorize `--write`. That manifest pins the limits, concurrency, model/endpoint identity,
fixture digest (when used), and expected post-verification record hashes. A changed
configuration, changed fixture, or recomputed outcome fails closed before persistence.
If canonical persistence succeeds but graph generation fails, rerun the identical
`--write` command; the manifest keeps the graph build pending until it completes.

```bash
# Offline, zero-cost integration check
npm run verify:advanced -- \
  --fixture=scripts/fixtures/vocabulary-verification/source-backed-batch.json \
  --report=.cache/vocabulary-verification/fixture-report.json

# Live dry-run; canonical NDJSON remains untouched
npm run verify:advanced -- \
  --limit=25 \
  --concurrency=3 \
  --max-source-requests=100 \
  --max-input-tokens=20000 \
  --max-output-tokens=8000 \
  --report=.cache/vocabulary-verification/latest-report.json

# Apply the exact cached batch and rebuild generated artifacts
npm run verify:advanced -- \
  --limit=25 \
  --concurrency=3 \
  --max-source-requests=100 \
  --max-input-tokens=20000 \
  --max-output-tokens=8000 \
  --report=.cache/vocabulary-verification/latest-write-report.json \
  --write
```

Word publication and connection publication are independent: a dictionary-backed
meaning with a sourced example may be published even if a proposed advanced-word
relationship remains ambiguous. Uncertain connections stay unreviewed; rejected
connections are hidden in both directions. The model selects supplied facts; it
does not manufacture meanings or examples to make a word pass.

Review canonical NDJSON and regenerated artifacts in Git. The cache, active-batch
manifest, and reports are disposable and must not be committed. Uncertain records
stay hidden.

### Bounded, resumable corpus repair

```bash
npm run repair:vocabulary                 # counts only; no writes or paid calls
npm run repair:vocabulary -- --write --limit=25 # pilot; at most 25 more records
npm run repair:vocabulary -- --write       # resume the pinned queue
```

This local runner checks original list entries in NGSL/Academic/Business/TOEIC/Fitness
order, deduplicates shared words, then revisits hidden advanced words. It uses
WordNet's exact-lemma/POS definitions and native examples first, reuses cached
Tatoeba evidence, and calls DeepSeek Flash only for finite sense/sentence matching.
DictionaryAPI is deliberately omitted while unhealthy. No relationships are
automatically promoted by this repair.

A single worker processes batches of 25 with concurrency 3. The fixed **16 CNY**
ceiling is below the owner's approved 17 CNY budget. Before each paid request the
runner persists a worst-case reservation using peak, uncached prices; failures and
interrupted calls retain that reservation. Confirmed token usage may reduce the
charge. Resuming does not reset spending or repeat a reserved request. Prices must
be checked before reusing this runner for a separately authorized future campaign.

**Do not delete `.cache/vocabulary-repair/` during the campaign.** Its ignored ledger,
worker lock, pinned candidate list, source cache, and checkpoint prevent duplicate
charges and preserve unresolved outcomes. Unlike generated graph assets, this
state is not disposable until the campaign and spending reconciliation are over.

The report separates visited, repaired, ready and unresolved words. Incomplete
core entries retain their list membership and searchable stars, but their senses
are not claimable. Unsupported advanced entries remain hidden. Completing the
queue does not mean every word passed, and a clean strict audit is not a measure
of complete dictionary coverage. Rebuild generated assets and run the release
checks above before committing/pushing repairs.

### Additional dictionary recovery

The approved follow-up campaign targets only the first pass's **444 unclaimable
core words and 1,637 hidden advanced words**. It does not regenerate the corpus.

```bash
npm run recover:vocabulary                 # counts only; no network or writes
npm run recover:vocabulary -- --pilot --write # inspect the fixed 25-word pilot
npm run recover:vocabulary -- --write       # requires the pilot review marker
npm run review:recovered-vocabulary -- --flags # model suggestions only; no content edits
npm run review:recovered-vocabulary -- --apply # offline; every flag needs an agent decision
```

The runner imports exact, attributed text from Simple English Wiktionary and
targeted English Wiktionary entries via Kaikki, falling back to WordNet senses
and attributable Tatoeba sentences. It excludes external quotations and bare
inflection pointers, checks exact headwords and sense-specific parts of speech,
and gives core function words conventional learner grammar labels by selecting
an appropriate source sense—not by rewriting that source. DeepSeek selects
supplied indexes and independently checks the selected sentence/meaning; it
never writes definitions or examples in this workflow.

Definitions and examples retain separate source, contributor, and licence links
in the learner drawer. Wiktionary imports carry CC BY-SA 4.0 attribution; accepted
Tatoeba rows retain their explicit sentence licence and author. No audio or
external literary quotations are imported by this campaign.

State lives under `.cache/vocabulary-repair/recovery-v2/`, but **spending remains
in the original `spend.json` with the same cumulative 16 CNY cap**. There is one
shared worker lock, a 250 MiB retained-source-cache cap, batches of 25, concurrency
3, bounded public-source requests, and a write-ahead batch journal for safe resume.
Transient failures can be retried at most three times; uncertain content is not
forced into publication. A reviewed pilot report hash in `pilot-review.json` gates
the full run. See the approved recovery spec and implementation plan in
`docs/superpowers/` before resuming or starting any separately funded campaign.

Before release, a model flags possible problems in every recovered pair, including
grammatical prose and narrower sense restrictions. It uses the same lock and
spending ledger, and cannot run before every pinned word has an assessment.
Calibration exposed false rejections of valid definitions and complete short
sentences, so model suggestions are **not automatic publication decisions**.
The user approved agent editorial review: every flagged pair requires a keep or
quarantine decision with a reason, bound to the exact record hash. Missing or stale
decisions stop application before vocabulary is changed. Agent review may also
quarantine problems missed by the model. The old automatic `--write` is disabled.

Rejected senses retain their exact text, source metadata and IDs but are
unpublished; advanced records return to hidden status. Hash-bound receipts and
a separate write-ahead journal make this pass resumable. Do not rebuild or deploy
until final editorial review and the source-integrity audit are complete.

The completed 2026-10-13 recovery pass assessed all 2,081 candidates and recovered
329 core plus 374 advanced words. After conservative editorial withholding, 115
core words remained unclaimable and 1,263 advanced words remained hidden at that
checkpoint. Every model
flag and 90 additional pairs were reviewed by the agent; the final review is not
an assertion that every source sentence is flawless. Exact source text and old IDs
remain preserved. See the dated implementation plan for outcomes and checks.

### Free evidence and topic review

The 2026-10-16 pass adds **Open English Wordnet** (`oewn`) as a factual,
review-only source. Its exact-member API supplies attributed definitions and
member-specific examples; it does not automatically publish a word. Existing
Wiktionary cache can also supply sense-specific lexical relationships for review,
but these are not automatically turned into galaxy edges or invented collocations.
The extractor also retains exact grammatical/register tags, topic labels, raw
usage tags and sense qualifiers (for example, `indebted`: `usually`, `with to`).
Each `wikiUsage` item is marked `review` and carries its sense ID, original field,
scope and source hash. Entry-wide free-form notes and related phrases are not
assigned to arbitrary senses. External quotations remain excluded from examples.

These are historical assessment commands for the original pinned cohort, **not
commands to rerun after the final retirement**. The old cohort includes IDs now
deliberately absent from the active library; its manifests and caches are retained
only for audit/recovery. Do not reimport retired entries automatically.

```bash
node --import tsx scripts/assess-free-vocabulary.ts
node --import tsx scripts/assess-free-vocabulary.ts --max-source-requests=25
node --import tsx scripts/assess-free-vocabulary.ts --write
```

The original default was offline assessment with no vocabulary writes. The optional public
source pilot needs no credentials and makes no LLM calls. It uses bounded responses,
sequential requests, a cache cap and the existing recovery worker lock. The script
requires the local recovery-v2 checkpoint/cache; it is not a Vercel runtime task.
Reports and new cached evidence live in `.cache/vocabulary-repair/free-improvement-v1/`.
Report rows retain the **historical** recovery `blocker` and separately show
`currentVisibility` (`published`, `hidden`, or `archived`) at assessment time.
The pinned 1,263-word cohort is not the current hidden count: the initial releases
published 54 words, backlog batches 001–031 published another 753, the matching
repair released 130 more, the definition follow-up released 92, and the final
review released 11. This cohort now has **1,040 public / 223 retired / 0 pending
hidden** records. In historical reports, `currentHidden` included the six archived
records; they are now part of the recoverable retirement copy instead.

`content/vocabulary/editorial-decisions.json` holds explicit record-hash-bound
reviews. `--write` applies only those decisions and appends selected factual senses
in **review**, preserving previous source text. Stable `lemma` IDs stay unchanged;
`editorial.headword` repairs display/forms and the live dictionary lookup spelling.
`editorial.scope` restricts advanced extensions to appropriate lists or recoverably
archives them. It never changes official list membership, and archived records
cannot flow into public artifacts even if another tool sets them to published.

The initial pass repaired 16 headwords and recorded 29 included scopes plus six
archives across 39 records, without publishing words. The first limited-example
release left 1,237 advanced records hidden; the follow-up released another 28,
leaving 1,209 hidden before the now-completed backlog pass. The refreshed offline
assessment at the matching-repair checkpoint retained 3,988 usage evidence items
across 739 words (176 hidden at that checkpoint), including 51 words with raw usage
tags or qualifiers. Evidence extraction alone is not a publication approval;
only explicit reviewed decisions are applied. The 115 unclaimable core words are
unchanged.
Core list-specific sense mismatches
(such as the music sense of Fitness's `crossover`) remain a separate review task.

### Recovery-only Markdown migration

`pre-ndjson-vocabulary` is a local recovery tag at the last commit containing the active Markdown corpus. Do not push it. If recovery is necessary, inspect or check out that tag, then run `npm run migrate:vocabulary` against a copied legacy `wiki/pages` directory to regenerate a separate NDJSON output. Do not revive Markdown as an active source or overwrite the canonical corpus without review.

---

## Local setup

```bash
npm install
```

**1. A local Postgres** (for collection/space features). Easiest via Docker:
```bash
docker run -d --name ngsl-pg -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=ngsl_mood_trainer -p 5432:5432 postgres:16
```
(If it stops after a sleep: `docker start ngsl-pg`.)

**2. Environment** — copy `.env.example` → `.env` and fill in:
```
DATABASE_URL="postgresql://YOUR_USER:YOUR_PASSWORD@localhost:5432/ngsl?schema=public"
LLM_API_KEY="sk-…"                       # DeepSeek key (for AI chat + enrichment)
LLM_BASE_URL="https://api.deepseek.com/v1"
LLM_MODEL="deepseek-v4-flash"
```

**3. Create tables + run:**
```bash
npm run db:push
npm run seed:spaces      # optional: curated spaces to explore
npm run dev              # http://localhost:3000
```

---

## Deploy (Vercel + Neon)

1. **Hosted Postgres** — connect **Neon** to the Vercel project (auto-sets `DATABASE_URL`, pooled). Create tables once against the **direct** connection string:
   ```bash
   DATABASE_URL="<neon-DIRECT-url>" npm run db:push
   DATABASE_URL="<neon-DIRECT-url>" npm run seed:spaces
   ```
2. **Env vars on Vercel** (Production): `DATABASE_URL` (pooled), `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`.
3. **Push** — `postinstall` runs `prisma generate`; canonical NDJSON and the derived graph JSONs are committed, so builds do not scan per-word source files at request time.

> The Chrome **clipper** (`extension/`) is a local authoring tool — it writes to the filesystem, which Vercel's read-only FS doesn't allow.

---

## Tech stack

- **Next.js 16** (App Router), **React 19**, **TypeScript**, **Tailwind v4**
- **Three.js** progressive renderer (galaxy), **WordNet** via `wordpos` (offline defs/edges)
- **DeepSeek** (OpenAI-compatible) for enrichment + chat, via `scripts/llm-client.ts`
- **Prisma 7** + **PostgreSQL** (`@prisma/adapter-pg`)
- **Vitest** for the pure core logic, **Playwright** for production browser and performance verification
- **tsx** for the CLI pipeline scripts

---

## License and data

List **content** comes from NGSL-family sources; check each list's **license** on [newgeneralservicelist.com](https://www.newgeneralservicelist.com/) before redistributing. Definitions/relations use **WordNet** (Princeton), imported **Wiktionary** text (CC BY-SA 4.0), and legacy **Free Dictionary API** evidence; examples cite their dictionary or **Tatoeba** source where applicable. Source and licence metadata are retained in canonical records and displayed beside recovered content. Model-generated proposals remain distinguishable from factual sources. Applicable source terms still govern redistribution.
