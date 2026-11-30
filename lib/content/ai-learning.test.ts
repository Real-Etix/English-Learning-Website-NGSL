import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { AiLearningCard } from "../../components/network/ai-learning-card";
import { AiLearningSchema, VocabularyRecordSchema, type AiLearning } from "../vocabulary/schema";
import { vocabularyRecordFixture } from "../vocabulary/test-fixtures";
import { buildWordLearningProfile } from "./word-learning";
import { buildTutorSenseContext } from "./tutor-context";
import { isWordLearningProfile } from "../../components/network/word-learning-response";
import { buildWordLearningDrawerModel } from "../../components/network/word-learning-drawer-model";
import { meaningReviewSnapshot } from "../vocabulary/meaning-review";

const card: AiLearning = {
  origin: "llm", editorialReview: "not-reviewed", status: "published",
  proposalId: "a".repeat(64), contextHash: "b".repeat(64), variant: "revision",
  note: "Name what is obtained.", example: "We obtained a permit.",
  question: "What did we obtain?", answer: "A permit.", explanation: "The permit is the object.",
  patterns: [], collocations: [], mistake: null,
};

describe("published AI learning content", () => {
  it("preserves review receipts and practice restrictions while exposing the exact sense card", () => {
    const record = vocabularyRecordFixture();
    const sense = record.senses[0];
    sense.examples = [];
    const snapshot = meaningReviewSnapshot(record, sense);
    sense.meaningReview = { policy: "limited-examples-v1", reason: "Reviewed meaning", reviewedAt: "2026-11-30T00:00:00Z", contentSnapshot: snapshot };
    sense.aiLearning = card;
    expect(VocabularyRecordSchema.safeParse(record).success).toBe(true);
    expect(meaningReviewSnapshot(record, sense)).toBe(snapshot);
    const profile = buildWordLearningProfile(record, null);
    expect(profile.senses[0]).toMatchObject({ aiLearning: card, canClaim: true, canPractice: false });
    expect(profile.examples).toEqual([]);
    expect(isWordLearningProfile(profile)).toBe(true);
    expect(buildTutorSenseContext(record, sense.id)).not.toContain(card.note);
    sense.aiLearning = { ...card, status: "draft" };
    expect(buildWordLearningProfile(record, null).senses[0].aiLearning).toBeUndefined();
  });

  it("keeps later exact senses accessible without assigning their card to another sense", () => {
    const record = vocabularyRecordFixture();
    const base = record.senses[0];
    record.senses = Array.from({ length: 8 }, (_, i) => ({ ...base, id: `sense-${i}`, definition: `meaning ${i}`, ...(i === 7 ? { aiLearning: card } : {}) }));
    const profile = buildWordLearningProfile(record, null);
    expect(profile.senses.find(s => s.id === "sense-7")?.aiLearning).toEqual(card);
    expect(profile.senses[0].aiLearning).toBeUndefined();
    expect(buildWordLearningDrawerModel(profile, "sense-7").otherSenses.map(s => s.id)).toContain("sense-7");
  });

  it("labels generated content and renders a revealable answer without treating text as HTML", () => {
    const markup = renderToStaticMarkup(createElement(AiLearningCard, { card: { ...card, note: "<script>not markup</script>" } }));
    expect(markup).toContain("AI-generated learning");
    expect(markup).toContain("Illustrative example");
    expect(markup).toContain("Show answer");
    expect(markup).toContain("&lt;script&gt;");
    expect(markup).not.toContain("editorially reviewed");
  });

  it("accepts local audio assets and rejects foreign audio URLs and fabricated review status", () => {
    const audio = { url: `/generated/ai-listening/${"c".repeat(64)}.wav`, transcript: "AI voice transcript.", corpusUrl: "https://tatoeba.org/en/sentences/show/123", sha256: "d".repeat(64) };
    expect(AiLearningSchema.safeParse({ ...card, audio }).success).toBe(true);
    expect(AiLearningSchema.safeParse({ ...card, audio: { ...audio, url: "https://example.com/track.wav" } }).success).toBe(false);
    expect(AiLearningSchema.safeParse({ ...card, editorialReview: "verified" }).success).toBe(false);
    const profile = buildWordLearningProfile(vocabularyRecordFixture(), null);
    expect(isWordLearningProfile({ ...profile, senses: [{ ...profile.senses[0], aiLearning: { ...card, note: 42 } }] })).toBe(false);
  });
});
