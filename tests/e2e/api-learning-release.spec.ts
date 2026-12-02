import fs from "node:fs";
import { createHash } from "node:crypto";
import { test, expect } from "@playwright/test";
import { buildWordLearningProfile } from "../../lib/content/word-learning";
import { toLegacyPage } from "../../lib/vocabulary/legacy-profile-adapter";
import { VocabularyRecordSchema } from "../../lib/vocabulary/schema";
import { shardIdForLemma } from "../../lib/vocabulary/shards";

for (const lemma of ["be", "procedure", "give"]) {
  const shard = JSON.parse(fs.readFileSync(`data/generated/vocabulary/words-${shardIdForLemma(lemma)}.json`, "utf8"));
  const record = VocabularyRecordSchema.parse(shard[lemma]);
  const learning = buildWordLearningProfile(record, null);
  const sense = learning.senses.find(s => lemma === "give" ? s.id === "source-e4cb29649f5e9b055987" : Boolean(s.aiLearning))!;
  const card = sense.aiLearning!;
  for (const width of [1280, 390]) {
    test(`${lemma}: published AI card and media (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript(() => localStorage.setItem("staratlas.local", JSON.stringify({ introDone: true })));
      await page.route("**/api/**", async route => {
        const pathname = new URL(route.request().url()).pathname;
        if (pathname === `/api/word/${lemma}`) return route.fulfill({ json: { page: toLegacyPage(record, []), detail: null, learning, rarity: null } });
        if (pathname === "/api/me") return route.fulfill({ json: { me: null } });
        return route.fulfill({ json: { rungs: [], stops: [], route: [] } });
      });
      await page.goto("/network/all");
      await page.getByRole("textbox", { name: "Search All words stars" }).fill(lemma);
      await page.getByRole("button", { name: new RegExp(`^${lemma}\\s`) }).first().click();
      const drawer = page.getByRole("complementary", { name: "Word learning drawer" });
      await drawer.locator(`[data-sense-id="${sense.id}"]`).click();
      await page.getByRole("tab", { name: "Use", exact: true }).click();
      const supplement = drawer.getByRole("region", { name: "AI-generated learning" });
      await expect(supplement.getByText("Not editorially verified.")).toBeVisible();
      if (card.note) await expect(supplement.getByText(card.note, { exact: true })).toBeVisible();
      if (card.question) {
        await expect(supplement.getByText(card.question, { exact: true })).toBeVisible();
        await supplement.getByText("Show answer", { exact: true }).click();
        await expect(supplement.getByText(card.answer!, { exact: true })).toBeVisible();
      }
      if (card.patterns.length) await expect(supplement.getByText(card.patterns[0].text, { exact: true })).toBeVisible();
      if (card.audio) {
        await expect(supplement.locator("audio")).toHaveAttribute("src", card.audio.url);
        await supplement.getByRole("button", { name: "Play recording" }).click();
        await expect.poll(() => supplement.locator("audio").evaluate(el => (el as HTMLAudioElement).played.length), { timeout: 15000 }).toBeGreaterThan(0);
        const audio = await page.request.get(card.audio.url);
        expect(audio.ok()).toBe(true);
        expect(createHash("sha256").update(await audio.body()).digest("hex")).toBe(card.audio.sha256);
        await expect(supplement).toContainText("AI voice");
      }
      expect(await supplement.evaluate(element => element.getBoundingClientRect().width)).toBeLessThanOrEqual(width);
    });
  }
}
