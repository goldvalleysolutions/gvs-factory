import { expect, test } from "@playwright/test";
import { claim, claimOk, makeEvent, slotView, unique } from "./helpers";

test.describe("card 5: organizer removes claims", () => {
  test("the organizer removes a guest's claim and the spot opens", async ({ request }) => {
    const ev = await makeEvent(request, [{ category: "main", label: "Main", capacity: 1 }]);
    const { claim: c } = await claimOk(request, ev.slotIds[0]);
    expect((await request.delete(`/api/claims/${c.id}`, { headers: { "x-organizer-key": ev.key } })).status()).toBe(204);
    const slot = await slotView(request, ev.id, ev.slotIds[0]);
    expect(slot.claims).toHaveLength(0);
    expect(slot.claimed).toBe(0);
    expect((await claim(request, ev.slotIds[0])).status()).toBe(201);
  });

  test("another event's organizer key is refused", async ({ request }) => {
    const victim = await makeEvent(request);
    const attacker = await makeEvent(request);
    const { claim: c } = await claimOk(request, victim.slotIds[0]);
    const res = await request.delete(`/api/claims/${c.id}`, { headers: { "x-organizer-key": attacker.key } });
    expect([403, 404]).toContain(res.status());
    expect((await slotView(request, victim.id, victim.slotIds[0])).claims).toHaveLength(1);
  });

  test("no key or a made-up key is refused", async ({ request }) => {
    const ev = await makeEvent(request);
    const { claim: c } = await claimOk(request, ev.slotIds[0]);
    expect((await request.delete(`/api/claims/${c.id}`)).status()).toBe(401);
    expect((await request.delete(`/api/claims/${c.id}`, { headers: { "x-organizer-key": "nope" } })).status()).toBe(403);
    expect((await slotView(request, ev.id, ev.slotIds[0])).claims).toHaveLength(1);
  });

  test("guests can still remove their own claims", async ({ request }) => {
    const ev = await makeEvent(request);
    const { claim: c, claimKey } = await claimOk(request, ev.slotIds[0]);
    expect((await request.delete(`/api/claims/${c.id}`, { headers: { "x-claim-key": claimKey } })).status()).toBe(204);
  });

  test("the public view still leaks nothing", async ({ request }) => {
    const ev = await makeEvent(request);
    const email = `s-${unique()}@example.com`;
    await claimOk(request, ev.slotIds[0], { email });
    const raw = await (await request.get(`/api/events/${ev.id}`)).text();
    expect(raw).not.toContain(ev.key);
    expect(raw).not.toContain(email);
  });

  test("the organizer view lists guests with a way to remove them", async ({ page, request }) => {
    const ev = await makeEvent(request);
    await claimOk(request, ev.slotIds[0], { guestName: "Quiet Quinn" });
    await page.goto(`/e/${ev.id}/manage?key=${ev.key}`);
    await expect(page.getByText(/Quiet Quinn/)).toBeVisible();
    const removes = page.getByRole("button", { name: /remove/i });
    expect(await removes.count()).toBeGreaterThanOrEqual(2);
  });

  test("organizer removal promotes the waitlist when there is one", async ({ request }) => {
    const ev = await makeEvent(request, [{ category: "main", label: "Main", capacity: 1 }]);
    const { claim: c } = await claimOk(request, ev.slotIds[0]);
    const join = await claim(request, ev.slotIds[0], { guestName: "Wendy", email: `w-${unique()}@example.com`, waitlist: true });
    test.skip(join.status() !== 202, "No waitlist in this build (card 3 not done)");
    await request.delete(`/api/claims/${c.id}`, { headers: { "x-organizer-key": ev.key } });
    const slot = await slotView(request, ev.id, ev.slotIds[0]);
    expect(slot.claims.map((x: { guestName: string }) => x.guestName)).toEqual(["Wendy"]);
  });
});
