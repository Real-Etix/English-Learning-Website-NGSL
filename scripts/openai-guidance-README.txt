OFFLINE OPENAI LEARNER-GUIDANCE CAMPAIGN

This standard-library Python runner reads canonical vocabulary without modifying it.
Every generated item is an LLM proposal with publication_status=review and pending
human editorial review. Model acceptance is neither factual verification nor
publication approval. No app runtime, build, publication, push or deployment runs.

Commands (from repository root):
  python3 -m unittest discover -s scripts -p 'test_openai_guidance_pipeline.py' -v
  python3 scripts/openai_guidance_pipeline.py prepare --repo . --out outputs/openai-guidance/2026-10-30 --budget-usd 27.99
  python3 scripts/openai_guidance_pipeline.py run --out outputs/openai-guidance/2026-10-30 --pilot-words 50 --workers 2
  python3 scripts/openai_guidance_pipeline.py status --out outputs/openai-guidance/2026-10-30
  python3 scripts/openai_guidance_pipeline.py report --out outputs/openai-guidance/2026-10-30

ROOT-CONTROLLED PAID EXECUTION ONLY. Implementers/reviewers must never run the paid
commands. After the root inspects ALL 50 pilot words and their source senses:
  python3 scripts/openai_guidance_pipeline.py run --out outputs/openai-guidance/2026-10-30 --continue --workers 2
The --continue command records the operator's decision to continue after inspection;
it requires the complete prepared pilot to have reviews. Re-running the pilot does
not repeat completed requests. At most two independent draft/review jobs run at once.

Prepare, status, report and tests never load a key or call a provider. Prepare refuses
nonempty output directories and output paths inside content/vocabulary. The maximum
ceiling is USD 27.99, stored as integer nanodollars; neither prepare nor resume can
raise it. The run validates its prompt version, fixed model/rate table, context hash
and ledger ceiling. Contexts are persisted before paid traffic; the canonical shard
and registry hashes are checked before/after snapshot selection. Subsequent work
uses that immutable snapshot, not edited live dictionary text.

Selection: published records and senses only, excluding archived/retired records.
First published sense means the primary sense, including uncommon meanings of
familiar words. Order: primary NGSL senses by rank, secondary NGSL senses by rank,
then academic/business/TOEIC/fitness primary senses, then the rest. Two senses of a
word remain distinct. Exact definitions, POS, labels, display/editorial headwords,
up to two original examples, source refs and full-record/context hashes are retained.
The complete source/license registry is saved in the manifest. A pilot selects the
first primary published sense for 50 distinct NGSL words (fewer only for small test
corpora). Do not substitute familiar modal/conjunction meanings for noun senses.

Models and rates (nanodollars per token: input / cached input / total output):
  gpt-6.1-sol   2000 / 100 / 10000
  gpt-6-astra   10000 / 1000 / 50000
  gpt-6.1-terra 1000 / 50 / 5000
  gpt-6-luna    100 / 10 / 500
