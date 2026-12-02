import lemmatize from "wink-lemmatizer";

// Personal pronouns and demonstratives have paradigms outside the lemmatizer.
const grammaticalForms: Record<string, readonly string[]> = {
  i: ["i", "me", "mine"], we: ["we", "us", "ours"], he: ["he", "him", "his"],
  she: ["she", "her", "hers"], they: ["they", "them", "theirs"], you: ["you", "yours"],
  who: ["who", "whom", "whose"], this: ["this", "these"], that: ["that", "those"],
  yourself: ["yourself", "yourselves"],
};

// The list imports contain untagged word families and contraction fragments.
// Only expose spellings present in the record that fit the selected POS.
export function formsForPartOfSpeech(lemma: string, forms: string[], partOfSpeech: string) {
  const pos = partOfSpeech.toLowerCase();
  if (pos === "pronoun" || pos === "determiner") {
    const attested = Object.hasOwn(grammaticalForms, lemma) ? grammaticalForms[lemma] : [];
    return forms.filter(form => attested.includes(form)).map(form => form === "i" ? "I" : form);
  }
  const base = pos === "verb" ? lemmatize.verb : pos === "noun" ? lemmatize.noun
    : pos === "adjective" || pos === "adverb" ? lemmatize.adjective : null;
  if (!base) return [];
  return forms.filter(form => form === lemma || base(form) === lemma
    // WordNet also lists "being" as a base verb and the lemmatizer preserves it.
    || (pos === "verb" && lemma === "be" && form === "being"));
}
