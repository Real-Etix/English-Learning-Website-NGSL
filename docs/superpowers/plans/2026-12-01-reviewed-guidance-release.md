# Reviewed guidance publication plan

> **For agentic workers:** Execute the following review and release checks in order. Preserve the campaign evidence in `outputs/`.

**Goal:** Publish independently supported parts of the API guidance for the 25 dictionary-pilot senses, with exact sense attribution and unchanged claim eligibility.

**Architecture:** Use the existing canonical usage patterns, collocations and corrections. Keep illustrative AI examples inside patterns with `llm` provenance, separate from factual sense examples. Project guidance per sense into the existing drawer and tutor.

**Tech Stack:** Next.js 16.2.4, React 19, TypeScript, NDJSON, Vitest and Playwright.

## Constraints and acceptance checks

- No paid API calls, database writes, new recordings or changes to runtime AI configuration.
- Preserve all canonical IDs, sense definitions, source examples, publication states and meaning-review receipts.
- Dictionary citations support only the stated sense and construction. Publish original explanatory wording, not publisher examples.
- Keep unresolved fields and the remaining campaign cards unpublished. A model recommendation is not a publication decision.
- Retain the original campaign files; record this release in a separate, committed manifest.
- Compare all claim and sentence-practice eligibility before and after the import.

## Execution

- [x] Review the 25 exact senses against the cached publisher evidence and available corpus sentences. Record retained fields, omitted fields, source URLs, retrieval dates, reuse terms and the original context hashes in `content/reviews/2026-12-01-guidance-release.json`.
- [x] Add failing tests for illustrative examples staying separate from factual examples and for guidance following the selected sense. Use existing `word-learning`, response-validation and drawer-model test files.
- [x] Update `lib/content/word-learning.ts`, `components/network/word-learning-response.ts`, `components/network/word-learning-drawer-model.ts` and `components/network/word-learning-drawer.tsx`. Add no new content schema or practice mode.
- [x] Register publisher references and import only manifest-approved fields into `content/vocabulary/*.ndjson`. Reject a mismatched sense ID or definition; preserve every unrelated record field.
- [x] Run `npm run build:graphs`, `npm test`, `npm run audit:dictionary -- --strict`, `npm run build` and targeted desktop/mobile browser checks. Stub paid API and claim writes in local browser checks. Check tutor context locally.
- [x] Review the final diff, commit only release files, push the production branch and verify the successful deployment revision. Read back live guidance and its attribution without making paid calls or real claims.

The user has authorized publication of passing content. Execute these steps in this chat; report the reviewed denominator and the remaining unpublished work explicitly.