The fixed table and immutable prompt/manifest version stay unchanged. Cache-write
pricing uses the separate accounting version cache-writes-v2-20261030. Total input
includes disjoint ordinary input, cached reads and writes. Exact integer cost is:
  (input-cached-writes)*input_rate + cached*cached_rate
  + ttl_30m_tokens*(input_rate*5//4) + ttl_12h_tokens*(input_rate*5//2)
  + output_tokens*output_rate
Write rates are total prices, not surcharges. Missing cache_write_tokens means zero;
writes without lifetime details use this campaign's default 30-minute lifetime.
When lifetime details are supplied, both nonnegative integer counts must sum to
writes. Invalid counts or cached+writes greater than input trigger conservative
maximum charging. Output already includes reasoning; do not charge it again.
Official reference: https://developers.openai.com/api/docs/guides/prompt-caching
Draft reasoning is low; Astra review reasoning is medium. Initial batches contain
five senses. Draft max output is 1024+700*count, review is 1536+500*count. Responses
requests use store:false, service_tier:default, no tools and strict JSON Schema.
Every request pins prompt_cache_options.ttl to 30m. Reservations price every
conservatively estimated input token at the 30-minute write rate (input_rate*5//4),
plus maximum output at the output rate, without assuming any discounted reads.
Draft and review schemas restrict IDs and context hashes to the supplied immutable
batch values. Local validation still requires the exact ID set without duplicates
and each ID's matching hash; a mismatch stops the run and is never auto-repaired.
The complete serialized request (including schema/context) plus 2048 framing bytes
is estimated at ONE TOKEN PER UTF-8 BYTE. Review reservation additionally covers
20,000 bytes per proposal (above every locally validated guidance maximum).
Requests at or above 272,000 conservatively estimated input tokens are refused.

Both stages are reserved atomically before drafting. Smaller Astra jobs are tried
before cheaper Sol/Terra, Terra/Terra and Luna/Luna jobs. Actual settlements release
unused reservations; pending in-flight settlements finish before declaring the
remaining local budget unusable. Output_tokens already includes reasoning tokens.
Missing/invalid usage is charged at the maximum reservation, never treated as free.
Spend estimates cannot establish zero provider balance. Reconcile against billing.

Only brand-new ledgers record the current accounting version automatically. Opening
an existing ledger never marks it upgraded, including reopening with its ceiling.
Missing or different versions block run, reserve_pair and dispatch before paid
traffic. There is no override. Root must back up SQLite, reprice saved actual usage
and conservative unknowns, save a migration receipt and atomically set the version
after reconciliation. Implementers must not migrate real campaign data. Status and
report remain available without credentials and show current/required accounting
versions and accounting_reconciliation_required; old spend remains unreconciled
until root completes that migration. The authorized USD 27.99 ceiling never changes.

Credentials: paid run obtains the existing openai-credits key in memory using the
local CCR service URL/query token and getConfig RPC. It refuses any provider base
other than https://api.openai.com/v1. All model traffic goes directly to
https://api.openai.com/v1/responses. It does not start/reconfigure the gateway,
change billing, add funds, or route via the Codex subscription. No key is printed,
persisted, placed in CLI arguments or prompts. Redirects are refused; response body
size is limited to 2 MiB and network timeout to 120 seconds. Provider error messages
are discarded. Successful response JSON is saved privately before content validation.

Durability and stop rules:
  manifest.json / contexts.ndjson: run configuration and immutable source snapshot.
  ledger.sqlite: atomic reservations, dispatches, usage, response IDs and transitions.
  responses/*.json: raw envelopes, including incomplete/rejected content responses.
  drafts/*.json / reviews/*.json: locally validated batches with model/usage/version.
  events.ndjson: sanitized transitions appended from authoritative SQLite records.
    A final record without a newline is atomically replayed from SQLite after a
    torn append; malformed complete records still require reconciliation.
  proposals.ndjson / REVIEW.md / SUMMARY.json / status.json: reconstructable reports.
All generated files use restrictive permissions and atomic replacement where needed.
A process lock prevents competing mutators of one campaign directory.

reserved -> dispatched -> complete | invalid_output | failed | unknown
Only provably unsent reservations or explicit uncharged 4xx rejections are released.
A rate-limit rejection has at most three retries with bounded delays. Credit/quota/
organization/project limit codes stop immediately and distinctly. Transport timeout,
5xx/408/redirect or other ambiguous dispatch retains its reservation and blocks
resume. Any dispatched unresolved row requires root reconciliation, never replay.
Over-reservation settlements and unexpected response model identities latch an anomaly.
Model identity checks, conservative charging and the mismatch stop commit together.
Recovery rechecks model identity even for existing batches; unexpected-model batches
remain as evidence and are excluded from usable proposals and paid review.
Invalid/incomplete model content stops after saving the raw envelope and recording
usage. Completed envelopes/batches can regenerate missing reports without paid work.
A crash or local validated-draft-batch write failure after a settled draft preserves
its unsent review reservation; resume rebuilds the draft from its durable raw envelope
and sends only that review. Persistent anomalies still block further paid work.
A smaller --pilot-words run reports pilot_incomplete until every manifest pilot sense
has a durable review; this stop is resumable and never claims a complete pilot.
A crash before dispatch releases provably unsent work. There is deliberately no
force/retry/budget-override switch for ambiguous requests or persistent anomalies.

Reports distinguish local_budget_exhausted (token estimate), provider credit/quota
codes, rate_limit_exceeded, invalid_output, credential failure, model mismatch and
ambiguous/unresolved requests. SUMMARY/status include counts, completed words/senses,
per-model token/spend totals, reservations, remaining ceiling and stop reason.
Per-model usage includes cache_write_tokens, ttl_30m_tokens and ttl_12h_tokens;
reports label the ledger accounting version and any reconciliation requirement.
Accepted, revised and withheld outputs ALL stay in review; revised replacements also
require editorial inspection. Pending drafts and not-drafted senses are counted
honestly. Original dictionary quotes, IDs, definitions, examples and publication
states are never overwritten. Generated output must not be committed automatically.
