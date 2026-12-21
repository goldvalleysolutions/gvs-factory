---
name: factory-initialize
description: Sets up the software factory for this project - learns the codebase, writes the knowledge files and config, and asks only what the code can't answer.
disable-model-invocation: true
---

# Initialize

The engine is `node <plugin-root>/scripts/factory.mjs`; the plugin root is two folders above this skill's base directory.

## 1. Existing setup

If `.factory/config.yaml` exists, ask one question: **update** (keep everything, fill gaps and refresh from the code) or **start from scratch** (archive the current profile to `.factory-archive-<date>/` and rebuild). Update follows `/factory-reinitialize`; stop here and run that flow.

## 2. Create the profile

Run `init-profile`. It copies templates without overwriting, including `merge-policy.yaml` (starts in `advise` mode) and `.factory/.gitignore` (keeps `board.json` and gate logs out of git).

## 3. Learn the project

Check the machine: git and Node 20+ are required; note which optional tools are present (`gh`, gitleaks, Semgrep) and record missing ones in the summary. Then detect repos: one git repo here, or several child repos (multi-repo workspace). Record them in `config.yaml` `project.repos`.

Dispatch the `steward` agent once per repo, in parallel when the host allows. It writes the knowledge files and returns questions.

Fill `config.yaml` `commands` from package scripts, Makefiles or CI config, and set `pipeline.base_branch` to the repo's default branch. The gate runs these commands, so each must work non-interactively from a clean checkout. Add the project's riskiest paths (auth, payments, migrations) to `merge-policy.yaml` `escalate_paths`. Ask about intake (chat, Trello board, Obsidian board), Figma, environments and PRs only if not found.

## 4. Executive summary

Show at most ten lines:

- what the product is, in one sentence;
- stack, one line;
- repos and how they relate;
- rule counts per area (`backend 11 · ui 10 · tests 4 · security 4`);
- what's configured (intake, design, environments, merge policy mode) and what isn't;
- the number of questions.

Offer: "See the rules in detail now, or any time with `/factory-rules`."

## 5. Clarify

Ask all questions at once as a form: each with 2–4 choices from what the steward found, plus a free answer. Use the host's form tool when there is one. Write answers into the knowledge files and config.

**Done when** every knowledge file has rules or an explicit "nothing found", every question is answered or recorded as an assumption, and `config.yaml` has its commands. Finish with: "Ready. Try `/factory-card <request>`."
