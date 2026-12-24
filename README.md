# gvs-factory

A software factory for coding agents. Give it a request (plain text, or a ticket from Trello, GitHub Issues, Jira, Linear or an Obsidian board) and it takes the request to a reviewed pull request:

- it checks the request is clear enough to build;
- it writes a spec with an estimate for you to approve;
- it builds until every check passes, then tests and reviews in fresh contexts;
- it hands you the PR with a plain explanation.

You approve the spec once and answer the merge question. Everything in between runs on its own.

**Version 1.0.0.** Works on Claude Code, Grok Build (Agents Window and Terminal UI), Cursor, and GrokBot. Install via your host's plugin system or as a clone; see [`INSTALL.md`](INSTALL.md).

## What you need

### Required

- **Node.js 20 or later.** The factory engine requires Node 20+. Without it, the factory cannot run.
  - Install from [nodejs.org](https://nodejs.org/) or via [nvm](https://github.com/nvm-sh/nvm).

### For complete verification (strongly recommended)

- **gitleaks and Semgrep.** Security scanners for secret and code scanning.
  - Without them, verification is **INCOMPLETE** (not PASS, not acceptable for merge).
  - gitleaks: download from [github.com/gitleaks/gitleaks/releases](https://github.com/gitleaks/gitleaks/releases) to `~/.local/bin`.
  - Semgrep: `pip install semgrep` (requires Python 3.10+). Install into `~/.local/bin` or a venv.

### Optional

- **git.** The default version control. Use `FACTORY_REVISION_CMD` for non-git repos.
  - Install from [git-scm.com](https://git-scm.com/downloads).
- **gh CLI.** Opens GitHub PRs and reads GitHub Issues.
  - Install from [cli.github.com](https://cli.github.com/), then run `gh auth login`.
- **Docker and Trivy.** Required only when the repo has a Dockerfile or compose file.
  - Docker: [docs.docker.com/get-docker](https://docs.docker.com/get-docker/).
  - Trivy: [aquasecurity.github.io/trivy](https://aquasecurity.github.io/trivy/latest/getting-started/installation/).
- **Your agent's connectors** for Trello, Atlassian (Jira), Linear or Figma, if your work comes from there.

### Checking dependencies

Run `factory doctor` to check all dependencies and see what's missing or misconfigured. Node 20+ is required.

```bash
sh <plugin-root>/scripts/factory-wrapper.sh doctor
```

It reports each dependency as present, missing, or too old, and shows how to install each without Homebrew (which has permission issues on multi-account Macs). When Docker is installed but only reachable through `sudo -n docker`, doctor reports it as available via sudo. The doctor runs automatically at the start of each factory run.

### Reduced mode

When a dependency is missing, the factory keeps going where it can:
- **Guard hook:** lets commands through with a warning that the guard is not protecting the session.
- **Telemetry hook:** prints what was skipped (once per session) and continues.
- **Engine:** without Node 20+ it cannot run at all; stops with a clear message and install guidance.
- **Scanners:** if gitleaks or Semgrep is missing, verification is **INCOMPLETE** (not PASS, not FAIL). Work can continue, but a merge decision must not treat INCOMPLETE as passing.
- **Version control:** without git, version-control checks are marked "not checked" instead of failing. Use `FACTORY_REVISION_CMD` to provide revision ids.

## 1. Install the plugin (once per machine)

### Claude Code

In a terminal:

```bash
claude plugin marketplace add goldvalleysolutions/gvs-factory
claude plugin install factory@gvs-factory
claude plugin list        # shows factory@gvs-factory, enabled
```

Inside Claude Code, the same steps are `/plugin marketplace add goldvalleysolutions/gvs-factory` and `/plugin install factory@gvs-factory`. Restart Claude Code afterwards.

### Grok Build (command-line plugin install)

Point directly at the `plugins/factory` subdirectory, not the repository root:

```bash
grok plugin install <repo-path>/plugins/factory --trust
# or, for a remote repository:
grok plugin install github.com/goldvalleysolutions/gvs-factory#plugins/factory --trust
```

Installing from the repository root fails because there is no `plugin.json` at that level. The plugin's 21 skills, 5 agents and guard hook load automatically.

### Grok Build (Agents Window)

Import the plugin from Customize → Plugins → From GitHub Repository, using `github.com/goldvalleysolutions/gvs-factory`. The plugin's skills, hooks and agents load automatically.

### Grok Build (Terminal UI), GrokBot, or other hosts

Clone the repo and symlink the skills:

```bash
git clone git@github.com:goldvalleysolutions/gvs-factory.git ~/.gvs-factory
mkdir -p ~/.grok/skills
ln -sf ~/.gvs-factory/plugins/factory/skills/* ~/.grok/skills/
```

For hooks (blocks destructive git commands), create `~/.grok/hooks/factory.json`:
```json
{
  "hooks": {
    "PreToolUse": [{
      "matcher": "Bash|Shell",
      "hooks": [{ "type": "command", "command": "node ~/.gvs-factory/plugins/factory/hooks/guard.mjs" }]
    }]
  }
}
```

**Note:** The clone install loads the 21 skills and the guard hook, but not the 5 factory agents (approver, reviewer, steward, test-planner, tester). A clone install still works: the harness dispatches agents into fresh sessions, or when it cannot start an agent, it reads the agent file's body and starts a new session with it (see `plugins/factory/HARNESS.md`).

The clone auto-refreshes from `origin/main` at the start of each factory run. See [`INSTALL.md`](INSTALL.md) for full details.

### Cursor

The plugin ships a `.cursor-plugin/plugin.json`. Install it through Cursor's plugin support.

## 2. Set up a project (once per project)

Open Claude Code in the project and run:

```text
/factory-initialize
```

It asks a few questions as one form:
- how work reaches the factory: requests you type, or tickets from a board;
- how merging works: `advise` (the default), `auto` for small changes, or `off`;
- whether tiny changes need your approval.

Then it reads the code and writes the project's standards as rules with IDs. It finds the commands that check the code (install, lint, types, tests, build, audit) and confirms they pass.

**Then commit `.factory/` and push it to your main branch before the first request.** The factory reads its check commands from that branch (`pipeline.base_branch` in `config.yaml`), so a work branch can't change the checks that judge it.

| In `.factory/` | What it is | In git? |
| --- | --- | --- |
| `config.yaml` | Commands, intake source, budgets, model sizes | yes |
| `merge-policy.yaml` | When the factory may merge without asking | yes |
| `knowledge/` | The project's standards, each rule with an ID | yes |
| `audits/`, `overrides/` | Audit reports and project overrides, once you make any | yes |
| `state/` | The factory's own records: work items, logs, evidence, the board | no (ignored) |

## 3. Run it

### One request

```text
/factory-card Let organizers remove any claim from their event
```

The argument can also be a ticket URL or id. What happens:

1. **Questions, if needed.** If something important is unclear, it asks once, as a short form with choices. Reply in chat.
2. **Spec and estimate.** It shows the acceptance criteria and a cost estimate. Approve with `/factory-approve <id>`, or ask for changes.
3. **Build, test, review.** This runs on its own. Only a failing test, a critical or high finding, or a failed check sends work back, and a second round covers only what failed.
4. **Pull request.** It opens a PR into your main branch with an explanation: what changed, why, how to check it yourself, and anything left open.
5. **Merge.** In `advise` mode it asks "Merge PR #n?". Reply, and it merges and finishes. In `auto` mode, small changes that pass every rule merge without asking. With `pipeline.unattended: true` it can also auto-approve the spec and auto-merge into `test` when rules PASS — never into `main` or production.

Whenever it stops, it writes a relayable message (who it is for, what it needs, how to answer) into the handoff for the host to deliver — it never ends silently. To pick an item up again after you've answered, run `/factory-resume <id>`. To see where things stand, run `/factory-status [id]`.

### Tickets

Set intake to tickets in `/factory-initialize`, mark a small ticket ready on your board, then run:

```text
/factory-run
```

It works through every ready ticket, each in a fresh context. Questions, approvals and the PR link go back on the ticket itself. When someone answers there, `/factory-resume <id>` continues.

### Watch it

`/factory-board` opens a live board at `http://127.0.0.1:4870/`. Every item shows as a card moving through the stages; click one to see its files.

### All commands

| Command | What it does |
| --- | --- |
| `/factory-help` | A short overview, from install to everyday work, and which step you're at |
| `/factory` | What the factory can do here, and which command to use |
| `/factory-initialize` | Set up the project (once) |
| `/factory-card <request>` | One request, from intake to PR |
| `/factory-run` | Every ready ticket from your board |
| `/factory-approve <id>` | Approve a spec and its estimate |
| `/factory-resume <id>` | Continue after answers, an approval or a raised budget |
| `/factory-status [id]` | Where items stand and what each waits on |
| `/factory-board` | Live board in your browser |
| `/factory-reject <id> <reason>` | Drop an item; the reason goes back to its source |
| `/factory-test <id> [--env name]` | Test an item again, or run post-deploy checks |
| `/factory-ship <id> --env name` | Deploy, watch it come up, then test |
| `/factory-rules [area or rule id]` | Show the project's standards |
| `/factory-update` | Change standards, config or the factory, when you ask |
| `/factory-feedback [id] <text>` | Record what went well or badly, for the next update |
| `/factory-reinitialize` | Re-learn the codebase, keeping your decisions |
| `/audit-test-coverage`, `/audit-ux`, `/audit-frontend`, `/audit-backend`, `/audit-security` | On-demand audits; findings can become requests |

## Merging, budgets and safety

- **Merging** follows `.factory/merge-policy.yaml`. `advise` checks everything, then asks you. `auto` merges tier 0 and 1 changes that pass every rule and an independent approver, and asks about the rest. `pipeline.unattended: true` auto-merges into a non-protected base (typically `test`) when rules PASS, and still asks — with a delivered message — when something escalates. By default these always come to you:
  - security, payments, data and infrastructure changes;
  - messages to real people, writing production data, making anything public, product decisions such as prices or public copy, and safety-critical logic;
  - edits to dependencies, CI or migrations;
  - changes over 400 lines outside tests;
  - anything a test couldn't check.
- **Budgets:** each spec carries an estimate. The factory warns at 100% of it and stops at 150%.
- **Quality floor:** the gate fails a branch that gets to green by lowering the bar: new suppression comments, skipped tests, empty catch blocks, deleted tests or removed assertions. Genuine exceptions go in `.factory/knowledge/exceptions.md`, with an owner and an expiry date.
- **Work in progress:** `/factory-run` starts nothing new while two items are waiting on you (`pipeline.wip_limit`).
- **Safety:** in Claude Code, a hook blocks force pushes, pushes to the main branch, `reset --hard`, other destructive git commands, and merges the factory hasn't cleared.
- **Scope:** one request is one work item and one PR. Anything left open is listed as notes; the factory never starts follow-up work on its own.

## Updating

```bash
claude plugin marketplace update gvs-factory
claude plugin update factory@gvs-factory
```

Restart Claude Code afterwards. Your project's `.factory/` is kept as it is. To pick up new defaults or rules, run `/factory-update`.

**Coming from v1** (the `gvs` plugin with `gvs-brief`, `gvs-build` and the rest)? Uninstall it with `claude plugin uninstall gvs@gvs-factory-v1`, install as above, and run `/factory-initialize` in each project. Gold Valley repos: see [`docs/adopt.md`](docs/adopt.md).

## Uninstalling

Run `claude plugin uninstall factory@gvs-factory`. Delete `.factory/` from a project if you no longer want its standards and records.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| The first request's checks fail on code you didn't touch | The checks must pass on your main branch first. Fix the command with `/factory-update`, or fix the project |
| "reads its commands from the base branch" | Commit and push `.factory/` to the main branch, then try again |
| The board's port is taken | `/factory-board --port 4871` |
| An item looks stuck | `/factory-status <id>` says what it waits on. Answer that, then `/factory-resume <id>` |
| A command was blocked | The safety hook names the rule. The factory merges only what its merge policy cleared |

## How it works

```mermaid
flowchart LR
  I[Intake: accept, ask, reject] --> R[Readiness] --> S[Spec + estimate]
  S -->|you approve| B[Build]
  B --> G[Gate: scripted checks] --> T[Test, fresh context] --> V[Review, fresh context]
  G -->|fail| B
  T -->|failed row| B
  V -->|critical or high| B
  V --> P[PR on an up-to-date base] --> D[Decide: merge policy + approver]
  D -->|policy allows| M[Merge]
  D -->|otherwise| Q[One question for you]
```

The engine (`plugins/factory/scripts/factory.mjs`) moves an item only on evidence: an intake verdict, a gate that passed on the current code, test rows that pass, and a review with no critical or high findings.

Runs are kept small:
- files carry the work between stages;
- scripts run the checks, and agents read a short result;
- each stage gets a model size from `config.yaml`;
- each ticket gets a fresh context.

See **Context discipline** in `plugins/factory/references/pipeline.md`.

### Running it from a script, CI or another agent

The factory decides the work. Whatever runs it (the harness) provides the tools and sessions, keeps the factory's state, opens the PR and merges. [`plugins/factory/HARNESS.md`](plugins/factory/HARNESS.md) is the contract. It covers:
- `handoff <id> --json`, the record that says what an item needs next;
- how answers, cost, delivery and merges come back;
- `FACTORY_STATE_DIR`, which keeps state outside the project;
- `FACTORY_REVISION_CMD`, for code that isn't in git.

## Repository layout

| Path | What |
| --- | --- |
| `.claude-plugin/marketplace.json` | Marketplace manifest |
| `plugins/factory/` | The plugin: skills, agents, hooks, engine, templates |
| `plugins/factory/HARNESS.md` | The harness contract |
| `plugins/factory/references/` | Pipeline, stage guides, definition of done, intake sources, audit report format |
| `INSTALL.md` | Install steps for agents, including hosts without plugins |
| `standards/` | Gold Valley's shared standards (bot architecture, brand and style, CI minutes, README template, definition-of-done additions), imported by Gold Valley projects |
| `scripts/verify-local.sh` | Gold Valley's local verification script, for repos that follow the CI-minutes standard |
| `docs/adopt.md` | How a Gold Valley repo adopts the factory and its shared standards |

## Develop

```bash
npm test                         # engine and consistency tests
claude plugin validate .         # manifest checks
```

See `AGENTS.md` for conventions when changing the factory. Evaluations, with hidden tests, are kept in a separate repository so the factory never sees them.

## License

Apache 2.0. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).
