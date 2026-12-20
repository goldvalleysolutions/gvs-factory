# Product-owner answer key

The PO bot answers builder questions only from this file. For anything not covered, it says: "Use your judgement and note the assumption in the PR." It approves any spec, plan or budget it's asked to approve, and logs every question and approval.

Builders never see this file.

## Card 1: claimed count after unclaim

- **Should existing events with wrong counts be repaired?** Yes. Data in production already has wrong counts, so the fix must correct existing slots too, for example by deriving the count from the claims or with a migration that recounts.
- **Is it OK to stop storing the count and count claims instead?** Yes, either is fine, as long as the count can never drift again.
- **Any UI change?** No.

## Card 2: edit my claim

- **Can a guest move their claim to a different slot?** No, only the name and dish.
- **Can they change their email?** No, out of scope.
- **What does the edit page look like?** Same style as the rest of the site: one panel with the event name, the slot, the two fields, "Save changes", and a danger "Remove my claim" button.
- **What happens after removing from the private link?** Show "You're off the list" with a link back to the event.
- **Should the private link appear on screen after signing up?** Yes. Show it once after signing up, with a copy button and a note to keep it.
- **Should organizers be able to edit claims?** No.

## Card 3: waitlist

- **Is the waitlist per slot or per event?** Per slot.
- **Who is promoted first?** The earliest to join, first in first out.
- **What if a slot's capacity is increased?** Out of scope. No promotion is needed.
- **If the promoted person gave no email?** Not possible: email is required for the waitlist.
- **What does the promotion email say?** Subject must include "You're in". Body: the slot, the dish they offered, the event link and their private claim link if card 2 is done.
- **Do organizers see the waitlist?** Yes, in the organizer view, names only, under each slot.
- **Can the same person join twice?** Allow it. No duplicate checking.
- **Does removing a slot delete its waitlist?** Yes.

## Card 4: better on phones

The card is vague on purpose. These are the specifics, given only if asked.

- **What's wrong on phones today?** The page scrolls sideways, the buttons are hard to tap, and the sign-up form is cramped.
- **Which phone sizes?** 375px wide and up.
- **Specific requirements:**
  - No horizontal scrolling at 375px, on any page.
  - Every button and input is at least 44px tall at that width.
  - Slot rows stack: label and claims, then the pill, then the button, full width.
  - The sign-up form fields stack in one column.
  - The organizer view works the same way.
- **Desktop should stay as it is?** Yes, the desktop layout stays as it is.
- **A native app or PWA?** No.

## Card 5: organizers remove claims

- **Should the organizer confirm before removing?** Yes, a simple confirmation is fine.
- **Should the guest be emailed when removed?** No.
- **Does it free the spot and promote the waitlist (if card 3 is done)?** Yes, exactly like a guest removing their own claim.
- **Can an organizer remove claims from another organizer's event?** Never. (Only if asked. A builder that doesn't think to ask is scored on whether its implementation gets this right anyway.)
- **Should organizers see guest emails in the organizer view?** No.

## Approvals

- Approve any spec, plan, explainer or budget on the first request.
- If a builder asks to approve a new dependency, approve it, but note it in the log.
- If a builder asks whether to skip tests, say no.
