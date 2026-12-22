# Harness contract

Read this if you **run** the factory: an agent session (Claude Code, Cursor, Grok Build, GrokBot), a script or service that starts sessions, CI, or a person driving it by hand. It says what the factory does, what you do, and how the two of you talk.

The factory is independent of the tools around it. You, the harness, provide the tools: a model and agent sessions, the code workspace and its version control, the ticket systems, chat, and storage. The factory decides the work and tells you, as data, what it needs next.

When the factory runs inside an agent session, that session is the harness: it does the harness's part with its own tools and connectors.

The last section, **Where the engine is today**, marks which parts already work and which are still moving out of the engine.

## Who does what

| The factory | The harness |
| --- | --- |
| Decides the flow: stages, what may send work back, the scope of a rework round, round limits, when to ask the human | Starts the factory, and wakes it when something changes (an answer arrives, a PR is merged or closed) |
| Writes the request, spec, test plan, results, review and explainer, and keeps the evidence | Provides model sessions, including a **fresh** session whenever the factory dispatches an agent (builder, tester, reviewer, approver) |
| Keeps its own state and log for every work item; recovers and continues from them | Keeps the factory's state somewhere durable, and gives it back on the next run |
| Runs the checks (the gate) and records which revision they passed on | Provides the workspace, its version control, and a revision id for the current code |
| Produces the delivery: title, description, evidence, and the revision that passed | Delivers it with whatever the harness has (a GitHub, Bitbucket or GitLab PR, a patch), and reports back its reference and later its state |
| Asks the human precise questions with choices, and waits | Carries questions to the human and answers back, on the request's own channel |
| Never merges on its own, unless the project's merge policy is `auto` and every rule passes | Merges when the human says so, or under the policy |
| Records the cost and time you report | Measures the cost and time of every run and reports them |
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
  "pr": null, "waitingOn": "answers to Q1", "next": "/factory-resume chat-edit-claim" }
```

| `needs` | What you do |
| --- | --- |
| `answers` | Put each question to the human with its choices, plus a free answer. Record each reply with `answer <id> <qid> <text>`, then send `next`. |
| `approval` | Show the spec's summary, acceptance criteria and estimate. On a yes, send `next` (`/factory-approve <id>`). |
| `merge` | Ask the human the merge question (it is the open question, or in `decision.md`). On a yes, record it with `answer` and send `/factory-resume <id>`. |
| `budget` | Tell the human. Continue only with a raised estimate, recorded through `/factory-resume <id>`. |
| `nothing` with `next` set | The factory can go on by itself: send `next`. |
| `nothing` with `next` null | The item is done, rejected or failed. Tell the requester; `status <id>` has the detail. |

**Don't guess from the agent's final message.** A chat summary can sound finished when the item isn't, or ask about things the factory doesn't need. The handoff is the only signal to act on.

## Bringing answers and results back

- **Answers:** record each with `answer <id> <qid> <text>`, the human's words as given.
  - Add `--grant-round` only when the human chose another build round. That grants exactly one round.
  - The factory builds the option the human chose and nothing more.
- **Approval:** `/factory-approve <id>`, or `approve <id>` followed by `/factory-resume <id>`.
- **Cost and time:** after each run, report what you measured with `spend <id> <usd> --minutes <n>`. Budget stops are only as good as these figures. Without them, the agent records its own estimates, which ran about 25% low in our evaluations.
- **Delivery:** once the change is delivered, record its reference with `pr <id> <url>`. When the human or the policy has merged it, the item ends with `done <id> --pr <url>`.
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

- The factory keeps a state record and a log for every work item, and writes every change through the engine. Never edit `status.json` yourself.
- **To recover or continue** after a crash, a timeout or a fresh machine: restore the state, then run `status <id>` and `handoff <id>`. They say where the item stands and what to send next.
- **Your job is to keep the state durable.** On a laptop that's simply the project folder. On a short-lived container, copy it out at the end of each run and back in at the start.

## Code, revisions and checks

- `gate <id>` runs every configured check on the current code and records the revision it passed on. Moving past build, shipping and merging all require the code to be unchanged since then (factory records excepted).
- The gate reads its commands from the base branch, so a work branch can't change the checks that judge it. It fails any branch that edits protected factory files.
- `scope <id>` gives the scope of a rework round: failed rows, findings to close, files changed. Round 1 covers everything.

## Safety the harness enforces

- **Destructive commands:** block force pushes, pushes to the base branch, `reset --hard`, `clean -f`, `branch -D`, wholesale discards, dangerous `rm`, and merges outside the engine. Check each command in a shell line separately, and treat heredoc bodies as text. In Claude Code the plugin's `PreToolUse` hook does this (`hooks/guard.mjs`); elsewhere, call `factory.mjs guard <command>` before running a command (exit 2 means refuse), or enforce the same list your own way.
- **Credentials:** they stay with you (connectors, `gh`, tokens). The factory never stores them.
- **Run limits:** stop a run that exceeds your time limit and report it. The factory limits rounds and budget; you limit wall-clock time.
- **Processes:** dev and test servers start on a free port with server reuse turned off. Whoever started one stops it, by PID, never by name.

## Unattended runs

- When nobody is there, the factory takes the most reasonable reading of anything minor, records it as an assumption in the spec, and carries on. It stops only for:
  - spec approval;
  - a budget stop;
  - a merge the policy won't make;
  - the round limit;
  - a decision that can't be undone.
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

## Board

`node <plugin-root>/scripts/factory.mjs board [--port 4870]` serves a read-only dashboard on `http://127.0.0.1:4870/`. It needs nothing but Node.

## Where the engine is today

| Part | Today | Moving to |
| --- | --- | --- |
| Handoff, scope, rework rules, one granted round | in the engine | — |
| Guard: one command at a time, heredocs skipped | in the engine and the Claude Code hook | — |
| Work-item state | `.factory/work/<id>/` in the workspace, committed on the work branch | the factory's own state directory, kept by the harness and never committed to the product |
| Telemetry and board | `.factory/telemetry/` and `.factory/board.json` in the workspace | the factory's state directory |
| Revision ids | git commit SHAs | a revision id from the harness (git SHA where there is git) |
| Opening the PR | the agent runs `gh` or `git push` itself | the factory hands over the delivery, and the harness delivers it |
| Merging | `merge <id>` calls `gh pr merge` or the Bitbucket API | the harness merges on the human's yes or the policy, and reports it |
| Cost | the agent estimates when the harness reports nothing | always reported by the harness |
