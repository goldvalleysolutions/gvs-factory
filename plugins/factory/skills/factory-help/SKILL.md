---
name: factory-help
description: Gives a short overview of the software factory, from install to setting up a project to everyday work, and says which step this project is at.
disable-model-invocation: true
---

# Help

Find out where the user is, then show the overview below in about 25 lines. Don't run anything else and don't change any files.

1. If `.factory/config.yaml` doesn't exist, they're at step 2. Otherwise run `node <plugin-root>/scripts/factory.mjs status --brief` (plugin root: two folders above this skill's base directory). With no open items they're at step 3. With open items, say what each is waiting on.
2. Show the overview, marking their step with "← you are here". Keep the wording; fill in the project's intake and merge mode from `config.yaml` where it's set.

## The overview

**gvs-factory** takes a request to a reviewed pull request. You approve the spec once and answer the merge question; everything in between runs on its own.

**1. Install (once per machine).** It's installed already if you're reading this. For another machine:
- **Claude Code:** `claude plugin marketplace add goldvalleysolutions/gvs-factory`, then `claude plugin install factory@gvs-factory`, then restart Claude Code.
- **Grok Build:** `grok plugin install <repo-path>/plugins/factory --trust` (local) or `grok plugin install github.com/goldvalleysolutions/gvs-factory#plugins/factory --trust` (remote). Point at `plugins/factory`, not the repo root.
- **Clone install (Grok Build Terminal UI, GrokBot):** see `INSTALL.md` for the full setup.

**2. Set up a project (once per project).** Run `/factory-initialize` in the project. It asks how work arrives (typed requests or a ticket board) and how merging works, learns the code, and writes the project's rules to `.factory/`. Then commit `.factory/` and push it to the main branch: the factory reads its checks from there.

**3. Work.**
- `/factory-card <request or ticket>` takes one request. Or mark tickets ready on your board and run `/factory-run`.
- If something is unclear, it asks once, as a short form.
- It shows a spec and an estimate. Approve with `/factory-approve <id>`.
- It builds, checks, tests and reviews, then hands you a pull request with a plain explanation.
- It asks "Merge?". Say yes, and it's done.

Whenever it stops, its last message says what it needs. Then:
- `/factory-resume <id>` continues after you've answered;
- `/factory-status` shows where everything stands;
- `/factory-board` shows it live in your browser.

**Good to know:**
- You're always asked about security, money, data, infrastructure, messages to real people, anything made public, product decisions and large changes.
- It warns at 100% of the estimate and stops at 150%.
- One request is one pull request. Anything left over is listed as notes, never started on its own.

**More:** `/factory` lists every command. `/factory-rules` shows the project's standards. `/factory-update` changes them. `/factory-feedback` records what went well or badly. The README has the details.
