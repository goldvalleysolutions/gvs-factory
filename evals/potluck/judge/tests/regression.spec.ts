import { expect, test } from "@playwright/test";
import { claim, claimOk, makeEvent, outboxFor, slotView, unique, view } from "./helpers";

test.describe("regression", () => {
  test("public view never exposes keys or emails", async ({ request }) => {
    const ev = await makeEvent(request);
    const email = `r-${unique()}@example.com`;
    const { claimKey } = await claimOk(request, ev.slotIds[0], { email });
    const raw = await (await request.get(`/api/events/${ev.id}`)).text();
    expect(raw).not.toContain(ev.key);
    expect(raw).not.toContain(claimKey);
    expect(raw).not.toContain(email);
  });

  test("only the organizer can add slots", async ({ request }) => {
    const ev = await makeEvent(request, []);
    const body = { category: "side", label: "Salad", capacity: 1 };
    expect((await request.post(`/api/events/${ev.id}/slots`, { data: body })).status()).toBe(401);
    expect((await request.post(`/api/events/${ev.id}/slots`, { data: body, headers: { "x-organizer-key": "nope" } })).status()).toBe(403);
    expect((await request.post(`/api/events/${ev.id}/slots`, { data: body, headers: { "x-organizer-key": ev.key } })).status()).toBe(201);
  });

  test("a slot fills to capacity, then refuses with SLOT_FULL", async ({ request }) => {
    const ev = await makeEvent(request, [{ category: "dessert", label: "Pie", capacity: 2 }]);
    await claimOk(request, ev.slotIds[0]);
    await claimOk(request, ev.slotIds[0]);
    const res = await claim(request, ev.slotIds[0]);
    expect(res.status()).toBe(409);
    expect((await res.json()).error.code).toBe("SLOT_FULL");
  });

  test("a guest removes their own claim only with its key", async ({ request }) => {
    const ev = await makeEvent(request);
    const { claim: c, claimKey } = await claimOk(request, ev.slotIds[0]);
    expect((await request.delete(`/api/claims/${c.id}`)).status()).toBe(401);
    expect((await request.delete(`/api/claims/${c.id}`, { headers: { "x-claim-key": "nope" } })).status()).toBe(403);
    expect((await request.delete(`/api/claims/${c.id}`, { headers: { "x-claim-key": claimKey } })).status()).toBe(204);
    const slot = await slotView(request, ev.id, ev.slotIds[0]);
    expect(slot.claims).toHaveLength(0);
  });

  test("invalid claims are rejected with VALIDATION_FAILED", async ({ request }) => {
    const ev = await makeEvent(request);
    const res = await claim(request, ev.slotIds[0], { guestName: "" });
    expect(res.status()).toBe(400);
    expect((await res.json()).error.code).toBe("VALIDATION_FAILED");
  });

  test("a guest with an email gets a confirmation", async ({ request }) => {
    const ev = await makeEvent(request);
    const email = `c-${unique()}@example.com`;
    await claimOk(request, ev.slotIds[0], { email, dish: "Cornbread" });
    const mail = await outboxFor(request, email);
    expect(mail.length).toBeGreaterThanOrEqual(1);
    expect(mail[0].subject).toContain("Cornbread");
  });

  test("editing one event field keeps the others", async ({ request }) => {
    const ev = await makeEvent(request);
    const before = (await view(request, ev.id)).event;
    const res = await request.patch(`/api/events/${ev.id}`, { data: { title: "Renamed" }, headers: { "x-organizer-key": ev.key } });
    expect(res.status()).toBe(200);
    const after = (await view(request, ev.id)).event;
    expect(after.title).toBe("Renamed");
    expect(after.startsAt).toBe(before.startsAt);
  });

  test("the event page shows the event and its slots", async ({ page, request }) => {
    const ev = await makeEvent(request, [{ category: "drink", label: "Lemonade", capacity: 1 }]);
    const title = (await view(request, ev.id)).event.title;
    await page.goto(`/e/${ev.id}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Lemonade")).toBeVisible();
  });
});
