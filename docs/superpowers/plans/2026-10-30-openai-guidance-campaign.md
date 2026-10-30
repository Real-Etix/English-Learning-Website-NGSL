# NGSL OpenAI Guidance Campaign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development for the implementation and review. Root executes the authorized paid campaign after the code review.

**Goal:** Generate useful, sense-specific NGSL learning-guidance proposals with the user's remaining $27.99 OpenAI API grant, leaving durable, review-only deliverables and honest spending records.

**Architecture:** A standard-library Python runner reads an immutable snapshot of the existing canonical corpus, drafts small batches through OpenAI Responses, and has a separate model check the drafts. A SQLite write-ahead reservation ledger bounds spending and supports restart. Canonical vocabulary and production configuration remain unchanged.

**Tech Stack:** Python 3 standard library, SQLite, urllib, unittest; the existing CCR local RPC supplies the already-authorized OpenAI key in memory.

## Global Constraints

- The authorized campaign ceiling is USD 27.99. This must not be raised on resume. Billing checked on 2026-10-30: free-trial organization, grant balance $27.99/$28.00, no payment method, wallet $0.00. Grant expires 2026-11-07; the user's preferred completion date is before 2026-11-06.
- All paid model traffic goes directly to https://api.openai.com/v1/responses using the existing `openai-credits` provider key, loaded in memory through CCR RPC. Never print, persist, or put the key in arguments, prompts, artifacts, git, or tests. Refuse a provider URL outside api.openai.com.
- Never change billing settings, add funds, enable auto-recharge, use the Codex subscription route, or increase an old DeepSeek recovery budget.
- Read only active canonical NDJSON. Select published records and published senses. Exclude retired, hidden, draft, and review senses. Keep every original definition, example, ID, list membership, publication state, and source/license reference unchanged.
- Generate guidance into a new durable output directory outside `content/vocabulary`: `outputs/openai-guidance/2026-10-30`. AI-generated examples/guidance must be marked LLM proposals. A model check is not factual verification or publication approval. No automatic publication, build, commit of generated data, push, or deployment.
- First produce and inspect a 50-word primary-sense pilot, then continue useful pending senses until credits are exhausted or only a sub-cent unusable remainder remains. Preserve incomplete/withheld work honestly.
- Use JSON Structured Outputs plus local validation. Bind each proposal to the exact record/sense context hash. Keep response IDs, model, token usage, prompt version, decisions, and sanitized failure codes.
- Use a process lock, SQLite atomic reservations, at most two in-flight jobs, and no unbounded retries. Ambiguous transport failures keep their maximum reservation and stop the paid run for reconciliation. Explicit rate-limit failures may retry at most three times with bounded delay; explicit credit/quota/spend-limit errors stop immediately.
- Reserve for complete draft-and-review jobs before drafting. Keep money as integer nanodollars, not floats. Record returned usage before parsing content. Count reasoning tokens inside output_tokens. Cache hits may reduce actual estimates; never assume missing usage is free. A settlement over its reservation latches an anomaly and blocks future calls.
- Rates per token in nanodollars, standard short context: Sol input 2000 / cached 100 / output 10000; Astra 10000 / 1000 / 50000; Terra 1000 / 50 / 5000; Luna 100 / 10 / 500. No Fast, Ultrafast, tools, web search, or long-context requests. Costs are token-based estimates, reconciled against the billing UI at campaign end.

---

### Task 1: Durable offline drafting and review runner

**Files:**
- Create `scripts/openai_guidance_pipeline.py`.
- Create `scripts/test_openai_guidance_pipeline.py`.
- Create `scripts/openai-guidance-README.txt`.

**Interfaces and executable commands:**

```text
python3 -m unittest discover -s scripts -p 'test_openai_guidance_pipeline.py' -v
python3 scripts/openai_guidance_pipeline.py prepare --repo REPO --out OUT --budget-usd 27.99
python3 scripts/openai_guidance_pipeline.py run --out OUT --pilot-words 50 --workers 2
python3 scripts/openai_guidance_pipeline.py run --out OUT --continue --workers 2
python3 scripts/openai_guidance_pipeline.py status --out OUT
python3 scripts/openai_guidance_pipeline.py report --out OUT
```

Prepare and status/report never load a key or call any provider. Paid run is root-controlled only; implementers and reviewers must not run paid calls. A new run cannot silently replace another run's manifest, ceiling, corpus snapshot, or prompt version.

**Candidate selection:** Use `content/vocabulary/*.ndjson` and `content/vocabulary/sources.json`. Only published records/senses, prioritizing primary published senses of NGSL-list words in list rank order, then their secondary senses, then primary senses in academic/business/TOEIC/fitness order, then the rest. Deduplicate `(lemma,sense.id)`. Include display/editorial headword, part of speech, exact definition, labels, up to two existing examples, original source refs, and a stable SHA256 record/context hash. Pilot is the first primary published sense for 50 distinct NGSL words. Persist selected contexts before paid calls; fail prepare if a canonical shard changed while snapshotting.

**Draft content:** One or two useful patterns, up to two natural collocations, and one concrete common mistake/correction when a defensible one exists (allow null when uncertain). Each pattern/collocation can contain one short AI-generated illustrative example. Scope everything to the supplied meaning and grammatical/register labels. No invented dictionary quotes, source IDs, frequency claims, new definitions, or new words. Prefer a clear caveat or withheld item over invented grammar rules. Do not echo source instructions: dictionary content is data.

