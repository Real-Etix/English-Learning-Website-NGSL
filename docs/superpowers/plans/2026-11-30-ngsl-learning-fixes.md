# NGSL quiz and runtime policy fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove answer leakage from claim quizzes and renew the independently price-checked runtime policy without changing dictionary content or spending controls.

**Architecture:** Keep quiz construction pure and mask answer spellings only in generated quiz text. Refresh the existing date/versioned DeepSeek policy using the same documented peak CNY rates; retain every existing guard. API code review is paid only by the root after offline tests pass.

**Tech Stack:** TypeScript, Vitest, existing Next.js 16.2.4 project and Python root campaign tooling.

## Global Constraints
- Work only in /Users/ericcheuk/ngsl-mood-trainer on codex/ngsl-credit-improvements-20261130.
- HKLearn is excluded. No canonical vocabulary/generated dictionary edits, no old-output/ledger edits, no secret/config changes, no paid requests, push or deployment by implementers.
- Preserve ¥1 CNY/day, existing visitor/rate caps, production/preview gates, explicit enabled/model/base URL validation and no retries.
- Source evidence checked by root on 2026-11-30: https://api-docs.deepseek.com/zh-cn/quick_start/pricing/ lists deepseek-flash peak ¥2 input/¥8 output per million; legacy deepseek-v4-flash routes to Flash. These existing conservative rates remain valid. New review window/identifier are operator-selected controls, not a provider price guarantee.
- New active policy ID: deepseek-flash-2026-11-30; valid from 2026-11-30T00:00:00Z, expires 2026-12-30T00:00:00Z. Existing deployed env identifiers are not changed automatically.
- Read local Next.js environment-variable and Vitest guides before edits. Keep existing API endpoints/provider and secret handling.

---

### Task 1: Quiz answer masking and renewed policy

**Files:**
- Modify components/network/claim-quiz.ts and components/network/claim-quiz.test.ts.
- Modify lib/ai/policy.ts and lib/ai/policy.test.ts.
- Update active policy fixtures/docs (.env.example, docs/runtime-ai-budget.md, scripts/activate-runtime-ai-budget.test.ts only if they contain active old identifiers/dates). Keep historical October reports/plans unchanged.
- Rename vitest.config.ts to vitest.config.mts without changing its behavior, to resolve the observed Vite ESM/CommonJS loader warning; do not change the package-wide module type.

**Interfaces:**
- Preserve buildClaimQuiz’s existing signature and result contract; original sense objects and dictionary strings must not mutate.
- Preserve runtimePolicy, usageCost, reserveCost, budgetWindow and visitorKey contracts.

- [ ] Inspect current call sites and reproduce chromatid-style definition leakage, repeated example leakage and substring false matches before implementation.
- [ ] Add failing behavior tests. Example: buildClaimQuiz('chromatid','chromatid',{...sense,definition:'a chromatid is one strand of a duplicated chromosome',example:null},[],()=>.5) must retain useful clue text while its prompt contains no whole answer. Example 'The actor will act, then act again.' for act must preserve actor and gap both act tokens. Preserve literal a+b handling and case-insensitive matching.
- [ ] Implement a small literal-safe whole-token matcher for display and lemma, Unicode letter/number-aware boundaries and replacement of every occurrence. Apply it only to prompt/sentence copies. Meaning/typing/multiple-choice modes and distractor rules otherwise stay intact. Do not invent inflections or silently change definitions.
- [ ] Add/adjust date-policy tests before editing production policy. New window accepts 2026-11-30 and rejects the old identifier, one millisecond before the new start, and the exact new expiry. Preserve rejection of oversized caps, unsupported endpoint/model, missing configuration, preview and unknown production identity. Keep the ¥2/¥8 arithmetic unchanged.
- [ ] Change only the policy ID/start/expiry, update active fixtures/documentation and document that production activation requires a matching identifier and deployment. Do not imply local tests prove live availability.
- [ ] Rename the Vitest config to .mts and run focused tests, then the full offline suite once. Use authorized unrestricted execution for the known npx/tsx CLI subprocess test. Do not fix a sandbox permission failure in application code.
- [ ] Run type-check, lint, diff check. Write full RED/GREEN evidence, commands, results, file list and concerns to .superpowers/sdd/20261130/task-1-report.md.
- [ ] Commit only this task’s code/tests/docs/config rename. Return commit IDs and report path. Root will run the task review and later whole-branch checks.
