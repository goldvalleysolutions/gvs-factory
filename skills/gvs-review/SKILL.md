---
name: gvs-review
description: Independent two-pass review of a pull request - four specialist lenses, then Arbiter triage - posted as one GitHub PR comment per round.
disable-model-invocation: true
argument-hint: <pull request>
---

# gvs-review

The factory root is two folders above this skill's base directory. `docs/process.md` there is the authority; this skill is the working checklist for its section named below. Section: 7, Review.

Run this in a session that did not write the code. If you wrote any of it, stop and hand it off.

1. **Pin the head.** Record the exact head SHA and the round number (1 to 3). Round 4 never starts: after round 3, the human decides.
2. **Gather:** the diff, changed files, the brief and plan, the repo's `docs/*-standards.md`, and the PR's Local verification block. Confirm the block was run on this exact head.
3. **Pass 1, four lenses.** For each, list findings with file:line, why it matters and what fixes it, and a verdict:
   1. Requirements & Spec: every acceptance criterion met, edge cases covered.
   2. Architecture & Standards/Patterns: follows the living standards and approved shapes.
   3. UX & Visuals: UX patterns, desktop and mobile, accessibility, formatting.
   4. Security & Privacy: auth, permissions, injection and XSS, secrets, data boundaries, side effects.
4. **Pass 2, Arbiter.** Keep real bugs, missing requirements, regressions, pattern drift, security risks and missing evidence. Dismiss style preferences with no standard behind them and speculative concerns. Dismissing an architecture, UX-pattern or security finding needs a written justification.
5. **Post one PR comment** (`gh pr comment`) with: reviewed SHA and round; the lens verdict table (PASS or CHANGES per lens); kept findings (action required); dismissed findings with the Arbiter's rationale. The overall verdict is PASS only if no kept finding blocks.

**Done when** the comment is posted on the PR for this exact head, with every Pass 1 finding either kept or dismissed with a reason.
