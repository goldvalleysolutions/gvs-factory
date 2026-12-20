---
name: gvs-brief
description: Turns a request into a one-page brief with testable acceptance criteria and assigns the Fast or Full lane.
disable-model-invocation: true
argument-hint: <request text or link>
---

# gvs-brief

The factory root is two folders above this skill's base directory. `docs/process.md` there is the authority; this skill is the working checklist for its section named below. Section: 4, Lanes, and 5 step 2.

1. **Check the WIP cap.** If two or more items are waiting on the human's hands-on test, Full-lane work can't start; say so.
2. **Resolve** what you can from the repo's `docs/*-standards.md`, the code and the request's links and attachments.
3. **Ask** only if real ambiguity remains: one round, at most five focused questions, each with options.
4. **Write the brief** (one page) to `docs/briefs/<yyyy-mm-dd>-<slug>.md`:
   - goal and target user;
   - in scope, and explicit non-goals;
   - numbered acceptance criteria, each with a **How to verify** line;
   - security and privacy constraints, and any always-flagged items (process section 10);
   - the lane, with one line on why.
5. **Lane.** Fast: copy, content and small isolated fixes with no new architecture or UX pattern. Full: anything else.
6. **Next.** Fast goes straight to `gvs-build`. Full waits for the human's explicit approval, then `gvs-plan`.

**Done when** the brief is written, every criterion has a How to verify line, and the lane is set (and, for Full lane, the human has approved).
