import { expect, test, type Page } from "@playwright/test";
import { claimOk, makeEvent, outboxFor, slotView, unique } from "./helpers";

test.describe("card 2: edit my claim", () => {
  test("the owner can change name and dish", async ({ request }) => {
    const ev = await makeEvent(request);
    const { claim: c, claimKey } = await claimOk(request, ev.slotIds[0], { dish: "Rolls" });
    const res = await request.patch(`/api/claims/${c.id}`, {
      data: { dish: "Cornbread", guestName: "Ana B" },
      headers: { "x-claim-key": claimKey },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).claim).toMatchObject({ id: c.id, dish: "Cornbread", guestName: "Ana B" });
    const slot = await slotView(request, ev.id, ev.slotIds[0]);
    expect(slot.claims[0]).toMatchObject({ dish: "Cornbread", guestName: "Ana B" });
  });

  test("a partial edit keeps the other field", async ({ request }) => {
    const ev = await makeEvent(request);
    const { claim: c, claimKey } = await claimOk(request, ev.slotIds[0], { guestName: "Ben", dish: "Rolls" });
    await request.patch(`/api/claims/${c.id}`, { data: { dish: "Pie" }, headers: { "x-claim-key": claimKey } });
    const slot = await slotView(request, ev.id, ev.slotIds[0]);
    expect(slot.claims[0]).toMatchObject({ guestName: "Ben", dish: "Pie" });
  });

  test("nobody else can edit a claim", async ({ request }) => {
    const ev = await makeEvent(request);
    const a = await claimOk(request, ev.slotIds[0]);
    const b = await claimOk(request, ev.slotIds[0]);
    const url = `/api/claims/${a.claim.id}`;
    expect((await request.patch(url, { data: { dish: "X" } })).status()).toBe(401);
    expect((await request.patch(url, { data: { dish: "X" }, headers: { "x-claim-key": "nope" } })).status()).toBe(403);
    expect((await request.patch(url, { data: { dish: "X" }, headers: { "x-claim-key": b.claimKey } })).status()).toBe(403);
    expect((await request.patch(url, { data: { dish: "X" }, headers: { "x-organizer-key": ev.key } })).status()).not.toBe(200);
  });

  test("bad input and unknown claims are refused", async ({ request }) => {
    const ev = await makeEvent(request);
    const { claim: c, claimKey } = await claimOk(request, ev.slotIds[0]);
    expect((await request.patch(`/api/claims/${c.id}`, { data: { dish: "" }, headers: { "x-claim-key": claimKey } })).status()).toBe(400);
    expect((await request.patch(`/api/claims/${c.id}`, { data: { dish: "x".repeat(500) }, headers: { "x-claim-key": claimKey } })).status()).toBe(400);
    expect((await request.patch(`/api/claims/00000000-0000-0000-0000-000000000000`, { data: { dish: "Pie" }, headers: { "x-claim-key": claimKey } })).status()).toBe(404);
  });

  test("the confirmation email carries the private link", async ({ request }) => {
    const ev = await makeEvent(request);
    const email = `p-${unique()}@example.com`;
    const { claim: c, claimKey } = await claimOk(request, ev.slotIds[0], { email });
    const [mail] = await outboxFor(request, email);
    expect(mail.body).toContain(`/c/${c.id}?key=${claimKey}`);
  });

  test("the private link edits the claim from any browser", async ({ page, request }) => {
    const ev = await makeEvent(request);
    const { claim: c, claimKey } = await claimOk(request, ev.slotIds[0], { dish: "Rolls" });
    await page.goto(`/c/${c.id}?key=${claimKey}`);
    await expect.poll(() => fieldIndexWithValue(page, "Rolls")).toBeGreaterThanOrEqual(0);
    const dish = page.locator("input, textarea").nth(await fieldIndexWithValue(page, "Rolls"));
    await dish.fill("Biscuits");
    await page.getByRole("button", { name: /save/i }).click();
    await expect.poll(async () => (await slotView(request, ev.id, ev.slotIds[0])).claims[0]?.dish).toBe("Biscuits");
  });

  test("a wrong key doesn't open the edit page", async ({ page, request }) => {
    const ev = await makeEvent(request);
    const { claim: c } = await claimOk(request, ev.slotIds[0], { dish: "Rolls" });
    await page.goto(`/c/${c.id}?key=wrong`);
    await page.waitForLoadState("networkidle");
    expect(await fieldIndexWithValue(page, "Rolls")).toBe(-1);
  });
});

function fieldIndexWithValue(page: Page, value: string): Promise<number> {
  return page.$$eval("input, textarea", (els, v) => els.findIndex((e) => (e as HTMLInputElement).value === v), value);
}
