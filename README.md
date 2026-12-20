# gvs-factory-v2

A portable software factory. Give it a request (a Trello card, an Obsidian board item, an audit finding or plain text) and it takes it to a reviewed pull request: it checks the request is ready, writes a spec with an estimate for one approval, builds with every check green, tests independently, reviews, and explains what it did.

It runs in **Claude Code**, **Grok Build**, **GrokBot** and **Cursor**. Nothing in it is specific to one host or one project: each project's standards live in that project's `.factory/` folder. It's self-contained: every skill, agent and script it uses ships in the plugin.

**Needs on the machine:** git and Node 20+. Optional: `gh` (opens PRs; otherwise the branch is left for you), gitleaks and Semgrep (secret and code scans; skipped with a note if absent), and the host's Trello or Figma connectors for those intake sources.

## Install

```text
/plugin marketplace add goldvalleysolutions/gvs-factory-v2
/plugin install factory@gvs-factory-v2
```

Then, in your project:

```text
/factory-initialize
```

It reads the code, writes the project's standards with rule IDs, shows a short summary, and asks only what the code can't answer.

## Use

| Command | What it does |
| --- | --- |
| `/factory-card <request>` | One request, intake to PR |
| `/factory-run` | Every ready card on the board |
| `/factory-status [id]` | Where things stand |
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
  I[Intake] --> R[Readiness] --> S[Spec + architecture]
  S -->|approve spec and budget| B[Build]
  B --> T[Test, fresh context] --> V[Review]
  V -->|critical or high| B
  V --> P[Ship: PR + explainer]
```

You're needed at three points only: answering readiness questions (as a form with choices), approving the spec and its estimate, and merging the PR. Budgets warn at 100% of the estimate and stop at 150%.

## Repository layout

| Path | What |
| --- | --- |
| `.claude-plugin/marketplace.json` | Marketplace manifest |
| `plugins/factory/` | The plugin: skills, agents, hooks, engine script, templates |
| `plugins/factory/references/` | Pipeline, stage guides, host contract, audit report format |

## Develop

```bash
npm test                         # engine and plugin consistency tests
claude plugin validate .         # manifest checks
```

See `AGENTS.md` for conventions when changing the factory itself. Evaluations live in the private `gvs-factory-evals` repo.
