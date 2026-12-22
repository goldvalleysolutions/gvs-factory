# Install gvs-factory-v2

Paste this into your coding agent (Claude Code, Cursor, Grok Build or GrokBot), opened in the project you want the factory to work on:

```text
Install the GVS software factory in this project by following INSTALL.md in
https://github.com/goldvalleysolutions/gvs-factory-v2
```

Everything below is for the installing agent.

---

You are installing a software factory into the user's project. Install the plugin, set the project up through `/factory-initialize` (which asks the user how work will reach the factory), verify, and hand over. Work in the project root. Don't change application code.

The repository is private. Read it with the user's GitHub access (`gh api repos/goldvalleysolutions/gvs-factory-v2/contents/<path>` or a clone); if that fails, stop and tell the user they need access to the repo.

## 0. Check

Stop and tell the user if any of these fail:

- The project is a git repo with an `origin`.
- `git` and Node 20 or later are installed (`node --version`).
- The project has no `.factory/` folder yet. If it has one, run `/factory-update` instead of installing.

Note, without stopping: whether `gh` is signed in (needed for GitHub PRs and GitHub Issues intake), and whether gitleaks and Semgrep are installed (secret and code scans are skipped with a note if not).

## 1. Install the plugin

Use the host's plugin system where it has one, else keep a copy outside the project:

- **Claude Code:** `/plugin marketplace add goldvalleysolutions/gvs-factory-v2`, then `/plugin install factory@gvs-factory-v2`. If adding the marketplace fails with `Permission denied (publickey)` or "not found", git can't read the private repo: run `gh auth login` (HTTPS, with git credentials) and add it as `https://github.com/goldvalleysolutions/gvs-factory-v2.git`.
- **Cursor:** the plugin ships a `.cursor-plugin/plugin.json`. Install it from the repo through Cursor's plugin support where available.
- **Grok Build, GrokBot, or any host without plugins:** clone the repo to `~/.gvs-factory-v2` (outside the project), and add the section in step 3 to the project's `AGENTS.md` so the host finds the skills.

The plugin root is the `plugins/factory/` folder of the installed copy.

## 2. Set up the project

Run the `/factory-initialize` flow (`<plugin-root>/skills/factory-initialize/SKILL.md`). It:

1. creates `.factory/` with the config, merge policy and knowledge templates;
2. asks the user, as one short form, how work reaches the factory (manual requests, or tickets from Trello, GitHub Issues, Jira, Linear or an Obsidian board), how merging works (advise, auto for small changes, or off), and tier 0 approvals, then the few details for the chosen ticket system;
3. learns the codebase and writes the knowledge files with rule IDs;
4. fills the commands the gate runs and checks they pass.

Let it ask its own questions; don't answer them for the user.

## 3. Tell other agents about it

Add this section to the project's `AGENTS.md` (or `CLAUDE.md`, whichever it uses; create `AGENTS.md` if neither exists):

```markdown
## Software factory

This project uses gvs-factory-v2. Its profile is `.factory/`: standards in `.factory/knowledge/`,
settings in `.factory/config.yaml` and `.factory/merge-policy.yaml`. Work items live in the factory's own
state directory (`.factory/state/` unless the harness sets `FACTORY_STATE_DIR`), never in git.
Change standards and settings only through `/factory-update`. The factory's engine is
`node <plugin-root>/scripts/factory.mjs`; its board is `node <plugin-root>/scripts/factory.mjs board`.
Whatever runs the factory (this agent, a script, CI) follows `<plugin-root>/HARNESS.md`: what the
harness provides, and `handoff <id> --json` for what each work item needs next.
```

Write the real plugin root in place of `<plugin-root>` for hosts without plugins.

## 4. Hand over

Stay on the user's current branch. Commit `.factory/` and the `AGENTS.md` change there with a one-line message and show the user the diff. Ask before pushing: the gate reads its commands from the base branch, so the profile has to be on that branch before the first run.

Then tell the user, in a few lines:

- How to start: `/factory-card <request>` for manual intake, or mark a small ticket ready and run `/factory-run`.
- `/factory-board` shows every item moving through the stages.
- They approve each spec and estimate before anything is built; merging follows the mode they picked.
- To keep runs small on a subscription plan, start with one item at a time.
