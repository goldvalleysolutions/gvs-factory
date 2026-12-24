# Harness contract

Read this if you **run** the factory: an agent session (Claude Code, Cursor, Grok Build, GrokBot), a script or service that starts sessions, CI, or a person driving it by hand. It says what the factory does, what you do, and how the two of you talk.

The factory is independent of the tools around it. You, the harness, provide the tools: a model and agent sessions, the code workspace and its version control, the ticket systems, chat, and storage. The factory decides the work and tells you, as data, what it needs next.

When the factory runs inside an agent session, that session is the harness: it does the harness's part with its own tools and connectors.

## Who does what

| The factory | The harness |
| --- | --- |
| Decides the flow: stages, what may send work back, the scope of a rework round, round limits, when to ask the human | Starts the factory, and wakes it when something changes (an answer arrives, a PR is merged or closed) |
| Writes the request, spec, test plan, results, review and explainer, and keeps the evidence | Provides model sessions, including a **fresh** session whenever the factory dispatches an agent (builder, tester, reviewer, approver) |
| Keeps its own state and log for every work item; recovers and continues from them | Keeps the factory's state somewhere durable, and gives it back on the next run |
| Runs the checks (the gate) and records which revision they passed on | Provides the workspace, its version control, and a revision id for the current code |
| Produces the delivery: title, description, evidence, and the revision that passed | Delivers it with whatever the harness has (a GitHub, Bitbucket or GitLab PR, a patch), and reports back its reference and later its state |
| Asks the human precise questions with choices, and waits | Carries questions to the human and answers back, on the request's own channel |
| Writes a relayable **message** into state whenever it needs a person (never stops silently) | Delivers that message (Grok Bot app, ticket comment, chat) and brings the answer back |
| Never merges on its own, unless the project's merge policy is `auto` and every rule passes, or `pipeline.unattended` is on with a non-protected base and rules PASS | Merges when the human says so, or under the policy / unattended clearance |
| Records the cost, wall-clock time and token usage you report | Measures cost, time and tokens of every run and reports them (`spend … --tokens N`); tokens stay "unavailable" until reported |
| States its safety rules (never force-push, never push to the base branch, never merge around the policy) | Enforces them on every command, holds credentials, enforces run timeouts, and stops processes it started |

## Starting the factory

| Entry | Use it to |
| --- | --- |
| `/factory-card <text>` | take one request from a person, interactively |
| `/factory-card <ticket id or URL>`, `/factory-run` | take ticket-driven work from the configured source |
| `/factory-resume <id>`, `/factory-approve <id>` | continue an item after the human answered or approved |
| `node <plugin-root>/scripts/factory.mjs <command>` | the engine: every state change, and every query below |

The plugin root is two folders above any skill's base directory. Give each work item its own session where you can, and never carry one item's conversation into another.

## Every turn ends with a handoff: read it, not the prose

When a factory turn ends, ask the engine what the item needs:

```bash
node <plugin-root>/scripts/factory.mjs handoff <id> --json
```

```json
{ "id": "chat-edit-claim", "stage": "spec", "status": "waiting", "round": 0,
  "needs": "answers",
  "questions": [{ "id": "Q1", "question": "Which list?", "choices": ["A", "B"] }],
  "pr": null, "delivery": null, "merge": null,
  "message": {
    "to": "Mike", "kind": "answers",
    "workItem": { "id": "chat-edit-claim", "title": "Edit claim", "stage": "spec", "status": "waiting" },
    "summary": "Which list?",
    "body": "Work item `chat-edit-claim` needs your answer to Q1.",
    "howToAnswer": "Reply on this channel…",
    "choices": ["A", "B"], "createdAt": "…"
  },
  "waitingOn": "answers to Q1", "next": "/factory-resume chat-edit-claim",
  "timing": { "totalElapsed": "12m", "tokensStatus": "unavailable" } }
```

