# Host contract

The factory runs the same way in Claude Code, Grok Build, GrokBot and Cursor. Every host talks to it through files and one script, so nothing depends on a particular chat surface.

## The engine

The plugin root is two folders above any skill's base directory. Call the engine as:

```bash
node <plugin-root>/scripts/factory.mjs <command> ...
```

Every state change goes through the engine: `new`, `stage`, `ask`, `answer`, `approve`, `spend`, `done`, `fail`. Edit the Markdown files in `.factory/work/<id>/` directly; edit `status.json` only through the engine.

## Files a host watches

| File | Meaning |
| --- | --- |
| `.factory/work/<id>/status.json` | Stage, status, budget, open questions |
| `.factory/work/<id>/questions.md` | Questions for the human, with choices plus a free answer |
| `.factory/work/<id>/answers.md` | The human's answers, appended by the host or by `/factory-answer` style relays |

## Exit codes

| Code | Meaning | What the host does |
| --- | --- | --- |
| 0 | ok | keep going |
| 10 | waiting on a human | relay `questions.md`, then `/factory-resume <id>` when answered |
| 11 | budget stop | tell the human; resume only with a raised budget recorded as a spec amendment |
| 20 | approval needed | show the spec summary and estimate; `/factory-approve <id>` |
| 1 | failed | show the reason and the run report |

## Asking

Batch questions. Each one gets 2–4 choices plus a free answer. When the host has a form tool (AskUserQuestion in Claude Code), use it and record the answers with `answer`. Otherwise write them with `ask`, stop, and let the host relay them (Trello comment, Obsidian work board, chat).

## Unattended runs

When nobody is there to answer, take the most reasonable reading, record it as an assumption in the spec, and carry on. Stop only for approval of the spec, a budget stop, or a decision that can't be undone.
