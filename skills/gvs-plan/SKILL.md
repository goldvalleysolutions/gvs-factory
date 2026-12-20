---
name: gvs-plan
description: Breaks an approved Full-lane brief into thin end-to-end slices, checked against the repo's standards, with a test and eval plan.
disable-model-invocation: true
argument-hint: <brief path>
---

# gvs-plan

The factory root is two folders above this skill's base directory. `docs/process.md` there is the authority; this skill is the working checklist for its section named below. Section: 5 step 3, and 6.

1. **Read** the approved brief and every `docs/*-standards.md` in the repo.
2. **Slice** the work into thin end-to-end slices, each buildable, reviewable and verifiable on its own. For each slice, name the approved shape it follows (standard and example path). A slice that needs a new shape stops here: describe it and ask the human.
3. **Map checks.** For every acceptance criterion: positive, negative and environment checks, and which slice covers it.
4. **Evals.** For plugin or agent-behavior work, define the bounded eval set and pass criteria (process section 8).
5. **Write** the plan to `docs/plans/<brief-slug>.md`. Use `templates/spec.md` for its shape.
6. **One revision round** at most; open trade-offs after that go to the human.

**Done when** every acceptance criterion maps to a slice and checks, every slice names its approved shape, and no new shape is unapproved.
