import { describe, expect, it } from "vitest";
import { buildClaimQuiz, isCorrectTypedClaimAnswer } from "./claim-quiz";

const sense = { id: "test", definition: "a unit of length", example: null, canClaim: true };
describe("buildClaimQuiz", () => {
  it("uses a meaning question without an example and with no resident neighbours", () => {
    expect(buildClaimQuiz("metre", "metre", sense, [], () => .5)).toMatchObject({ kind: "type", answer: "metre", prompt: expect.stringContaining("unit of length") });
  });
  it("masks the answer in a meaning clue without editing the original sense", () => {
    const definition = "a chromatid is one strand of a duplicated chromosome";
    const sourcedSense = Object.freeze({ ...sense, definition });
    const quiz = buildClaimQuiz("chromatid", "chromatid", sourcedSense, [], () => .5);

    expect(quiz).toMatchObject({
      kind: "type",
      answer: "chromatid",
      prompt: "a ——— is one strand of a duplicated chromosome — which word is it?",
    });
    expect(sourcedSense.definition).toBe(definition);
  });
  it("masks both display and lemma in a multiple-choice meaning clue", () => {
    const quiz = buildClaimQuiz("color", "colour", { ...sense, definition: "Colour or color is a visual property." }, [
      { lemma: "shape", display: "shape" }, { lemma: "sound", display: "sound" },
    ], () => .5);

    expect(quiz).toMatchObject({
      kind: "word",
      answer: "color",
      prompt: "——— or ——— is a visual property. — which word is it?",
      options: expect.arrayContaining([{ id: "color", text: "colour" }]),
    });
  });
  it("gaps all standalone occurrences in an example and preserves longer words", () => {
    const example = "The actor will act, then act again.";
    const sourcedSense = Object.freeze({ ...sense, example });
    expect(buildClaimQuiz("act", "act", sourcedSense, [], () => .5)).toMatchObject({
      kind: "type",
      sentence: "The actor will ———, then ——— again.",
      answer: "act",
    });
    expect(sourcedSense.example).toBe(example);
  });
  it("uses a meaning clue when the example only contains a substring match", () => {
    const quiz = buildClaimQuiz("act", "act", { ...sense, example: "The actor left." }, [], () => .5);
    expect(quiz?.prompt).toBe("a unit of length — which word is it?");
    expect(quiz?.sentence).toBeUndefined();
  });
  it.each([
    { siblings: [], kind: "type" },
    { siblings: [{ lemma: "bye", display: "bye" }, { lemma: "thanks", display: "thanks" }], kind: "word" },
  ])("uses the definition when the example loses its entire clue ($kind)", ({ siblings, kind }) => {
    const greeting = Object.freeze({
      id: "source-28c40f455be0153766f3", definition: "an expression of greeting",
      example: '"Hi." "Hi."', canClaim: true,
    });
    const quiz = buildClaimQuiz("hi", "hi", greeting, siblings, () => .5);

    expect(quiz).toMatchObject({
      kind, lemma: "hi", senseId: greeting.id,
      prompt: "an expression of greeting — which word is it?",
    });
    expect(quiz?.sentence).toBeUndefined();
    expect(greeting.example).toBe('"Hi." "Hi."');
  });
  it("matches case-insensitively and respects Unicode letter and number boundaries", () => {
    const quiz = buildClaimQuiz("act", "act", { ...sense, example: "αact, actβ, act٢, ٢act, then ACT." }, [], () => .5);
    expect(quiz?.sentence).toBe("αact, actβ, act٢, ٢act, then ———.");
  });
  it("masks the lemma when only that spelling is present in an example", () => {
    const quiz = buildClaimQuiz("color", "colour", { ...sense, example: "The color faded." }, [], () => .5);
    expect(quiz).toMatchObject({ kind: "type", sentence: "The ——— faded.", answer: "colour" });
  });
  it("masks an answer that occurs in the quiz instruction", () => {
    const quiz = buildClaimQuiz("word", "word", { ...sense, example: "Write a word here." }, [], () => .5);
    expect(quiz?.prompt).toBe("Which ——— is missing?");
  });
  it("uses distinct word choices when at least two distractors exist", () => {
    const quiz = buildClaimQuiz("metre", "metre", sense, [{ lemma: "time", display: "time" }, { lemma: "mass", display: "mass" }, { lemma: "mass", display: "mass" }], () => .5);
    expect(quiz?.kind).toBe("word");
    expect(quiz?.options).toHaveLength(3);
  });
  it("blocks unclaimable senses", () => {
    expect(buildClaimQuiz("metre", "metre", { ...sense, canClaim: false }, [], Math.random)).toBeNull();
  });
  it("treats the display literally when constructing an example gap", () => {
    expect(buildClaimQuiz("a+b", "a+b", { ...sense, example: "We use a+b here." }, [], Math.random)?.sentence).toBe("We use ——— here.");
  });
});

describe("isCorrectTypedClaimAnswer", () => {
  it.each([
    { clue: "a meaning clue", example: null, sentence: undefined },
    { clue: "an example with the lemma", example: "The color faded.", sentence: "The ——— faded." },
    { clue: "an example with both spellings", example: "Their color or colour changed.", sentence: "Their ——— or ——— changed." },
  ])("accepts both spellings for $clue", ({ example, sentence }) => {
    const quiz = buildClaimQuiz("color", "colour", { ...sense, definition: "a visual property", example }, [], () => .5);

    expect(quiz).toMatchObject({ kind: "type", lemma: "color", senseId: sense.id, answer: "colour" });
    expect(quiz?.sentence).toBe(sentence);
    expect(isCorrectTypedClaimAnswer(quiz!, " CO-LOUR! ")).toBe(true);
    expect(isCorrectTypedClaimAnswer(quiz!, " CO-LOR! ")).toBe(true);
  });

  it("rejects forms beyond the display spelling and lemma", () => {
    const quiz = buildClaimQuiz("color", "colour", sense, [], () => .5)!;
    expect(isCorrectTypedClaimAnswer(quiz, "colours")).toBe(false);
    expect(isCorrectTypedClaimAnswer(quiz, "")).toBe(false);
  });
});
