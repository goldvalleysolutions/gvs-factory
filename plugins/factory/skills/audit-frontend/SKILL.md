---
name: audit-frontend
description: On-demand audit of frontend code against the project's frontend patterns, for consistency and lean code.
disable-model-invocation: true
---

# Frontend audit

Judge the frontend code against the project's own frontend rules in `.factory/knowledge/ui-style.md` (code rules) and `stack.md`, then against two leading ideas: **one way** (similar problems solved the same way) and **lean** (no code that doesn't earn its place). Write the report in the format in [`../../references/audit-report.md`](../../references/audit-report.md), with the `FE-` prefix.

## 1. Run the tools

Run the project's lint and typecheck commands from config. Then, if they aren't already in the project, run them without installing anything into it (through `npx`):

- `knip` for unused files, exports and dependencies.
- `jscpd` for duplicated blocks (threshold 30 tokens).
- `madge --circular` for circular imports.
- The bundle analyser for the project's bundler, for the largest modules.

Tool output is evidence. It's never a finding by itself until you've confirmed it in the code.

## 2. Check the rules

For every `must` and `should` rule in the knowledge files, search the code for both conforming and breaking examples. Record each break with its rule ID.

**Done when** every rule has been checked and has a count of breaks, even if that count is zero.

## 3. Check **one way**

Find each recurring problem and list every way the code solves it:

- Data fetching and caching, loading and error states.
- State management (for example Zustand stores vs local state vs context).
- Forms and validation.
- Permission checks in the UI (route guards, section wrappers, hooks).
- Styling approach, API client usage, date and money formatting, error reporting.

When a problem has more than one solution, name the dominant one (most uses, or the one in the knowledge files) and report the others as findings. If the knowledge files say nothing, propose the dominant one as a rule.

## 4. Check **lean**

Unused or duplicated code, components that wrap another without adding behaviour, props passed through three or more levels untouched, effects that recompute derived state, dead feature flags, commented-out code, and dependencies that duplicate each other (two date libraries, two HTTP clients).

## 5. Findings

- A `must` rule break, or a permission check missing in the UI, is `high`.
- A second way of solving a common problem, or duplicated logic in key flows, is `medium`.
- Dead code, extra wrappers and tidy-ups are `low`, unless they ship meaningful bundle weight.

Run the skeptic pass, then write the report.
