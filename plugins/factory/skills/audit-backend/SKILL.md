---
name: audit-backend
description: On-demand audit of backend code against the project's architecture patterns, for consistency and lean code.
disable-model-invocation: true
---

# Backend audit

Judge the backend against `.factory/knowledge/backend-patterns.md`, `stack.md`, the ADRs and the C4 container and component diagrams, then against two leading ideas: **one way** (similar problems solved the same way) and **lean** (no code that doesn't earn its place). Write the report in the format in [`../../references/audit-report.md`](../../references/audit-report.md), with the `BE-` prefix.

## 1. Run the tools

Run the project's lint, typecheck and test commands from config. Then, through `npx` without installing into the project: `knip` (unused code and dependencies), `jscpd` (duplicates, threshold 30 tokens) and `madge --circular`. Tool output is evidence, never a finding by itself.

## 2. Check the architecture

- Does the code match the C4 diagrams? Report every handler, service, table or integration the diagrams don't show, and the reverse.
- Do the layers hold, for example handler, then service, then data access? Report every layer skip.
- Does every ADR still hold in the code?

## 3. Check the rules

For every `must` and `should` rule, search for conforming and breaking examples and record each break with its rule ID.

**Done when** every rule has been checked and has a count of breaks, even if zero.

## 4. Check **one way**

List every way the code solves each recurring problem:

- Request validation, error handling and error response shape.
- Authorization (for example the Lambda authorizer and the RBAC checks in handlers), and caching of permissions.
- Data access, transactions, pagination and filtering.
- Logging and observability, config and secrets access.
- Calls to external services (Stripe, SendGrid, Twilio and so on): retries, timeouts, idempotency and webhook verification.
- Function packaging and deployment config.

When there's more than one way, name the dominant one and report the others. If the knowledge files say nothing, propose the dominant one as a rule.

## 5. Check **lean**

Unused handlers, routes and exports, duplicated queries or helpers, wrappers that add nothing, over-fetching (selecting all columns, unbounded queries), N+1 queries, redundant dependencies, and Lambda functions whose bundle carries code they never call.

## 6. Findings

- A missing authorization or validation check, or a broken ADR, is `high` (`critical` if exploitable: also flag it for `/audit-security`).
- A second way of solving a common problem, an N+1 query or unbounded query in a key flow, or architecture drift is `medium`.
- Dead code and tidy-ups are `low`.

Run the skeptic pass, then write the report.
