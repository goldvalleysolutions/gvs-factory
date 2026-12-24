# Stage 3: Spec and architecture

Goal: one document the human can approve in a single read, which also approves the budget.

## Product owner pass

Fill **Problem**, **Scope** and **Acceptance criteria** in `work/<id>/spec.md`. Each criterion is observable and testable: a status code, a visible change, a number. Carry every answer from `answers.md` into a criterion or the scope.

## Architect pass

Read the knowledge files that apply to the surfaces in `request.md` (`stack.md` always; `backend-patterns.md`, `ui-style.md`, `security.md`, ADRs and C4 diagrams as relevant). Then the code the change touches, found with `grep`, not by reading folders whole. Fill **Design**:

- the files and components touched, following the existing structure;
- data and API changes, with request and response shapes and every error case;
- **Standards applied**: each rule ID that governs this change and how the design meets it;
- a Mermaid diagram for tier 2 and up.

Prefer the existing way over a new one. A new pattern needs a sentence on why and goes into **Risks**.

## Test plan

At tier `pipeline.test_planner_min_tier` (default 2) and up, dispatch the `test-planner` agent as a fresh agent (model size `models.test`) with only paths: the spec, `knowledge/testing.md`, `knowledge/key-flows.md` and read access to the code. It writes `test-plan.md`, including blast radius and post-deploy checks. Below that tier, write `test-plan.md` yourself: one row per acceptance criterion, plus the regression checks the design's blast radius needs. Either way, check every acceptance criterion has a test and add any missing row.

Every row has a **Kind**: `AC` (proves an acceptance criterion), `regression` (something that works today and must keep working), or `edge` (a limit or unusual input beyond the criteria). Below tier 3, write at most one `edge` row per acceptance criterion; choose the ones a user is likely to hit.

## Explainer and estimate

Fill the spec's `## Summary` (3 to 5 bullets: what, why, how, estimate). Draft `explainer.md` (it's finished at ship). Fill **Estimate** in the spec from the tier budget in `config.yaml`, adjusted for what the design shows; say why if it differs from the tier default.

## Approval

Run `stage <id> build`. The engine returns exit 20 unless the item is already approved. When it does, `handoff` includes a relayable `message` for the human — deliver it; never stop silently.

Show the human (or put in the message body):

- a three-line summary (what, why, how);
- the acceptance criteria;
- the estimate and cap;
- the link to the full spec.

Auto-approval without asking:
- `pipeline.unattended: true` — the engine approves and continues (`approvedBy: unattended`).
- Tier 0 with `auto_approve_tier0: true` — the engine approves (`approvedBy: tier0-auto`); say so in the spec.

**Done when** the engine has moved the item to build (after `approve` or an auto-approval).
