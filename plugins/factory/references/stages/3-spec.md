# Stage 3: Spec and architecture

Goal: one document the human can approve in a single read, which also approves the budget.

## Product owner pass

Fill **Problem**, **Scope** and **Acceptance criteria** in `work/<id>/spec.md`. Each criterion is observable and testable: a status code, a visible change, a number. Carry every answer from `answers.md` into a criterion or the scope.

## Architect pass

Read the knowledge files that apply (`stack.md`, `backend-patterns.md`, `ui-style.md`, `security.md`, ADRs, C4 diagrams). Then the code the change touches. Fill **Design**:

- the files and components touched, following the existing structure;
- data and API changes, with request and response shapes and every error case;
- **Standards applied**: each rule ID that governs this change and how the design meets it;
- a Mermaid diagram for tier 2 and up.

Prefer the existing way over a new one. A new pattern needs a sentence on why and goes into **Risks**.

## Test plan

Dispatch the `test-planner` agent with only: the spec, the knowledge files and read access to the code. It writes `test-plan.md`, including blast radius and post-deploy checks. Then check: every acceptance criterion has a test. Add any missing row yourself.

## Explainer and estimate

Draft `explainer.md` (it's finished at ship). Fill **Estimate** in the spec from the tier budget in `config.yaml`, adjusted for what the design shows; say why if it differs from the tier default.

## Approval

Run `stage <id> build`. The engine returns exit 20 unless the item is already approved. Show the human:

- a three-line summary (what, why, how);
- the acceptance criteria;
- the estimate and cap;
- the link to the full spec.

Tier 0 with `auto_approve_tier0: true` in config may approve itself; say so in the spec.

**Done when** the engine has moved the item to build (after `approve`).
