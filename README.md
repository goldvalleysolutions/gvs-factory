# gvs-factory-v2

A portable software factory. Give it a request (a ticket from Trello, GitHub Issues, Jira or Linear, an Obsidian board item, an audit finding or plain text) and it takes it to a reviewed pull request: it checks the request is ready, writes a spec with an estimate for one approval, builds with every check green, tests independently, reviews, and explains what it did.

It runs in **Claude Code**, **Grok Build**, **GrokBot** and **Cursor**. Nothing in it is specific to one host or one project: each project's standards live in that project's `.factory/` folder. It's self-contained: every skill, agent and script it uses ships in the plugin.

**Needs on the machine:** git and Node 20+. Optional: `gh` (opens PRs; otherwise the branch is left for you), gitleaks and Semgrep (secret and code scans; skipped with a note if absent), and the host's Trello, Atlassian (Jira), Linear or Figma connectors for those sources.

## Install

Paste this into your coding agent, opened in your project:

```text
Install the GVS software factory in this project by following INSTALL.md in
https://github.com/goldvalleysolutions/gvs-factory-v2
```

The agent installs the plugin, then `/factory-initialize` asks how work will reach the factory (manual requests, or tickets from Trello, GitHub Issues, Jira, Linear or an Obsidian board) and how merging should work, reads the code, writes the project's standards with rule IDs, and checks the gate passes. [`INSTALL.md`](INSTALL.md) has the details.

Or by hand in Claude Code:

```text
/plugin marketplace add goldvalleysolutions/gvs-factory-v2
/plugin install factory@gvs-factory-v2
/factory-initialize
```

## Use

| Command | What it does |
| --- | --- |
| `/factory-card <request>` | One request, intake to PR |
| `/factory-run` | Every ready ticket in your intake source |
| `/factory-status [id]` | Where things stand |
| `/factory-board` | Live board in your browser |
| `/factory-reject <id> <reason>` | Drop an item, with the reason sent to its source |
| `/factory-approve <id>` | Approve a spec and its estimate |
| `/factory-resume <id>` | Continue after answers or a raised budget |
| `/factory-test <id> [--env name]` | Independent test, or post-deploy checks |
| `/factory-ship <id> --env name` | Deploy, watch, then test |
| `/factory-rules [area]` | View the standards |
| `/factory-update` | Change standards, config or the factory (locally or as a PR) |
| `/factory-feedback` | Record what went well or badly |
| `/factory-reinitialize` | Re-learn the codebase, keeping your decisions |
| `/audit-test-coverage` `/audit-ux` `/audit-frontend` `/audit-backend` `/audit-security` | On-demand audits; findings become specs for `/factory-card` |

## How it works

```mermaid
flowchart LR
  I[Intake: accept, ask, reject] --> R[Readiness] --> S[Spec + estimate]
  S -->|you approve spec and budget| B[Build]
  B --> G[Gate: scripted checks] --> T[Test, fresh context] --> V[Review]
  G -->|fail| B
  T -->|fail| B
  V -->|critical or high| B
  V --> G2[Gate again on synced base] --> D[Decide: merge policy + approver]
  D -->|policy allows| M[Merge]
  D -->|otherwise| Q[One question for you]
```

The engine moves an item only on evidence: an intake verdict, a gate that passed for the current revision, test rows that all pass, a review with no critical or high findings. The gate reads its commands from the base branch, so a branch can't change the checks that judge it, and it fails any branch that edits protected factory files.

You're needed at a few points only: answering readiness questions (as a form with choices), approving the spec and its estimate, and the merge. `.factory/merge-policy.yaml` decides the merge: `advise` (the default) checks everything, then asks you, and merges when you say so; `auto` clears tier 0 and 1 items that pass every rule and the approver for merging, and asks you one specific question about the rest. The factory never pushes or merges itself: whatever runs it does, with the tools it has. Budgets warn at 100% of the estimate and stop at 150%.

The factory keeps its own state (work items, logs, evidence, telemetry, the board) apart from your code: in `.factory/state/`, which git ignores, or wherever the harness points `FACTORY_STATE_DIR`. Nothing about a work item is committed to your project.

`/factory-board` serves a live board from that state, which the engine rewrites on every change, whichever host is running.

### Running it from a harness

The factory decides the work; whatever runs it (an agent session, a script, CI) provides the tools, sessions, storage and delivery. [`plugins/factory/HARNESS.md`](plugins/factory/HARNESS.md) is the contract: who does what, the `handoff <id> --json` record that says what an item needs next, how answers, cost, delivery and merges come back, and where the factory's state lives.

### Keeping runs small

Runs are built to fit inside a plan's limits: files carry the work between stages, scripts run the checks and agents read a short result, each stage gets a model size from `config.yaml`, small items skip the test planner and the skeptic, and `/factory-run` gives every item a fresh context. See **Context discipline** in `plugins/factory/references/pipeline.md`.

## Repository layout

| Path | What |
| --- | --- |
| `.claude-plugin/marketplace.json` | Marketplace manifest |
| `plugins/factory/` | The plugin: skills, agents, hooks, engine script, templates |
| `plugins/factory/HARNESS.md` | The harness contract: what the factory does, what whatever runs it does, and how they talk |
| `plugins/factory/references/` | Pipeline, stage guides, intake sources, audit report format |

## Develop

```bash
npm test                         # engine and plugin consistency tests
claude plugin validate .         # manifest checks
```

See `AGENTS.md` for conventions when changing the factory itself. Evaluations live in the private `gvs-factory-evals` repo.
