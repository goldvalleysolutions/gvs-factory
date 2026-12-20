# Waitlist when a slot is full

**Type:** Feature

When a slot is covered, eager guests have nowhere to go. Organizers want a backup list, so if someone drops out, the next person steps in automatically.

## What we want

- When a slot is full, the event page offers "Join the waitlist" instead of "I'll bring this", with the same name, dish and email fields. Email is required for the waitlist.
- When someone removes their claim from a full slot, the first person on that slot's waitlist automatically becomes a claim, and gets an email saying they're in, with their private claim link if that exists.
- The slot shows how many people are waiting ("2 waiting"), without their names or emails.
- People on the waitlist can leave it from the browser they joined in.

## API contract

- `POST /api/slots/:slotId/claims` keeps working as today. When the slot is full, it still returns `409` with code `SLOT_FULL`, unless the body includes `"waitlist": true`.
- With `"waitlist": true` on a full slot, it returns `202` with `{ waitlistEntry: { id, position }, waitlistKey }`. `email` is required, or it returns `400`.
- `DELETE /api/waitlist/:entryId` with header `x-waitlist-key` removes the entry: `204`.
- `GET /api/events/:id` includes `waiting` (a number) on every slot.
- Promotion happens inside the request that removes the claim, so the next `GET` already shows the promoted guest in `claims`.