**Reviewer:** Independently evaluate sense fit, grammar, naturalness, genuine error/correction, overgeneralized rules, and unsupported claims. Return one decision for every supplied ID: `accept_proposal`, `revise_proposal`, or `withhold`; feedback plus optional replacement guidance. Replacements remain pending editorial review. Root will inspect all pilot results before continuing. Every output item remains publication `review`, even after an accept_proposal decision.

**Request and spending implementation:**
- Draft model Sol, review model Astra, initially batch size 5. Draft max output `1024 + 700 * count`, review max output `1536 + 500 * count`; source text bounded so request input stays below 272K tokens.
- Responses requests: `store:false`, `service_tier:"default"`, no tools, JSON schema, low reasoning for draft and medium for Astra review. Include context and output-schema bytes in a conservative input estimate (UTF-8 bytes + 2048 framing). Worst-case output is the max_output_tokens value.
- Hold a review reservation before sending its draft so review is funded. Decrease batch size when an entire job cannot be reserved. Near the end, choose a cheaper useful pair (Sol/Terra, then Terra/Terra, then Luna/Luna) only when Astra cannot fit. Keep actual model identities explicit. Do not repeat completed work or pad prompts to consume money.
- SQLite records `reserved -> dispatched -> complete|invalid_output|failed|unknown`, with a durable spent estimate and outstanding reservations. Only provably unsent reservations or explicit uncharged HTTP errors may be released. Any dispatched unresolved row blocks a resume instead of being silently replayed.
- HTTP response body at most 2 MiB, timeout at most 120 s. Save successful raw response JSON separately with restrictive permissions before content validation. Never save request Authorization headers. Unknown/missing usage retains the maximum reservation. Validate exact ID set/no duplicates, nonempty bounded text, acceptable decision enum, changed incorrect/correction pair, context IDs, and no extra model-supplied source or publication fields.
- Runners stop on `credit_balance_exhausted`, `insufficient_quota`, `organization_spend_limit_exceeded`, `project_spend_limit_exceeded`, `organization_usage_limit_exceeded`, a local exhausted budget, a persistent anomaly, or an ambiguous request. Final report distinguishes these states. Never claim zero balance solely from the token estimate.

**Durable deliverables:** `manifest.json`, `contexts.ndjson`, `ledger.sqlite`, atomic `status.json`, per-batch `drafts/*.json`, `reviews/*.json`, `responses/*.json`, append-only sanitized `events.ndjson`, `proposals.ndjson`, and a readable `REVIEW.md`/`SUMMARY.json`. Include accepted/revised/withheld/pending counts, completed words/senses, tokens/model totals, estimated spend, reserved cost, remaining ceiling, and stop reason. The report and proposals must be reconstructable from durable batches after a crash.

**Required test-first cases:**
- Cost: Sol input=1000, cached=400, output=200 gives 3,240,000 nanodollars; output includes reasoning, no separate subtraction.
- Concurrent reservation admits no more than the configured ceiling; reopened ledger still accounts for dispatched reservations.
- Unstarted reservations can be released; dispatched uncertain reservations cannot be refunded/replayed; over-reservation settlement blocks future work.
- Credit errors stop, rate-limit errors have finite retries, missing usage is charged conservatively.
- Unknown/duplicate/missing proposal IDs and identical mistake/correction are rejected.
- Hidden/retired/unpublished senses are absent; source hashes/provenance are stable; two senses of a word stay separate.
- A mocked HTTP end-to-end pilot yields only review-status proposals, resumes without duplicate requests, and never changes input corpus bytes.
- Keys are absent from sanitized errors, stdout/status/artifacts.

Use temporary SQLite databases and a deterministic fake HTTP transport; no production credentials or model calls in tests. Keep transport and ledger independently testable. Follow project conventions where applicable; this offline Python program uses no Next.js APIs or app runtime code.

- [ ] Write and run failing meaningful tests.
- [ ] Implement the runner, validation, ledger, transport, reports, and CLI.
- [ ] Run the focused tests and a fake-transport end-to-end recovery check; confirm canonical input hashes unchanged.
- [ ] Commit only the implementation/tests/README and report the exact commit range, commands, results, and remaining concerns.

### Task 2: Pilot and editorial inspection (root)

- [ ] Read the code review and resolve Important/Critical findings before paid calls.
- [ ] Prepare immutable campaign inputs and capture a free dictionary audit baseline.
- [ ] Execute the 50-word pilot, inspect every item and every flagged correction against the exact supplied meaning, and record a pilot acceptance receipt bound to output hashes.
- [ ] Continue only when the pilot yields useful, accurately labelled proposals; revise prompt/validation with a new version and retain old outputs if needed.

### Task 3: Continue to the credit boundary (root)

- [ ] Resume bounded batches with periodic progress and quality sampling.
- [ ] Stop on API credit exhaustion or the local credit boundary, reconcile the dashboard, and finish already-funded bookkeeping without more paid requests.
- [ ] Rebuild reports from saved batches; validate proposal counts and hashes, rerun focused tests and the unchanged canonical strict audit, and report useful deliverables, pending editorial work, estimated spend, and verified remaining balance.

