# Stage 2: Readiness

Goal: decide whether the request can be built without guessing at anything that matters. A small model is enough here (`models.readiness`).

## The checklist

Score one point for each that holds, using the request, attachments, code and knowledge files:

1. **Who**: the user or role affected is clear.
2. **Problem**: what's wrong or missing today is clear.
3. **Outcome**: what "done" looks like is observable.
4. **Scope**: what's out of scope is clear, or the request is small enough that it doesn't matter.
5. **Behaviour**: the main path and the obvious error cases are specified or inferable from existing patterns.
6. **Data**: any new or changed data has a clear shape and owner.
7. **Design**: UI changes have a design, or the style guide covers them unambiguously.
8. **Constraints**: limits (performance, security, compatibility) are stated or covered by knowledge rules.

Record the score and each miss in `work/<id>/readiness.md`, under a `## Summary` of 3 to 5 bullets. A request marked `DECISION: NEEDS-INFO` at intake always asks here.

## Design audit

When the request has a Figma design or screenshots, compare them to `knowledge/ui-style.md`. List every difference with the rule ID it breaks. Differences become questions: "the design uses 14px body text; UI-004 says 16px. Follow the design, or the rule?"

## Grill

When the score is below `intake.readiness_threshold`, or the design audit found differences, ask. Write every question at once, each with 2–4 concrete choices drawn from the code and knowledge, plus a free answer. Never ask what the code, knowledge or attachments already answer. A vague request ("make it better on phones") always gets questions that pin down observable targets.

`ask` returns exit 10: stop and hand back. On resume, read `answers.md`, rescore, and continue.

**Done when** the score meets the threshold and every design difference has a decision. Then `stage <id> spec`.