| `needs` | What you do |
| --- | --- |
| `answers` | Deliver `message` (or each question with its choices) to the human. Record each reply with `answer <id> <qid> <text>`, then send `next`. |
| `approval` | Deliver `message`. Show the spec's summary, acceptance criteria and estimate. On a yes, send `next` (`/factory-approve <id>`). |
| `delivery` | Deliver the change described in `delivery` with what you have: push `branch` and open a PR into `base` titled `title`, with the `description` file as its body and the `evidence` files attached (or your code host's equivalent). Record it with `delivered <id> <reference> --base <pr-base>` (the branch the PR actually targets), then send `next`. |
| `review` | Deliver `message` — the delivery waits on the human. Watch it: when they merge it, report `merged <id>`; when they tell the factory to merge, record it with `answer` and send `/factory-resume <id>`; when they close it, `reject <id> <reason>`. |
| `merge` | The factory has cleared the merge: `merge` gives the reference, method and revision. Merge exactly that, then report `merged <id>`. If the merge fails (a conflict, a check), send `/factory-resume <id>` with the reason. |
| `budget` | Deliver `message`. Continue only with a raised estimate, recorded through `/factory-resume <id>`. |
| `nothing` with `next` set | The factory can go on by itself: send `next`. |
| `nothing` with `next` null | The item is done, rejected or failed. Tell the requester; `status <id>` has the detail. |

**Don't guess from the agent's final message.** A chat summary can sound finished when the item isn't, or ask about things the factory doesn't need. The handoff is the only signal to act on.

## Human messages

Whenever the factory needs a person, the engine writes a structured message into the work item (`status.json` → `message`, and `message.md`) and includes it on `handoff`. The engine never sends chat, email or Grok Bot traffic itself — the host relays.

| Field | Meaning |
| --- | --- |
| `to` | Who it is for (`messaging.owner` in config, default Mike) |
| `kind` | `approval` · `answers` · `budget` · `merge` · `decision` |
| `workItem` | id, title, stage, status |
| `summary` | One-line subject for a notification |
| `body` | What is needed and why |
| `howToAnswer` | How to reply (channel reply, `/factory-approve`, choices) |
| `choices` | Optional concrete options |

**Hosts (including Grok Bot):** when `handoff.message` is present and `needs` is `approval`, `answers`, `budget` or `review`, deliver that message to `message.to` on the request's channel (or the Grok Bot app), then wait. Do not end the run silently. After the person answers, record it and send `next`.

## Bringing answers and results back

- **Answers:** record each with `answer <id> <qid> <text>`, the human's words as given.
  - Add `--grant-round` only when the human chose another build round. That grants exactly one round.
  - The factory builds the option the human chose and nothing more.
- **Approval:** `/factory-approve <id>`, or `approve <id>` followed by `/factory-resume <id>`.
- **Cost, time and tokens:** after each run, report what you measured with `spend <id> <usd> --minutes <n> [--tokens <n>]`. Budget stops are only as good as these figures. Without spend reports, the agent records its own estimates, which ran about 25% low in our evaluations. Token counts appear in status and handoff only when you pass `--tokens`; otherwise they stay `unavailable` — never invent them. Wall-clock per stage is derived from the item's event timestamps.
- **Delivery:** `needs: delivery` comes with the delivery itself (title, revision, branch, base, the description file, evidence files). Deliver it with what you have, then record its reference and the PR's real base with `delivered <id> <reference> --base <pr-base>`. Unattended merge refuses, and writes a human message, when that base is missing, protected, the repository default branch, the default branch cannot be confirmed, or the recorded base differs from `pipeline.base_branch`.
- **Merging:** `needs: merge` means the factory has cleared the merge (`merge` in the handoff names the reference and method). Merge it, then report `merged <id>`. When the human merges on their own, report that the same way. If the factory won't merge it (policy off, or left with the human), the item ends with `done <id>`.
- **A delegate answering for the human** (a PO bot, a teammate): the answers count only if the human named that delegate. Mark them as the delegate's, so the record shows who decided.

## Fresh sessions and models

The factory dispatches agents with file paths only, never pasted content:
- the test planner (tier 2 and up);
- the tester and the reviewer, every round;
- the approver (`auto` merge mode only);
- in the strict profile, every stage after spec.

Each needs a **fresh** context that never saw the build. Where you can't start an agent, start a new session with the agent file's body and the paths it was given. Each agent replies with one line, and its detail goes to a file.

`config.yaml` `models` gives each stage a size. Map sizes to your models:

| Size | Claude Code | Cursor | Grok Build, GrokBot |
| --- | --- | --- | --- |
| small | Haiku | the fast model | the fast model |
| medium | Sonnet | the default model | the default model |
| large | Opus | the strongest model | the strongest model |

Where you can't choose a model per agent, run everything on your default and say so in the run report.

## Channels: what comes in goes back out the same way

- The request's channel carries everything said about it: intake verdict, questions, approval request, "ready for review" with the delivery link, rejection. A Trello card gets comments and moves through its lists. A GitHub issue gets comments, labels and a linked PR. Chat gets replies.
- The **code** goes to the code host you have, because a ticket or a chat can't hold a change. The notice still goes back on the request's channel.
- `config.yaml` `intake` names the sources; `references/intake-sources.md` lists the read, claim and post-back operations for each. Claim an item before starting, so two runs don't build the same thing.
- Questions go out in one batch. Each has 2–4 concrete choices plus a free answer, and each choice says what happens if it's picked. Use a form if you have one (AskUserQuestion in Claude Code).

## State and recovery

- The factory keeps its own state, separate from the product's code: one folder per work item (state record, event log, spec, test plan and results, review, gate logs, evidence, explainer), plus telemetry and the board. It never goes into version control or travels with the code.
- **Where it lives is yours to choose.** Set `FACTORY_STATE_DIR` to a folder you keep. Without it, the state is in `.factory/state/` in the workspace, which the profile's `.gitignore` leaves out. `factory.mjs path` prints where it is; `path <id>` gives one item's folder, which is the path to hand to agents.
- The factory writes every change through the engine. Never edit `status.json` yourself.
- **To recover or continue** after a crash, a timeout or a fresh machine: restore the state folder, then run `status <id>` and `handoff <id>`. They say where the item stands and what to send next.
- **Your job is to keep the state durable.** On a laptop the default folder is enough. On a short-lived container, set `FACTORY_STATE_DIR` to durable storage, or copy the folder out at the end of each run and back in at the start.
- **Upgrading from a version that kept state in `.factory/work/`:** run `migrate-state`. It copies the items over and tells you what to remove from version control; it changes nothing there itself.

## Code, revisions and checks

- `gate <id>` runs every configured check on the current code and records the revision it passed on. Moving past build, delivering and merging all require the code to be unchanged since then.
- **Revision ids:** with git, the commit. Without git, set `FACTORY_REVISION_CMD` to a command that prints an id for the code as it is (a content hash, your system's change id). The engine reads revisions and never writes to version control: committing, branching, merging the base in, pushing and merging are yours.
- `gate <id> --sync` checks the work already contains the base branch; bringing it up to date is yours (merge or rebase).
- The gate reads its commands from the base branch, so a work branch can't change the checks that judge it. It fails any branch that edits protected factory files. Without git it reads the working tree's config and can't check protected paths or a clean tree; the gate file says so.
- `scope <id>` gives the scope of a rework round: failed rows, findings to close, files changed. Round 1 covers everything.

## Safety the harness enforces

- **Destructive commands:** block force pushes, pushes to the base branch, `reset --hard`, `clean -f`, `branch -D`, wholesale discards, dangerous `rm`, and merges the engine hasn't cleared (the guard lets through `gh pr merge <ref>` for a cleared item only). Check each command in a shell line separately, and treat heredoc bodies as text. In Claude Code the plugin's `PreToolUse` hook does this (`hooks/guard.mjs`); elsewhere, call `factory.mjs guard <command>` before running a command (exit 2 means refuse), or enforce the same list your own way.
- **Credentials:** they stay with you (connectors, `gh`, tokens). The factory never stores them.
- **Run limits:** stop a run that exceeds your time limit and report it. The factory limits rounds and budget; you limit wall-clock time.
- **Processes:** dev and test servers start on a free port with server reuse turned off. Whoever started one stops it, by PID, never by name.

## Unattended runs

Set `pipeline.unattended: true` in `.factory/config.yaml` when a run should continue without a person for the safe cases. Default remains `false` (attended): every spec approval and every advise-mode merge still asks.

With unattended on:
- The factory **auto-approves** the spec (recorded as `approvedBy: unattended`) and continues into build.
- At ship, when merge-policy rules **PASS**, the recorded pull-request base matches `pipeline.base_branch`, the repository default branch can be confirmed, and that base is **not** protected (`main` / `master` / `production` / `prod`, including `refs/heads/…` and `origin/…` forms, and the repository default branch), it clears the merge itself (`mergeApproved.by: unattended`). The harness merges into that base (typically `test`), then `merged <id>`.
- It still **stops and writes a message** for: budget stops, round limits, merge-policy escalations, merges into a protected or default base, a default branch that cannot be confirmed, a PR whose real base differs from config, product decisions, and anything else that needs a person. That stop always exposes `handoff.message` for the host to deliver — never a silent wait.
- **Never** merges into `main` / `master` / `production` / `prod` or the repository default branch, and never publishes production. Those stay a human decision even with unattended on. If `origin/HEAD` is missing, the engine asks origin (`ls-remote --symref` / `remote show`); if the default still cannot be confirmed, unattended merge is refused.

Without unattended (default), behaviour is unchanged: tier-0 may self-approve only when `auto_approve_tier0` is true; advise mode asks before every merge; auto mode merges only when policy and the approver both pass.

- When nobody is there and unattended is off, the factory still takes the most reasonable reading of anything minor, records it as an assumption in the spec, and carries on. It stops (with a message) for spec approval, budget, merges the policy won't make, the round limit, and decisions that can't be undone.
- **Don't pile up work for the human.** Before starting another ticket, run `wip`. Exit 10 means `pipeline.wip_limit` items already wait on the human: start nothing new until one moves.
- **Waking the factory is your job.** Poll the channel, or subscribe to its events. When the human replies, record the answer and send the handoff's `next`. Without that, a question posted to a ticket waits until someone comes back.

## Exit codes

Every engine command exits with one of these:

| Code | Meaning | What you do |
| --- | --- | --- |
| 0 | ok | keep going |
| 10 | waiting on a human | read `handoff <id>` and relay the questions |
| 11 | budget stop | tell the human; resume only with a raised estimate |
| 12 | gate failed | the factory goes back to build with `gate-r<N>.md` |
| 20 | approval needed | read `handoff <id>` and ask for approval |
| 1 | failed, or a move refused | show the reason |
| 2 | (`guard` only) command blocked | refuse to run it |

## Refreshing the installed factory

For hosts without a plugin manager (Grok Build Terminal UI, GrokBot), the factory is a git clone at `~/.gvs-factory`.

**Auto-refresh at run start:** When the clone is clean and can fast-forward to `origin/main`, the factory refreshes itself at the start of each run. This keeps the engine and skills current without manual intervention. A clean detached checkout that is an ancestor of `origin/main` will fast-forward just like a branch.

The harness calls `refresh-factory` before the first factory command of a session:
```bash
node ~/.gvs-factory/plugins/factory/scripts/factory.mjs refresh-factory
```

Refresh is **skipped** (exit 0, run continues) when:
- The working tree has local changes (dirty)
- The clone has diverged from `origin/main` (cannot fast-forward)
- The clone is already up to date

Refresh **fails** (exit 1) when:
- The clone is not found or is not a git repository
- Fetching or merging failed

When refresh is skipped, the factory logs the reason and continues with the installed version.

**Manual refresh** (or to update to a specific tag):
```bash
cd ~/.gvs-factory
git fetch origin
git checkout <tag-or-commit>   # e.g. v1.1.0, or origin/main
```

Updating the clone updates the **engine and skills** for every repo that uses it. It does NOT touch:
- Each repo's `.factory/` profile, overrides, or state
- Each repo's `.factory/knowledge/shared/` imported standards

To refresh a repo's shared standards after upgrading the factory, update its `shared_standards.ref` to the new commit and run `/factory-reinitialize`. It shows what changed before replacing files.

## Board

`node <plugin-root>/scripts/factory.mjs board [--port 4870]` serves a read-only dashboard on `http://127.0.0.1:4870/`. It needs nothing but Node.
