import type { WordDetail } from "./word-detail";
import type { AiLearning, CollocationPhrase, CommonMistake, ContentSourceRef, UsagePattern, VocabularyRecord } from "../vocabulary/schema";
import { publicConnections } from "../vocabulary/public-connections";
import { evidenceForSources, isFactualSourceId, sourceEntryFor } from "../vocabulary/source-evidence";
import { claimReadiness } from "../vocabulary/claim-readiness";
import { hasCurrentMeaningReview, needsExampleForPractice } from "../vocabulary/meaning-review";

export type LearningEvidence = "verified" | "source-backed" | "ai-draft";

export type LearningSense = {
  id: string;
  partOfSpeech: string;
  definition: string;
  labels?: string[];
  example: string | null;
  source: "wiki" | "dictionaryapi";
  primary: boolean;
  sources?: LearningSource[];
  exampleSources?: LearningSource[];
  published?: boolean;
  canClaim?: boolean;
  claimBlockReason?: string | null;
  limitedExamples?: boolean;
  canPractice?: boolean;
  guidance?: LearningGuidance;
  aiLearning?: AiLearning;
};

export type LearningExample = {
  text: string;
  source: "wiki" | "dictionaryapi";
  sources?: LearningSource[];
};

export type LearningConnection = {
  type: string;
  target: string;
  gloss?: string | null;
  explained: boolean;
};

/** A canonical source reference paired with its learner-readable registry label. */
export type LearningSource = ContentSourceRef & {
  label: string;
};

export type LearningPatternExample = {
  text: string;
  sources: LearningSource[];
  illustrative?: boolean;
};

export type LearningUsagePattern = {
  pattern: string;
  explanation: string;
  examples: LearningPatternExample[];
  sources: LearningSource[];
};

export type LearningCollocation = {
  phrase: string;
  explanation: string | null;
  sources: LearningSource[];
};

export type LearningCommonMistake = {
  incorrect: string;
  correction: string;
  explanation: string;
  sources: LearningSource[];
};

export type LearningGuidance = {
  usagePatterns: LearningUsagePattern[];
  collocations: LearningCollocation[];
  commonMistakes: LearningCommonMistake[];
};

export type WordLearningProfile = {
  lemma: string;
  display: string;
  tier: "core" | "advanced";
  partOfSpeech: string;
  forms: string[];
  formsByPartOfSpeech?: Record<string, string[]>;
  status: string;
  sources: string[];
  evidence: LearningEvidence;
  evidenceLabel: string;
  pronunciation: {
    ipa: string | null;
    audioUk: string | null;
    audioUs: string | null;
    audioAny: string | null;
  };
  senses: LearningSense[];
  examples: LearningExample[];
  usagePatterns: LearningUsagePattern[];
  collocations: LearningCollocation[];
  commonMistakes: LearningCommonMistake[];
  usageNote: string | null;
  connections: LearningConnection[];
  canClaim: boolean;
  claimBlockReason: string | null;
};

const normalizeText = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

const isPlaceholder = (value: string) =>
  /definition pending|needs a fuller dictionary source/i.test(value);

function addSense(
  senses: LearningSense[],
  seenDefinitions: Set<string>,
  sense: Omit<LearningSense, "primary"> & { sourceIndex: number },
) {
  const normalizedDefinition = normalizeText(sense.definition);
  if (!normalizedDefinition || (!sense.aiLearning && (seenDefinitions.has(normalizedDefinition) || senses.length >= 6))) return;
  seenDefinitions.add(normalizedDefinition);
  senses.push({
    id: sense.id,
    partOfSpeech: sense.partOfSpeech,
    definition: sense.definition,
    labels: sense.labels ?? [],
    example: sense.example,
    source: sense.source,
    sources: sense.sources,
    exampleSources: sense.exampleSources,
    primary: false,
    published: sense.published,
    canClaim: sense.canClaim,
    claimBlockReason: sense.claimBlockReason,
    limitedExamples: sense.limitedExamples,
    canPractice: sense.canPractice,
    guidance: sense.guidance,
    aiLearning: sense.aiLearning,
  });
}

function addExample(examples: LearningExample[], seenExamples: Set<string>, example: LearningExample) {
  const normalizedExample = normalizeText(example.text);
  if (!normalizedExample || seenExamples.has(normalizedExample)) return;
  seenExamples.add(normalizedExample);
  examples.push(example);
}

