import fs from "node:fs";
import { test, expect } from "@playwright/test";
import { buildWordLearningProfile } from "../../lib/content/word-learning";
import { buildTutorSenseContext } from "../../lib/content/tutor-context";
import { toLegacyPage } from "../../lib/vocabulary/legacy-profile-adapter";
import { VocabularyRecordSchema } from "../../lib/vocabulary/schema";
import { shardIdForLemma } from "../../lib/vocabulary/shards";

const manifest = JSON.parse(fs.readFileSync("public/generated/galaxy/manifests/all.json", "utf8"));
for (const lemma of ["confirm", "procedure", "require"]) {
  const shard = JSON.parse(fs.readFileSync(`data/generated/vocabulary/words-${shardIdForLemma(lemma)}.json`, "utf8"));
  const record = VocabularyRecordSchema.parse(shard[lemma]);
  const learning = buildWordLearningProfile(record, null);
  const sense = learning.senses[0];
  for (const width of [1280, 390]) {
    test(`${lemma}: reviewed guidance, attribution and exact-sense claim (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript(() => localStorage.setItem("staratlas.local", JSON.stringify({ introDone: true })));
      const claims: unknown[] = [];
      const tutorRequests: unknown[] = [];
      await page.route("**/api/**", async route => {
        const pathname = new URL(route.request().url()).pathname;
        if (pathname === `/api/word/${lemma}`) return route.fulfill({ json: { page: toLegacyPage(record, []), detail: null, learning, rarity: null } });
        if (pathname === "/api/me") return route.fulfill({ json: { me: null } });
        if (pathname === "/api/chat") {
          tutorRequests.push(route.request().postDataJSON());
          return route.fulfill({ json: { reply: "Local test response: the selected meaning was received." } });
        }
        if (pathname === "/api/collect") {
          claims.push(route.request().postDataJSON());
          return route.fulfill({ json: { added: true, xp: 40, summary: { slug: "fixture", displayName: null, lemmas: [lemma], usedLemmas: [], wordCount: 1, totalXp: 40, level: 1, badges: [], decayedCount: 0 } } });
        }
        return route.fulfill({ json: { rungs: [], stops: [], route: [] } });
      });
      await page.goto("/network/all");
      await page.getByRole("textbox", { name: `Search ${manifest.list.label} stars` }).fill(record.display);
      await page.getByRole("button", { name: new RegExp(`^${record.display}\\s`) }).first().click();
      const drawer = page.getByRole("complementary", { name: "Word learning drawer" });
      await expect(drawer.getByText(sense.definition, { exact: true })).toBeVisible();
      await page.getByRole("tab", { name: "Use", exact: true }).click();
      for (const pattern of learning.usagePatterns) {
        await expect(drawer.getByRole("region", { name: "Usage patterns", exact: true }).getByText(pattern.pattern, { exact: true })).toBeVisible();
        for (const source of pattern.sources) await expect(drawer.locator(`a[href=${JSON.stringify(source.url)}]`).first()).toHaveText(source.label);
      }
      await expect(drawer.getByText("Illustrative example · AI-generated, editorially reviewed").first()).toBeVisible();
      const tutor = buildTutorSenseContext(record, sense.id)!;
      expect(tutor).toContain(learning.usagePatterns[0].pattern);
      expect(tutor).not.toContain(learning.usagePatterns[0].examples[0].text);
      if (lemma === "confirm") await expect(drawer).not.toContainText("does not fit naturally");
      await page.getByRole("button", { name: /Tutor/ }).click();
      const tutorInput = page.getByPlaceholder(`Ask about “${record.display}”…`);
      await tutorInput.fill("Explain the reviewed pattern.");
      await tutorInput.press("Enter");
      await expect(page.getByText("Local test response: the selected meaning was received.")).toBeVisible();
      expect(tutorRequests).toEqual([expect.objectContaining({ lemma, senseId: sense.id })]);
      await page.getByRole("button", { name: "Close tutor" }).click();
      await page.getByRole("button", { name: "Check what you know, then claim it" }).click();
      const answer = page.getByRole("textbox", { name: "Your answer" });
      if (await answer.isVisible()) {
        await answer.fill(record.display);
        await page.getByRole("button", { name: "Check", exact: true }).click();
      } else await page.getByRole("button", { name: `· ${record.display}`, exact: true }).click();
      await page.getByRole("button", { name: "Keep exploring" }).click();
      expect(claims).toEqual([{ lemma, senseId: sense.id }]);
    });
  }
}
