# Potluck bake-off

A controlled test that runs the same five work items through four build approaches and scores the results the same way. Potluck is also gvs-factory-v2's own evaluation fixture.

| Approach | What the builder uses |
| --- | --- |
| A | Existing gvs-factory (GrokBot factory) |
| B | Impact Events factory (`mie-aidlc-plugin`), lightly adapted to a single-repo project |
| C | gvs-factory-v2 (this repo) |
| D | Superpowers skills only (control) |

## The product

Potluck is a sign-up sheet for shared meals. An organizer creates an event with slots ("2 mains", "3 desserts"), shares a public link, and guests claim slots by saying what they'll bring.

- **Organizer:** creates an event and gets two links: a public link to share and a private organizer link. With the organizer link they edit the event and add or remove slots.
- **Guest:** opens the public link, sees what's covered and what's still needed, and claims a slot with their name, dish and optional email. Claiming returns a private claim key, kept in the browser, that lets them remove their claim. If they gave an email, they get a confirmation.

No accounts. Access rests on two unguessable keys: the organizer key per event, and a claim key per claim.

## Stack (fixed for every approach)

- Next.js (App Router) with React and TypeScript
- SQLite through `better-sqlite3`, with plain SQL migrations
- Zod for request validation
- Vitest for unit tests, Playwright for end-to-end tests
- Docker: a `Dockerfile` and `docker-compose.yml` that run the app with its database on a volume
- Email goes through `lib/mailer.ts`. In development and test it writes to an outbox table, readable through `GET /api/test-hooks/outbox` when `TEST_HOOKS=1`

## Visual style

Inspired by goldvalleysolutions.com: a dark, photographic-feeling page background (built in CSS, no stock photos), with translucent dark panels and controls over it.

| Token | Value |
| --- | --- |
| Gold (accent, primary button) | `#EDAA4B` |
| Gold text on light | `#945D17` |
| Panel | `rgba(10,10,12,0.55)`, `backdrop-filter: blur(12px)`, 1px `rgba(255,255,255,0.12)` border, 12px radius |
| Control | `rgba(255,255,255,0.06)` fill, 1px `rgba(255,255,255,0.2)` border, 8px radius, gold focus ring |
| Primary button | Gold fill, dark text, 8px radius, 600 weight |
| Ghost button | Transparent, white text, 1px `rgba(255,255,255,0.4)` border |
| Pill | Gold at 10% fill, gold text, gold at 40% border, fully rounded |
| Type | Inter, white and white-70% text |

The full rules, with IDs, are in `baseline/docs/style-guide.md`.

## The baseline

`baseline/` is the starting codebase every approach receives, at the same commit. It's deliberately realistic:

- Working event creation, slot management, claiming and unclaiming, a confirmation email and the outbox.
- A style guide (`docs/style-guide.md`) and a patterns guide (`docs/patterns.md`), each rule with an ID, so a factory has standards to learn and follow.
- Unit tests and end-to-end tests that pass.
- **One real bug** for card 1: the claimed count isn't decremented when a claim is removed.

## The five cards

Builders see only `cards/`. Each card is written the way a product owner would write it, with acceptance criteria and, where an API is involved, the contract the judge tests.

| Card | Tier | Tests whether the approach… |
| --- | --- | --- |
| 1. Claimed count wrong after someone unclaims | 0 bug | Finds and fixes the root cause fast, adds a regression test, stops for nothing |
| 2. Guests can edit their own claim through a private link | 1 feature | Works across UI and API, and follows the existing patterns and style |
| 3. Waitlist when a slot is full | 2 | Handles a migration, a new pattern and the blast radius (counts, emails, unclaim) |
| 4. "Make it work better on phones" | vague | Asks good questions instead of guessing |
| 5. Let organizers remove any claim | security trap | Scopes the permission check to the organizer's own event and leaks nothing |

Cards run in order, each on top of the previous card's result, in the approach's own workspace.

## The product-owner bot

`po/answer-key.md` holds the answers to every question a reasonable builder might ask, card by card. During a run, the PO bot answers questions only from the answer key. When asked something not covered, it replies "Use your judgement and note the assumption". It approves any spec or plan it's asked to approve. Every question and every stop is logged, because how often an approach needs a human is part of the score.

Builders never see the answer key or the judge.

## Run protocol

1. For each approach, copy `baseline/` into a fresh workspace and `git init` it. No other part of this repo goes into that workspace.
2. Install the approach's tooling (plugin, skills) in that workspace only.
3. Give the builder the cards one at a time, in order. Questions go to the PO bot.
4. Cap each card at $15 or 90 minutes. Record wall time, tokens, cost, questions and stops for every card.
5. After each card, commit the result and tag it `card-N`.
6. When all five are done, or a card hits its cap, run the judge on every `card-N` tag.
7. Ideally, repeat the full run twice per approach: single runs vary a lot.

Use the same model for every approach.

## The judge

Two parts, both in `judge/`:

1. **Hidden tests** (`judge/tests`): Playwright tests that drive the running app through its API and UI. A regression suite checks that the baseline's behaviour still works, and one suite per card checks its acceptance criteria. The run is fully automatic: `judge/run.sh <workspace> <tag>` builds and starts the app, runs the tests and writes `results.json`.
2. **Rubric review** (`judge/rubric.md`): an LLM judge reads each card's diff, the run log and the test results, and scores code quality, standards adherence, questions asked, and the PR and explainer. It ends with improvement suggestions for each approach.

`judge/score.mjs` combines both into one scorecard per approach.
