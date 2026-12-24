---
name: factory-initialize
description: Sets up the software factory for this project - asks how you'll feed it work, learns the codebase, writes the knowledge files and config, and checks that the gate passes.
disable-model-invocation: true
---

# Initialize

The engine is `node <plugin-root>/scripts/factory.mjs`; the plugin root is two folders above this skill's base directory. `<plugin-root>/HARNESS.md` says what the harness running the factory is responsible for; check the tools it lists (version control, the intake source's connector or CLI) are there.

## 1. Existing setup

If `.factory/config.yaml` exists, ask one question: **update** (keep everything, fill gaps and refresh from the code) or **start from scratch** (archive the current profile to `.factory-archive-<date>/` and rebuild). Update follows `/factory-reinitialize`; stop here and run that flow.

## 2. Create the profile

Run `init-profile`. It copies templates without overwriting, including `merge-policy.yaml` (starts in `advise` mode) and `.factory/.gitignore`, which keeps `state/` (the factory's own state: work items, telemetry, board) out of git. If the project already has `.factory/work/` from an older version, run `migrate-state` and pass on what it says to remove from git.

## 3. How you'll work

Check the machine first: git and Node 20+ are required; note which optional tools are present (`gh`, gitleaks, Semgrep) and which connectors the host has (Trello, Atlassian, Linear, Figma). Detect the git provider from `origin` (GitHub, Bitbucket, other).

Then ask these as one form, with the host's form tool when there is one. Offer only choices that can work here, and put the detected or most likely one first:

1. **Intake.** How will work reach the factory?
   - Manual: you hand it requests in chat or with `/factory-card` (no setup).
   - Tickets: the factory pulls ready tickets with `/factory-run`.
2. **Ticket system** (only for Tickets): Trello, GitHub Issues, Jira or Linear, plus an Obsidian board as a lightweight option. Mark any whose connector or CLI is missing as "needs connecting first".
3. **Merging.** Advise (the factory checks everything, you merge; recommended to start), Auto for tier 0 and 1 (the factory merges small, safe changes and asks you about the rest), or Off.
4. **Tier 0 approvals.** Approve copy and config changes yourself, or let the factory approve its own one-paragraph spec.

When Tickets is chosen, ask a short follow-up for that system only, with choices read from it where the connector allows:

| System | Ask |
| --- | --- |
| Trello | which board; which list means ready; lists for in progress and in review |
| GitHub Issues | which repo; the label that means ready (offer `factory`, and create it if missing); labels for in progress and review |
| Jira | which site and project; the status (or a JQL filter) that means ready; statuses for in progress and review |
| Linear | which team; the state that means ready; states for in progress and review |
| Obsidian | the board file; the headings for ready, in progress and review |

Write the answers to `config.yaml` `intake` and `pipeline.auto_approve_tier0`, and `merge-policy.yaml` `mode`. Then read one ready ticket (or confirm the board is empty) to prove the connection works. If it doesn't, say what's missing and keep `mode: manual` until it's fixed.

## 4. Learn the project

Detect repos: one git repo here, or several child repos (multi-repo workspace). Record them in `config.yaml` `project.repos`.

Dispatch the `steward` agent once per repo, in parallel when the host allows. It writes the knowledge files and returns questions.

**Shared standards and pinning.** The plugin, shared standards, and AGENTS.md snippet must come from the same factory commit. Determine it once at the start of initialize:

```bash
# The plugin is a git checkout (e.g. ~/.gvs-factory); use its HEAD:
FACTORY_COMMIT=$(git -C "<plugin-root>/../.." rev-parse HEAD 2>/dev/null)
if [ -z "$FACTORY_COMMIT" ]; then
  echo "Cannot determine factory commit: plugin is not a git checkout." >&2
  echo "Initialize requires a git-cloned factory to pin standards correctly." >&2
  exit 1
fi
```

Use `FACTORY_COMMIT` for all of:
1. `shared_standards.ref` in `config.yaml` (not `main`, not a branch name)
2. The first line of each imported standard: `<!-- shared: <repo> <path> @ <FACTORY_COMMIT>. -->`
3. The AGENTS.md snippet (record the commit so later agents know which factory version initialized this repo)

Import each standard at that commit:
```bash
gh api repos/goldvalleysolutions/gvs-factory/contents/standards/<file>?ref=$FACTORY_COMMIT --jq '.content' | base64 -d
# or: curl -sL "https://raw.githubusercontent.com/goldvalleysolutions/gvs-factory/$FACTORY_COMMIT/standards/<file>"
```

This ensures setup cannot mix plugin code with standards from a different commit. `/factory-reinitialize` refreshes standards from the configured ref; update `shared_standards.ref` to a new factory commit when you want to adopt changes.

Tell the steward the shared rules exist. It doesn't copy them into the project's files or contradict them. Where the project really differs, it writes a project rule that says which shared rule it overrides, and asks the human to confirm. If a source can't be fetched, say so, and carry on without it.

Fill `config.yaml` `commands` from package scripts, Makefiles or CI config, and set `pipeline.base_branch` to the repo's default branch. The gate runs exactly these eight command keys, in this order: `install`, `lint`, `typecheck`, `test`, `e2e`, `build`, `audit`, `secrets`. **Unknown keys with non-empty commands are rejected** (they would be silently skipped). Empty unknown keys like `coverage: ""` from old templates are allowed—they run nothing. Fold any extra checks into one of these—typically `build` for a smoke check, `lint` for static analysis, or `e2e` for integration testing. Each command must work non-interactively from a clean checkout and must not rewrite files (no `--fix`, no snapshot updates). Add the project's riskiest paths (auth, payments, migrations) to `merge-policy.yaml` `escalate_paths`. Ask about Figma and environments only if not found.

**A required check that did not run is a failure.** Missing tools (gitleaks, semgrep, docker when needed) show `MISSING` and fail the gate. `--allow-missing` is local debug only, not acceptance. Do not report skipped or missing checks as passes.

**Gold Valley defaults** (when the agent cannot ask): `intake.mode: manual`, `merge-policy.yaml mode: advise`, `pipeline.base_branch: test`, `pipeline.auto_approve_tier0: false`, `pipeline.unattended: false`, `pipeline.wip_limit: 2`, `messaging.owner: Mike`. Turn on `pipeline.unattended: true` only when Mike has approved unattended runs for that project (auto-approves specs and auto-merges into `test` when rules PASS; never into `main` or production).

## 5. Executive summary

Show at most ten lines:

- what the product is, in one sentence;
- stack, one line;
- repos and how they relate;
- rule counts per area (`backend 11 · ui 10 · tests 4 · security 4`), and the shared standards imported, with their commit;
- intake (manual, or which ticket system and what marks a ticket ready), merge mode;
- what's configured (design, environments) and what isn't;
- the number of questions.

Offer: "See the rules in detail now, or any time with `/factory-rules`."

## 6. Clarify

Ask the steward's questions at once as a form: each with 2–4 choices from what it found, plus a free answer. Write answers into the knowledge files and config.

## 7. Verify

1. Run each command in `config.yaml` `commands` once on the current branch. Every configured one must pass; if one can't pass here, fix the command (not the project) or tell the human what's broken. A factory whose gate can't pass on the base branch can never pass a work item.
2. `status --brief` runs without an error, and `board.json` exists in the folder `path` prints.
3. Unless the harness set `FACTORY_STATE_DIR` outside the project, `git check-ignore .factory/state/board.json` prints the path.

**Done when** every knowledge file has rules or an explicit "nothing found", every question is answered or recorded as an assumption, `config.yaml` has its commands and intake, and the checks above pass. Finish with the next step that fits the intake: "Try `/factory-card <request>`" (manual) or "Mark a small ticket ready, then run `/factory-run`" (tickets), and "Open `/factory-board` to watch it".