function factualSources(sources: readonly ContentSourceRef[]): LearningSource[] {
  return sources.flatMap((source) => {
    try {
      const entry = sourceEntryFor(source.sourceId);
      if (!isFactualSourceId(source.sourceId)) return [];
      return [{ ...source, label: entry.label }];
    } catch {
      return [];
    }
  });
}

function learningPattern(pattern: UsagePattern): LearningUsagePattern | null {
  if (pattern.status !== "published") return null;
  const sources = factualSources(pattern.sources);
  if (sources.length === 0) return null;

  return {
    pattern: pattern.pattern,
    explanation: pattern.explanation,
    examples: pattern.examples.flatMap<LearningPatternExample>((example) => {
      const exampleSources = factualSources(example.sources);
      if (example.sources.some((source) => source.sourceId === "llm")) {
        return [{ text: example.text, sources: [], illustrative: true }];
      }
      return exampleSources.length > 0 ? [{ text: example.text, sources: exampleSources }] : [];
    }),
    sources,
  };
}

function learningCollocation(collocation: CollocationPhrase): LearningCollocation | null {
  if (collocation.status !== "published") return null;
  const sources = factualSources(collocation.sources);
  if (sources.length === 0) return null;

  return {
    phrase: collocation.phrase,
    explanation: collocation.explanation,
    sources,
  };
}

function learningCommonMistake(mistake: CommonMistake): LearningCommonMistake | null {
  if (mistake.status !== "published") return null;
  const sources = factualSources(mistake.sources);
  if (sources.length === 0) return null;

  return {
    incorrect: mistake.incorrect,
    correction: mistake.correction,
    explanation: mistake.explanation,
    sources,
  };
}

