import { getWordRarity } from "@/lib/collection/service";
import { formsForPartOfSpeech } from "@/lib/content/learner-forms";
import { fetchWordDetail } from "@/lib/content/word-detail";
import { buildWordLearningProfile } from "@/lib/content/word-learning";
import { loadGeneratedWord } from "@/lib/vocabulary/generated-word-store";
import { toLegacyPage } from "@/lib/vocabulary/legacy-profile-adapter";
import { dictionaryHeadword } from "@/lib/vocabulary/editorial";

export const runtime = "nodejs";

/**
 * Everything the detail drawer needs for one word: the wiki page (definition,
 * examples, connections), live dictionary data (IPA, audio, extra senses), and
 * how rare it is across explorers. Fetched on star-click so the graph stays small.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ lemma: string }> },
) {
  const { lemma } = await context.params;
  const record = await loadGeneratedWord(lemma);
  if (!record) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  const [detail, rarity] = await Promise.all([
    fetchWordDetail(dictionaryHeadword(record)),
    getWordRarity(record.lemma).catch(() => null), // DB may be unset in some envs
  ]);
  const connectionTargets = (await Promise.all(record.connections.map((connection) => loadGeneratedWord(connection.target))))
    .flatMap((target) => target ? [target] : []);
  const learning = buildWordLearningProfile(record, detail, [record, ...connectionTargets]);
  learning.formsByPartOfSpeech = Object.fromEntries(
    [...new Set(learning.senses.map(sense => sense.partOfSpeech))].map(pos => [
      pos, formsForPartOfSpeech(record.lemma, record.forms, pos),
    ]),
  );
  return Response.json({ page: toLegacyPage(record, [record, ...connectionTargets]), detail, learning, rarity });
}
