# Publish available API content

**Goal:** Publish all available API-generated learning text and recordings as requested, without further editorial review or paid generation.

**Design:** Keep the existing verified definitions, factual examples and source-reviewed guidance. Add an optional `aiLearning` field to each exact canonical sense for the campaign note, illustrative example, question/answer, earlier proposal fields and recording. Display that content under an explicit AI-generated label in the Use tab. It is separate from factual evidence and does not change claim or sentence-practice eligibility.

**Selection:** Choose the latest non-empty November revision, then its original card. If neither contains learning text, use the existing October proposal's non-empty patterns, collocations or correction. Do not manufacture text for empty records. Publish all 152 existing recordings with their stored transcript and AI-voice label. Do not copy internal editorial rationales, billing receipts or credentials into the product.

**Implementation:** Extend the strict schema, learner projection, response validation and selected-sense drawer. Preserve generated guidance even when an exact sense lies beyond the legacy six-meaning display limit. Keep generated cards out of the factual tutor reference and claim evidence. Add technical tests for these boundaries. Import by exact proposal ID, sense ID and context hash; verify original definitions/POS and audio file hashes.

**Delivery checks:** Compare every original canonical field and all claim/practice decisions with `cc152717`. Generate the JSON schema and graph assets, run tests, strict audit, build and local browser checks with paid APIs/database writes intercepted. Commit the release and push the existing production branch, then verify the deployment and live text/audio controls. Preserve `outputs/` unchanged. No editorial review gate applies to this release under the user's latest instruction.
