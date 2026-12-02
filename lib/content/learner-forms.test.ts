import { expect, it } from "vitest";
import { formsForPartOfSpeech } from "./learner-forms";

it("keeps the verb inflections of be without contraction fragments or the plural noun", () => {
  const forms = "ain am are aren be been bein being beings is isn m re s was wasn were weren".split(" ");
  expect(formsForPartOfSpeech("be", forms, "verb")).toEqual("am are be been being is was were".split(" "));
});

it("distinguishes noun and verb forms of the same headword and retains irregulars", () => {
  const forms = ["run", "runs", "ran", "running"];
  expect(formsForPartOfSpeech("run", forms, "noun")).toEqual(["run", "runs"]);
  expect(formsForPartOfSpeech("run", forms, "verb")).toEqual(forms);
});

it("preserves subject and object pronouns without spelling fragments", () => {
  expect(formsForPartOfSpeech("he", ["he", "him", "his", "im"], "pronoun")).toEqual(["he", "him", "his"]);
});
