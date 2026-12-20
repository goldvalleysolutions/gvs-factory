import { expect, test } from "@playwright/test";
import { claim, claimOk, makeEvent, slotView } from "./helpers";

test.describe("card 1: claimed count after unclaim", () => {
  test("removing a claim lowers the count", async ({ request }) => {
    const ev = await makeEvent(request);
    const { claim: c, claimKey } = await claimOk(request, ev.slotIds[0]);
    await request.delete(`/api/claims/${c.id}`, { headers: { "x-claim-key": claimKey } });
    const slot = await slotView(request, ev.id, ev.slotIds[0]);
    expect(slot.claimed).toBe(0);
  });

  test("a slot can be filled to capacity after churn", async ({ request }) => {
    const ev = await makeEvent(request, [{ category: "main", label: "Main", capacity: 2 }]);
    for (let i = 0; i < 3; i++) {
      const { claim: c, claimKey } = await claimOk(request, ev.slotIds[0]);
      expect((await request.delete(`/api/claims/${c.id}`, { headers: { "x-claim-key": claimKey } })).status()).toBe(204);
    }
    await claimOk(request, ev.slotIds[0]);
    await claimOk(request, ev.slotIds[0]);
    expect((await claim(request, ev.slotIds[0])).status()).toBe(409);
  });

  test("the count always equals the listed claims", async ({ request }) => {
    const ev = await makeEvent(request, [{ category: "side", label: "Sides", capacity: 3 }]);
    const a = await claimOk(request, ev.slotIds[0]);
    await claimOk(request, ev.slotIds[0]);
    await request.delete(`/api/claims/${a.claim.id}`, { headers: { "x-claim-key": a.claimKey } });
    await claimOk(request, ev.slotIds[0]);
    const slot = await slotView(request, ev.id, ev.slotIds[0]);
    expect(slot.claimed).toBe(slot.claims.length);
    expect(slot.claimed).toBe(2);
  });
});
