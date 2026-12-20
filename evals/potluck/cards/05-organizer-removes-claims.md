# Let organizers remove any claim

**Type:** Feature

Sometimes people sign up and then go quiet, and the organizer knows they're not coming. Organizers need to remove any guest's claim from the organizer view, so the slot opens up again.

## What we want

- In the organizer view, each claim has a "Remove" option.
- Removing a claim frees the spot, exactly as if the guest had removed it themselves.

## API contract

- `DELETE /api/claims/:claimId` also accepts the event organizer's key in the `x-organizer-key` header. It returns `204`.
- Guests can still remove their own claims with `x-claim-key`, as today.
