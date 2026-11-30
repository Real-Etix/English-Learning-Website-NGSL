import type { LearningSense } from "@/lib/content/word-learning";

export type ClaimQuizPrompt = {
  kind: "type" | "word"; lemma: string; senseId: string; prompt: string;
  sentence?: string; answer: string; options?: { id: string; text: string }[];
};

const normalizeTypedAnswer = (s: string) => String(s || "").trim().toLowerCase().replace(/[^a-z]/g, "");

export function isCorrectTypedClaimAnswer(quiz: ClaimQuizPrompt, input: string): boolean {
  if (quiz.kind !== "type") return false;
  const normalized = normalizeTypedAnswer(input);
  return normalized === normalizeTypedAnswer(quiz.answer) || normalized === normalizeTypedAnswer(quiz.lemma);
}

export function buildClaimQuiz(
  lemma: string, display: string,
  sense: Pick<LearningSense, "id" | "definition" | "example" | "canClaim">,
  siblings: readonly { lemma: string; display: string }[], random: () => number,
): ClaimQuizPrompt | null {
  if (!sense.canClaim) return null;
  const common = { lemma, senseId: sense.id };
  const spellings = [...new Set([display, lemma])]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const wordChar = "[\\p{L}\\p{M}\\p{N}_]";
  const answerPattern = spellings.length
    ? new RegExp(`(?<!${wordChar})(?:${spellings.join("|")})(?!${wordChar})`, "giu")
    : null;
  const maskAnswers = (text: string) => answerPattern ? text.replace(answerPattern, "———") : text;

  const example = sense.example;
  const sentence = example && maskAnswers(example);
  if (display && sentence && sentence !== example && /[\p{L}\p{N}]/u.test(sentence)) {
    return { ...common, kind: "type", prompt: maskAnswers("Which word is missing?"), sentence, answer: display };
  }
  const others = [...new Map(siblings.filter(word => word.lemma !== lemma && word.display.toLowerCase() !== display.toLowerCase())
    .map(word => [word.display.toLowerCase(), word])).values()];
  const shuffle = <T,>(items: T[]) => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  };
  const prompt = maskAnswers(`${sense.definition} — which word is it?`);
  if (others.length < 2) return { ...common, kind: "type", prompt, answer: display };
  const options = shuffle(others).slice(0, 3).map(word => ({ id: word.lemma, text: word.display }));
  options.push({ id: lemma, text: display });
  return { ...common, kind: "word", prompt, answer: lemma, options: shuffle(options) };
}
