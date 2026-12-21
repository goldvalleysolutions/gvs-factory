# Host contract

The factory runs the same way in Claude Code, Grok Build, GrokBot and Cursor. Every host talks to it through files and one script, so nothing depends on a particular chat surface.

## The engine

The plugin root is two folders above any skill's base directory. Call the engine as:

```bash
node <plugin-root>/scripts/factory.mjs <command> ...
```

Every state change goes through the engine: `new`, `stage`, `ask`, `answer`, `approve`, `spend`, `raise`, `gate`, `pr`, `decide`, `merge`, `reject`, `done`, `fail`. Edit the Markdown files in `.factory/work/<id>/` directly; edit `status.json` only through the engine. The engine refuses a move the files and git don't support, and says why.

## Files a host watches

| File | Meaning |
| --- | --- |
| `.factory/board.json` | Every work item, rewritten on each state change; the dashboard reads it |
| `.factory/work/<id>/status.json` | Stage, status, round, gate, budget, open questions |
| `.factory/work/<id>/questions.md` | Questions for the human, with choices plus a free answer |
| `.factory/work/<id>/answers.md` | The human's answers, appended by the host or by `/factory-resume` |

## Exit codes

| Code | Meaning | What the host does |
| --- | --- | --- |
| 0 | ok | keep going |
| 10 | waiting on a human | relay `questions.md`, then `/factory-resume <id>` when answered |
| 11 | budget stop | tell the human; resume only with a raised budget recorded as a spec amendment |
| 12 | gate failed | go back to build with `gate-r<N>.md` |
| 20 | approval needed | show the spec's summary and estimate; `/factory-approve <id>` |
| 1 | failed, or a move refused | show the reason |

## Asking

Batch questions. Each one gets 2–4 choices plus a free answer, and each choice says what happens if picked. When the host has a form tool (AskUserQuestion in Claude Code), use it and record the answers with `answer`. Otherwise write them with `ask`, stop, and let the host relay them (Trello comment, Obsidian work board, chat).

## Models

`config.yaml` `models` gives each stage a size. Map sizes to the host's models:

| Size | Claude Code | Cursor | Grok Build, GrokBot |
| --- | --- | --- | --- |
| small | Haiku | the host's fast model | the host's fast model |
| medium | Sonnet | the host's default model | the host's default model |
| large | Opus | the host's strongest model | the host's strongest model |

Where a host can't pick a model per agent, run everything on its default and note it in the run report.

## Agents

Agents live in `plugins/factory/agents/` as Markdown with a `name`, `description` and `tools` list. Hosts that read agent files use them as written; hosts that don't paste the agent's body into a fresh session's first message with the paths it needs. Either way the agent replies with one line and writes its detail to a file.

## Board

`node <plugin-root>/scripts/factory.mjs board [--port 4870]` serves a read-only dashboard on `http://127.0.0.1:4870/`. It needs nothing but Node and works whichever host ran the factory.

## Merging

`merge <id>` merges on its own only when `merge-policy.yaml` is in `auto` mode and the policy, the approver and a synced gate all agree. `merge <id> --human` merges on the human's yes, recorded with `answer` after the latest `decide`, in `advise` or `auto` mode. GitHub needs `gh` signed in. Bitbucket needs `BITBUCKET_TOKEN` (or `BITBUCKET_USER` and `BITBUCKET_APP_PASSWORD`) in the environment. Agents never run `gh pr merge` directly; the guard hook blocks it.

## Unattended runs

When nobody is there to answer, take the most reasonable reading, record it as an assumption in the spec, and carry on. Stop only for approval of the spec, a budget stop, a merge the policy won't make, or a decision that can't be undone.
