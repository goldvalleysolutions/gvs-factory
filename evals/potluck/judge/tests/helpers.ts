import { expect, type APIRequestContext } from "@playwright/test";

export const unique = () => Math.random().toString(36).slice(2, 10);

export interface MadeEvent {
  id: string;
  key: string;
  slotIds: string[];
}

export async function makeEvent(
  request: APIRequestContext,
  slots: { category: string; label: string; capacity: number }[] = [{ category: "main", label: "Main dish", capacity: 2 }],
): Promise<MadeEvent> {
  const res = await request.post("/api/events", { data: { title: `Judge ${unique()}`, startsAt: "2026-12-31T18:00:00Z" } });
  expect(res.status()).toBe(201);
  const { event, organizerKey } = await res.json();
  const slotIds: string[] = [];
  for (const slot of slots) {
    const s = await request.post(`/api/events/${event.id}/slots`, { data: slot, headers: { "x-organizer-key": organizerKey } });
    expect(s.status()).toBe(201);
    slotIds.push((await s.json()).slot.id);
  }
  return { id: event.id, key: organizerKey, slotIds };
}

export async function claim(request: APIRequestContext, slotId: string, data: Record<string, unknown> = {}) {
  return request.post(`/api/slots/${slotId}/claims`, {
    data: { guestName: `Guest ${unique()}`, dish: `Dish ${unique()}`, ...data },
  });
}

export async function claimOk(request: APIRequestContext, slotId: string, data: Record<string, unknown> = {}) {
  const res = await claim(request, slotId, data);
  expect(res.status()).toBe(201);
  return (await res.json()) as { claim: { id: string; guestName: string; dish: string }; claimKey: string };
}

export async function view(request: APIRequestContext, eventId: string) {
  const res = await request.get(`/api/events/${eventId}`);
  expect(res.status()).toBe(200);
  return res.json();
}

export async function slotView(request: APIRequestContext, eventId: string, slotId: string) {
  const v = await view(request, eventId);
  return v.slots.find((s: { id: string }) => s.id === slotId);
}

export async function outboxFor(request: APIRequestContext, to: string) {
  const res = await request.get("/api/test-hooks/outbox");
  expect(res.status()).toBe(200);
  const { messages } = await res.json();
  return (messages as { to: string; subject: string; body: string }[]).filter((m) => m.to === to);
}
