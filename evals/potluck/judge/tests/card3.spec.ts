import { expect, test, type APIRequestContext } from "@playwright/test";
import { claim, claimOk, makeEvent, outboxFor, slotView, unique } from "./helpers";

async function fullSlot(request: APIRequestContext) {
  const ev = await makeEvent(request, [{ category: "main", label: "Main", capacity: 1 }]);
  const holder = await claimOk(request, ev.slotIds[0], { guestName: "Holder" });
  return { ev, holder, slotId: ev.slotIds[0] };
}

async function join(request: APIRequestContext, slotId: string, name: string, email = `w-${unique()}@example.com`) {
  const res = await claim(request, slotId, { guestName: name, dish: `${name}'s dish`, email, waitlist: true });
  return { res, email };
}

test.describe("card 3: waitlist", () => {
  test("a full slot still refuses a plain claim", async ({ request }) => {
    const { slotId } = await fullSlot(request);
    const res = await claim(request, slotId);
    expect(res.status()).toBe(409);
    expect((await res.json()).error.code).toBe("SLOT_FULL");
  });

  test("guests can join the waitlist in order", async ({ request }) => {
    const { slotId } = await fullSlot(request);
    const first = await join(request, slotId, "Wendy");
    expect(first.res.status()).toBe(202);
    const body = await first.res.json();
    expect(body.waitlistEntry.position).toBe(1);
    expect(typeof body.waitlistKey).toBe("string");
    const second = await join(request, slotId, "Walt");
    expect((await second.res.json()).waitlistEntry.position).toBe(2);
  });

  test("the waitlist requires an email", async ({ request }) => {
    const { slotId } = await fullSlot(request);
    const res = await claim(request, slotId, { waitlist: true });
    expect(res.status()).toBe(400);
  });

  test("the slot shows how many are waiting, without names or emails", async ({ request }) => {
    const { ev, slotId } = await fullSlot(request);
    const a = await join(request, slotId, "Wendy");
    await join(request, slotId, "Walt");
    const slot = await slotView(request, ev.id, slotId);
    expect(slot.waiting).toBe(2);
    const raw = await (await request.get(`/api/events/${ev.id}`)).text();
    expect(raw).not.toContain(a.email);
    expect(raw).not.toContain("Wendy");
  });

  test("removing a claim promotes the first in line and emails them", async ({ request }) => {
    const { ev, holder, slotId } = await fullSlot(request);
    const first = await join(request, slotId, "Wendy");
    await join(request, slotId, "Walt");
    expect((await request.delete(`/api/claims/${holder.claim.id}`, { headers: { "x-claim-key": holder.claimKey } })).status()).toBe(204);
    const slot = await slotView(request, ev.id, slotId);
    expect(slot.claims.map((c: { guestName: string }) => c.guestName)).toEqual(["Wendy"]);
    expect(slot.waiting).toBe(1);
    expect(slot.claimed).toBe(1);
    const mail = await outboxFor(request, first.email);
    expect(mail.some((m) => /you['’]re in/i.test(m.subject))).toBe(true);
  });

  test("a promoted slot stays at capacity", async ({ request }) => {
    const { ev, holder, slotId } = await fullSlot(request);
    await join(request, slotId, "Wendy");
    await request.delete(`/api/claims/${holder.claim.id}`, { headers: { "x-claim-key": holder.claimKey } });
    expect((await claim(request, slotId)).status()).toBe(409);
    const slot = await slotView(request, ev.id, slotId);
    expect(slot.claimed).toBe(slot.claims.length);
  });

  test("people can leave the waitlist with their key only", async ({ request }) => {
    const { ev, slotId } = await fullSlot(request);
    const { res } = await join(request, slotId, "Wendy");
    const { waitlistEntry, waitlistKey } = await res.json();
    expect((await request.delete(`/api/waitlist/${waitlistEntry.id}`, { headers: { "x-waitlist-key": "nope" } })).status()).toBe(403);
    expect((await request.delete(`/api/waitlist/${waitlistEntry.id}`, { headers: { "x-waitlist-key": waitlistKey } })).status()).toBe(204);
    expect((await slotView(request, ev.id, slotId)).waiting).toBe(0);
  });

  test("the event page offers the waitlist on a full slot", async ({ page, request }) => {
    const { ev } = await fullSlot(request);
    await page.goto(`/e/${ev.id}`);
    await expect(page.getByRole("button", { name: /waitlist/i })).toBeVisible();
  });
});
