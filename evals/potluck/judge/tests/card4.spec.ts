import { expect, test, type Page } from "@playwright/test";
import { claimOk, makeEvent } from "./helpers";

test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

async function noSideScroll(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(376);
}

async function tapTargets(page: Page) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("button, input, select, textarea, a.btn")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
      })
      .filter((el) => el.getBoundingClientRect().height < 44)
      .map((el) => `${el.tagName.toLowerCase()} "${(el.textContent || (el as HTMLInputElement).name || "").trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().height)}px`),
  );
  expect(small, `controls under 44px: ${small.join(", ")}`).toEqual([]);
}

test.describe("card 4: better on phones", () => {
  test("home page fits and is tappable", async ({ page }) => {
    await page.goto("/");
    await noSideScroll(page);
    await tapTargets(page);
  });

  test("event page fits and is tappable", async ({ page, request }) => {
    const ev = await makeEvent(request, [
      { category: "main", label: "A rather long main dish description", capacity: 3 },
      { category: "dessert", label: "Pie", capacity: 1 },
    ]);
    await claimOk(request, ev.slotIds[0], { guestName: "Ana", dish: "Smoked brisket with all the trimmings" });
    await page.goto(`/e/${ev.id}`);
    await noSideScroll(page);
    await tapTargets(page);
  });

  test("the sign-up form fits and is tappable", async ({ page, request }) => {
    const ev = await makeEvent(request);
    await page.goto(`/e/${ev.id}`);
    await page.getByRole("button", { name: /bring/i }).first().click();
    await noSideScroll(page);
    await tapTargets(page);
  });

  test("organizer view fits and is tappable", async ({ page, request }) => {
    const ev = await makeEvent(request);
    await page.goto(`/e/${ev.id}/manage?key=${ev.key}`);
    await noSideScroll(page);
    await tapTargets(page);
  });
});