export function buildWordLearningProfile(
  record: VocabularyRecord,
  detail: WordDetail | null,
  connectionTargets: Iterable<VocabularyRecord> = [],
): WordLearningProfile {
  const primarySense = record.senses.find(sense => sense.status === "published")
    ?? record.senses.find(sense => sense.status === "review");
  const primaryDefinition = primarySense?.definition ?? "";
  const primaryExamples = primarySense?.examples ?? [];
  const selectedPublishedSense = primarySense?.status === "published" ? primarySense : null;
  const sourceIds = record.sources.map((source) => source.sourceId);
  const wikiEvidence = evidenceForSources(primarySense?.sources ?? [], { verified: record.status === "verified" });
  const factualWikiSource = wikiEvidence !== "ai-draft";
  const advancedWithoutFactualSource = record.tier === "advanced" && !factualWikiSource;
  const usableWikiDefinition = Boolean(primaryDefinition.trim()) && !isPlaceholder(primaryDefinition);
  const verifiedWikiDefinition = !advancedWithoutFactualSource && wikiEvidence === "verified" && usableWikiDefinition;
  const sourceBackedWikiDefinition = factualWikiSource && usableWikiDefinition;

  // A limited release approves an exact sense, not live alternate meanings or
  // examples whose correspondence to that sense has never been reviewed.
  const dictionarySenses = (primarySense?.meaningReview ? [] : detail?.senses ?? []).filter(
    (sense) => Boolean(normalizeText(sense.definition)) && !isPlaceholder(sense.definition),
  );
  const hasDictionaryDefinition = dictionarySenses.some((sense) => Boolean(normalizeText(sense.definition)));
  const wikiDefinitionHasPrecedence = verifiedWikiDefinition || sourceBackedWikiDefinition;
  const preferDictionaryPrimary = !wikiDefinitionHasPrecedence && hasDictionaryDefinition;

  const evidence: LearningEvidence = verifiedWikiDefinition
    ? "verified"
    : sourceBackedWikiDefinition || (preferDictionaryPrimary && hasDictionaryDefinition)
      ? "source-backed"
      : "ai-draft";

  const senses: LearningSense[] = [];
  const seenDefinitions = new Set<string>();
  record.senses.map((sense, index) => ({ sense, index }))
    .sort((a, b) => Number(b.sense === primarySense) - Number(a.sense === primarySense))
    .forEach(({ sense, index }) => {
      if (sense.status === "hidden" || sense.status === "draft") return;
      if (sense === primarySense && preferDictionaryPrimary) return;
      if (!normalizeText(sense.definition) || isPlaceholder(sense.definition)) return;
      const readiness = claimReadiness(record, sense.id);
      addSense(senses, seenDefinitions, {
        id: sense.id,
        source: sense.sources.some((source) => source.sourceId === "dictionaryapi") ? "dictionaryapi" : "wiki",
        sourceIndex: index,
        partOfSpeech: sense.partOfSpeech,
        definition: sense.definition,
        labels: sense.labels,
        example: sense.examples[0]?.text ?? null,
        sources: factualSources(sense.sources),
        exampleSources: factualSources(sense.examples[0]?.sources ?? []),
        published: sense.status === "published",
        canClaim: readiness.canClaim,
        claimBlockReason: readiness.reason,
        limitedExamples: needsExampleForPractice(record, sense),
        canPractice: readiness.canClaim && !needsExampleForPractice(record, sense),
        aiLearning: sense.status === "published" && sense.aiLearning?.status === "published" ? sense.aiLearning : undefined,
        guidance: {
          usagePatterns: sense.status === "published" ? sense.usagePatterns.flatMap(pattern => learningPattern(pattern) ?? []) : [],
          collocations: sense.status === "published" ? sense.collocations.flatMap(phrase => learningCollocation(phrase) ?? []) : [],
          commonMistakes: sense.status === "published" ? sense.commonMistakes.flatMap(mistake => learningCommonMistake(mistake) ?? []) : [],
        },
      });
    });
  dictionarySenses.forEach((sense, index) => {
    addSense(senses, seenDefinitions, {
      id: `dictionaryapi:${index}`,
      source: "dictionaryapi",
      sourceIndex: index,
      partOfSpeech: sense.partOfSpeech || record.partOfSpeech,
      definition: sense.definition,
      example: sense.example,
      published: false,
      canClaim: false,
      claimBlockReason: "This meaning needs to be imported and published before it can be claimed.",
    });
  });
  if (senses[0]) senses[0].primary = true;

  const examples: LearningExample[] = [];
  const seenExamples = new Set<string>();
  primaryExamples.forEach(({ text, sources }) => addExample(examples, seenExamples, { text, source: "wiki", sources: factualSources(sources) }));
  dictionarySenses.forEach((sense) => {
    if (sense.example) addExample(examples, seenExamples, { text: sense.example, source: "dictionaryapi" });
  });

  const canUseWikiExamplesForClaim = verifiedWikiDefinition || sourceBackedWikiDefinition;
  const hasSourcedExample = examples.some(
    (example) => example.source === "dictionaryapi" || canUseWikiExamplesForClaim,
  );
  const canClaim = primarySense?.meaningReview
    ? claimReadiness(record, primarySense.id).canClaim
    : evidence !== "ai-draft" && hasSourcedExample;
  const claimBlockReason = canClaim
    ? null
    : evidence === "ai-draft"
      ? "This word needs a trustworthy meaning before it can be claimed."
      : "This word needs a sourced example before it can be claimed.";

  return {
    lemma: record.lemma,
    display: record.display,
    tier: record.tier,
    partOfSpeech: primarySense?.partOfSpeech ?? record.partOfSpeech,
    forms: record.forms,
    status: record.status,
    sources: sourceIds,
    evidence,
    evidenceLabel:
      evidence === "verified" ? "Verified" : evidence === "source-backed" ? "Source-backed" : "AI draft",
    pronunciation: {
      ipa: detail?.ipa ?? null,
      audioUk: detail?.audioUk ?? null,
      audioUs: detail?.audioUs ?? null,
      audioAny: detail?.audioAny ?? null,
    },
    senses,
    examples,
    usagePatterns: selectedPublishedSense?.usagePatterns.flatMap((pattern) => {
      const learning = learningPattern(pattern);
      return learning ? [learning] : [];
    }) ?? [],
    collocations: selectedPublishedSense?.collocations.flatMap((collocation) => {
      const learning = learningCollocation(collocation);
      return learning ? [learning] : [];
    }) ?? [],
    commonMistakes: selectedPublishedSense?.commonMistakes.flatMap((mistake) => {
      const learning = learningCommonMistake(mistake);
      return learning ? [learning] : [];
    }) ?? [],
    // Legacy word-wide notes were not part of these sense-specific reviews.
    usageNote: primarySense && hasCurrentMeaningReview(record, primarySense) ? null : record.usageNote,
    connections: publicConnections(record, connectionTargets).map((connection) => ({
      ...connection,
      explained: Boolean(connection.gloss?.trim()),
    })),
    canClaim,
    claimBlockReason,
  };
}
