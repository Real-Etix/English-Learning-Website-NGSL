# Reviewed API guidance release — 1 December 2026

This release approves parts of 17 exact senses from the 25-item dictionary pilot. It does not approve the entire 3,517-card campaign. Eight pilot senses remain on hold, and 3,492 other cards have not received this source-backed editorial review. All 152 audio recordings and all generated practice questions remain unpublished.

The approved content contains 22 patterns, 12 common phrases, three focused corrections and 22 illustrative examples. The examples are AI-origin text and are labelled as illustrative in the drawer. They do not become factual sense examples or unlock claims or sentence practice.

## Editorial decisions

The [release manifest](../../content/reviews/2026-12-01-guidance-release.json) contains the exact sense IDs, original context and record hashes, approved fields, omitted-field reasons, source URLs, retrieval dates and reuse terms. The retained senses are:

confirm, contribute, transport, road, mass, senior, photo, email, somewhere, procedure, require, want, month, turn, science, act and happy.

Each approved construction, phrase and correction was compared separately with the cached dictionary evidence or a complete same-sense corpus sentence. Explanations were independently worded. Publisher examples were not imported. The illustrated sentences were checked for grammar, naturalness and fit to their named construction. This is an AI-assisted, source-backed editorial review, not a human sign-off.

The independent release reviewer found one illustration mismatch: the original transport sentence used the noun but did not demonstrate “a means of transport.” Its replacement explicitly uses that construction.

The false blanket warning about “confirmed her resolve” was dropped. The approved confirm guidance uses the independently attested determination object. The procedure fields are supported by the dictionary despite the later model's corpus-only hold. Somewhere retains the documented noun use; its POS was not changed to make an adverb example fit. Regional alternatives such as make a photo were not declared universally incorrect.

| Held sense | Reason |
| --- | --- |
| would — noun, potentiality | Available examples use the modal auxiliary. |
| perhaps — adverb, by chance | The intended meaning is unresolved. |
| die — face the pain of death | The evidence does not establish this particular distinction. |
| somebody — noun, human being | The evidence instead supports a pronoun or an important person. |
| introduction — noun, new proposal | The evidence concerns introducing something, not a proposal as a thing. |
| adopt — put into dramatic form | No exact-sense evidence; not silently replaced with adapt. |
| search — noun, investigation seeking answers | The proposed full constructions lack sufficient same-sense evidence. |
| fast — adjective, speed | Retained evidence does not establish the full proposed constructions; corpus examples were adverbial or compound uses. |

An omitted field is not necessarily incorrect. It has not passed this release's evidence check. Original drafts, model reviews, revisions, corpus evidence and recordings remain intact in `outputs/`.

## Integration and validation

Guidance uses the existing canonical patterns, phrases and corrections. The drawer now follows the selected exact sense rather than continuing to display the primary sense's guidance. The tutor's existing exact-sense context includes the published guidance.

A complete comparison with baseline commit `33e9e5601e16c03a1bd4e77402b733c1b895440c` checked 11,892 records and 36,011 senses. Only the 17 approved records gained guidance. All definitions, IDs, factual examples, publication states, meaning-review receipts and unrelated fields are unchanged. Claim eligibility and sentence-practice restrictions are unchanged for every sense. There are still 11,892 public words and 115 core words without a claimable sense.

Validation includes the full Vitest suite, strict dictionary audit, type checking, production build, regenerated vocabulary/graph assets, and desktop/mobile browser checks of guidance, attribution, tutor sense selection and exact-sense claims. Browser tests intercept API requests; they make no paid calls or real claim writes. Five optional database tests remain skipped. Production deployment confirmation is recorded separately in the delivery message; local validation alone is not deployment evidence.

No campaign generation, database operation, runtime AI setting change or audio publication is part of this release.
