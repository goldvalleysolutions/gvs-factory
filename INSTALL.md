# Install gvs-factory

Paste this into your coding agent (Claude Code, Cursor, Grok Build or GrokBot), opened in the project you want the factory to work on:

```text
Install the GVS software factory in this project by following INSTALL.md in
https://github.com/goldvalleysolutions/gvs-factory
```

Everything below is for the installing agent.

---

You are installing a software factory into the user's project. Install the plugin, set the project up through `/factory-initialize` (which asks the user how work will reach the factory), verify, and hand over. Work in the project root. Don't change application code.

## 0. Check

Stop and tell the user if any of these fail:

- Node 20 or later is installed (`node --version`). Node 20+ is required; without it the factory cannot run.
- The project has no `.factory/` folder yet. If it has one, run `/factory-update` instead of installing.

Note, without stopping:
- Whether git is available. Git is optional (use `FACTORY_REVISION_CMD` for non-git repos), but most projects use it.
- Whether `gh` is signed in (needed for GitHub PRs and GitHub Issues intake).
- Whether gitleaks and Semgrep are installed. Security scanners are strongly recommended; without them verification is **INCOMPLETE** (not PASS, work can continue but cannot merge). Install gitleaks from [github.com/gitleaks/gitleaks/releases](https://github.com/gitleaks/gitleaks/releases) to `~/.local/bin`. Install Semgrep with `pip install semgrep` (requires Python 3.10+).
- Docker is required when the repo has a Dockerfile or compose stack; without it those checks are MISSING (a gate failure).

Run `factory doctor` to check all dependencies (Node 20+ required):

```bash
sh <plugin-root>/scripts/factory-wrapper.sh doctor
```

It shows what's missing and how to install each without Homebrew (which has permission issues on multi-account Macs). On shared Linux hosts where Docker only works through `sudo -n docker`, doctor reports Docker as available via sudo. The doctor runs automatically at the start of each factory run.

## 1. Install the plugin

Use the host's plugin system where it has one, else keep a copy outside the project:

- **Claude Code:** `/plugin marketplace add goldvalleysolutions/gvs-factory`, then `/plugin install factory@gvs-factory`.
- **Cursor:** the plugin ships a `.cursor-plugin/plugin.json`. Install it from the repo through Cursor's plugin support where available.
- **Grok Build / command-line plugin install:** point directly at the `plugins/factory` subdirectory, not the repository root:
  ```bash
  grok plugin install <repo-path>/plugins/factory --trust
  # or, for a remote repository:
  grok plugin install github.com/goldvalleysolutions/gvs-factory#plugins/factory --trust
  ```
  Installing from the repository root fails because there is no `plugin.json` at that level. Using `grok plugin marketplace add <local-repo>` on a clone may register the wrong marketplace name (e.g. `src` instead of `gvs-factory`), so prefer the direct path. The plugin's 21 skills, 5 agents and guard hook load automatically.
- **Grok Build / Agents Window:** has built-in plugin support. Import the repo `github.com/goldvalleysolutions/gvs-factory` via Customize → Plugins, or install it from the team marketplace if published there. The plugin's skills, hooks and agents load automatically.
- **Grok Build / Terminal UI, GrokBot, or any host without built-in plugin import:** clone the repo to `~/.gvs-factory` (outside the project), symlink the skills directory so the host finds them, and configure the hooks. Add the section in step 3 to the project's `AGENTS.md`:
  ```bash
  git clone git@github.com:goldvalleysolutions/gvs-factory.git ~/.gvs-factory
  mkdir -p ~/.grok/skills ~/.grok/hooks
  ln -sf ~/.gvs-factory/plugins/factory/skills/* ~/.grok/skills/
  # For hooks, copy the JSON that runs the guard on shell commands:
  cat > ~/.grok/hooks/factory.json << 'EOF'
  {
    "hooks": {
      "PreToolUse": [{
        "matcher": "Bash|Shell",
        "hooks": [{ "type": "command", "command": "node ~/.gvs-factory/plugins/factory/hooks/guard.mjs" }]
      }]
    }
  }
  EOF
  ```
  **Note:** The clone install loads the 21 skills and the guard hook, but not the 5 factory agents (approver, reviewer, steward, test-planner, tester). A clone install still works: the harness dispatches agents into fresh sessions, or when it cannot start an agent, it reads the agent file's body and starts a new session with it (see `HARNESS.md`). If your host supports loading agents from a directory, symlink `~/.gvs-factory/plugins/factory/agents` as well.

The plugin root is the `plugins/factory/` folder of the installed copy.

**Auto-refresh for clone installs:** When installed as a clone at `~/.gvs-factory`, the factory auto-refreshes from `origin/main` at the start of each factory run, provided the clone is clean and can fast-forward. Run `node ~/.gvs-factory/plugins/factory/scripts/factory.mjs refresh-factory` to refresh manually. This updates the engine and skills only, not each repo's `.factory/` profile; refresh those with `/factory-reinitialize`.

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

This project uses gvs-factory. Its profile is `.factory/`: standards in `.factory/knowledge/`,
settings in `.factory/config.yaml` and `.factory/merge-policy.yaml`. Work items live in the factory's own
state directory (`.factory/state/` unless the harness sets `FACTORY_STATE_DIR`), never in git.
Change standards and settings only through `/factory-update`. The factory's engine is
`node <plugin-root>/scripts/factory.mjs`; its board is `node <plugin-root>/scripts/factory.mjs board`.
Whatever runs the factory (this agent, a script, CI) follows `<plugin-root>/HARNESS.md`: what the
harness provides, and `handoff <id> --json` for what each work item needs next.
```

**For hosts with plugins** (Claude Code, Cursor, Grok Build Agents Window): leave `<plugin-root>` as a placeholder; the plugin system resolves it.

**For clone installs** (Grok Build Terminal UI, GrokBot): write `~/.gvs-factory/plugins/factory` in place of `<plugin-root>`:

```markdown
## Software factory

This project uses gvs-factory (clone install). Its profile is `.factory/`. The factory's engine is
`node ~/.gvs-factory/plugins/factory/scripts/factory.mjs`; its board is
`node ~/.gvs-factory/plugins/factory/scripts/factory.mjs board`.
Before each factory run, refresh the engine: `node ~/.gvs-factory/plugins/factory/scripts/factory.mjs refresh-factory`.
Whatever runs the factory follows `~/.gvs-factory/plugins/factory/HARNESS.md`.
```

## 4. Hand over

Stay on the user's current branch. Commit `.factory/` and the `AGENTS.md` change there with a one-line message and show the user the diff. Ask before pushing: the gate reads its commands from the base branch, so the profile has to be on that branch before the first run.

Then tell the user, in a few lines:

- How to start: `/factory-card <request>` for manual intake, or mark a small ticket ready and run `/factory-run`.
- `/factory-help` gives the short overview any time.
- `/factory-board` shows every item moving through the stages.
- They approve each spec and estimate before anything is built; merging follows the mode they picked.
- To keep runs small on a subscription plan, start with one item at a time.
