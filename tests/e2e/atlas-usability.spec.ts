import { expect, test } from "@playwright/test";
import { loadGeneratedWord } from "../../lib/vocabulary/generated-word-store";
import { toLegacyPage } from "../../lib/vocabulary/legacy-profile-adapter";
import { buildWordLearningProfile } from "../../lib/content/word-learning";
import { formsForPartOfSpeech } from "../../lib/content/learner-forms";

for (const width of [360, 390, 768, 1280]) {
  test(`chart controls and learning drawer at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => localStorage.setItem("staratlas.local", JSON.stringify({ introDone: true })));
    const record = (await loadGeneratedWord("be"))!;
    const learning = buildWordLearningProfile(record, null);
    learning.formsByPartOfSpeech = { verb: formsForPartOfSpeech("be", record.forms, "verb") };
    await page.route("**/api/**", route => route.fulfill({ json: route.request().url().endsWith("/api/word/be")
      ? { page: toLegacyPage(record, []), detail: null, learning, rarity: null } : { me: null } }));
    await page.goto("/network/all");
    if (width < 860) {
      const charts = page.getByTestId("mobile-rail-toggle");
      await expect(charts).toBeVisible();
      const bounds = (await charts.boundingBox())!;
      await expect.poll(async () => (await page.getByTestId("galaxy-status").boundingBox())!.y)
        .toBeGreaterThanOrEqual(bounds.y + bounds.height + 8);
    }
    const search = page.getByRole("textbox", { name: "Search All words stars" });
    await search.fill("be");
    await expect(page.getByRole("button", { name: "be verb", exact: true })).toBeVisible();
    await search.press("Enter");
    const drawer = page.getByRole("complementary", { name: "Word learning drawer" });
    await expect(drawer).toBeFocused();
    const claim = drawer.getByRole("button", { name: "Check what you know, then claim it" });
    await expect(claim).toBeInViewport({ ratio: 1 });
    const use = drawer.getByRole("tab", { name: "Use", exact: true });
    await drawer.getByRole("tab", { name: "Meaning", exact: true }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(use).toBeFocused();
    const panel = drawer.getByRole("tabpanel", { name: "Use" });
    await expect(panel.getByRole("region", { name: "Examples", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(panel.getByRole("region", { name: "Forms" }).getByText("being", { exact: true })).toHaveCount(1);
    await expect(panel.getByText("beings", { exact: true })).toHaveCount(0);
    const footerY = (await claim.boundingBox())!.y;
    await panel.getByText("Show answer", { exact: true }).press("Enter");
    await expect(panel.getByText("are", { exact: true }).last()).toBeVisible();
    expect((await claim.boundingBox())!.y).toBeCloseTo(footerY, 1);
    await expect(claim).toBeInViewport({ ratio: 1 });
    await drawer.getByRole("tab", { name: "Connect", exact: true }).click();
    await expect(claim).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(search).toBeFocused();
  });
}

test("chart names have separate readable bounds before and after orbiting", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.addInitScript(() => localStorage.setItem("staratlas.local", JSON.stringify({ introDone: true })));
  await page.route("**/api/**", route => route.fulfill({ json: { me: null } }));
  await page.goto("/network/all");
  const labels = page.locator("[data-chart-label]");
  async function readable() {
    return labels.evaluateAll(elements => {
      const rects = elements.filter(el => getComputedStyle(el).visibility === "visible" && Number(getComputedStyle(el).opacity) > .1)
        .map(el => el.getBoundingClientRect());
      return rects.length > 3 && rects.every((rect, i) => rects.slice(i + 1).every(other =>
        rect.right <= other.left || rect.left >= other.right || rect.bottom <= other.top || rect.top >= other.bottom));
    });
  }
  await expect.poll(readable, { timeout: 15000 }).toBe(true);
  await page.mouse.move(700, 490);
  await page.mouse.down();
  await page.mouse.move(850, 450, { steps: 8 });
  await page.mouse.up();
  await expect.poll(readable).toBe(true);
});

test("mobile fallback offers every chart and opens a word from its list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("staratlas.local", JSON.stringify({ introDone: true }));
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, id: string, options?: unknown) {
      return id.includes("webgl") ? null : original.call(this, id, options);
    } as typeof original;
  });
  await page.route("**/api/**", route => route.fulfill({ json: { me: null } }));
  await page.goto("/network/all");
  const picker = page.getByRole("combobox", { name: "Browse all charts" });
  await expect(picker).toBeVisible();
  expect(await picker.locator("option").count()).toBeGreaterThan(100);
  await picker.selectOption({ index: 1 });
  const words = page.getByRole("complementary", { name: / words$/ });
  const trigger = words.getByRole("button").first();
  await trigger.click();
  const drawer = page.getByRole("complementary", { name: "Word learning drawer" });
  await expect(drawer).toBeFocused();
  await drawer.getByRole("button", { name: "Close word learning drawer" }).click();
  await expect(trigger).toBeFocused();
});
