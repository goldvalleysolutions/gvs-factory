---
name: audit-test-coverage
description: On-demand audit of automated test coverage per feature, split into key use cases and edge cases.
disable-model-invocation: true
---

# Test coverage audit

Produce a feature-by-feature map of the application with two coverage bars per feature: **key** use cases and **edge** cases. Coverage here means *use cases proven by a passing automated test*, not lines executed. Write the report in the format in [`../../references/audit-report.md`](../../references/audit-report.md), with the `COV-` prefix.

## 1. Inventory the features

Build the feature list from the code, not from memory:

- Frontend routes and pages, backend routes and handlers, scheduled jobs, webhooks, and outbound integrations.
- Group them into features using `.factory/knowledge/glossary.md` and the C4 component diagram. One feature is one thing a user or admin would name ("Event registration", "Budget tracking").

**Done when** every route, handler, job and webhook belongs to exactly one feature. List any orphans under a feature called "Unassigned".

## 2. List use cases per feature and classify them

For each feature, write the use cases as short verb phrases ("attendee registers for a paid event"):

- **Key**: a core flow named in the knowledge files, money movement, auth and permissions, data a customer would lose, or anything you confirm as key.
- **Edge**: boundary values, invalid input, empty states, concurrency, permission denials, external-service failures, and rarely used options.

On the first run for a project, show the key list per feature and ask for confirmation in one batch. Save the confirmed classification to `.factory/knowledge/key-flows.md`; later runs reuse it and ask only about new features.

**Done when** every feature has at least one key use case and its edge cases are listed.

## 3. Map tests to use cases

- Run the project's test commands from `.factory/config.yaml`, with coverage output on if configured. Record pass/fail per test.
- Read each test file. Map every test to the use cases it actually exercises, judged by its assertions, not its name. A test with no meaningful assertion covers nothing.
- A use case is **covered** when at least one passing test exercises it end to end at the right level: unit for pure logic, integration or API for handlers, E2E for multi-step UI flows.

**Done when** every test is mapped to use cases or marked "unmapped", and every use case is marked covered, partly covered (counts as 0.5), or uncovered.

## 4. Score

Per feature: `key % = covered key cases / key cases`, and the same for edge. Totals use the same formula across all features. Also note line coverage from the runner when it exists, as context only.

## 5. Findings

- An uncovered key case in a money, auth or data-loss flow is `critical`; any other uncovered key case is `high`.
- An uncovered edge case is `medium`, or `low` for rarely used options.
- A failing test is `high`, or `critical` if it's in a key flow.
- Each finding's `fix` lists the tests to write, as acceptance criteria.

Run the skeptic pass from the reference before writing.

## 6. Report

Besides `report.md` and `findings.json`, write `report.html`: a single self-contained page with no external requests.

- A header with the two totals as bars (key, edge) and the counts behind them.
- One row per feature, sorted by key coverage ascending: name, a key bar, an edge bar, and the counts.
- A click on a feature expands its use cases with their covering tests or the finding ID.
- Bar colour by threshold: under 50% red, 50–79% amber, 80% and up green, each with its number printed so colour isn't the only cue.
