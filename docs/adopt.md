# Adopting the software factory in a Gold Valley repo

This is the entry point for other Gold Valley repos. The factory is the `factory` plugin in this repo. Gold Valley's shared standards are in `standards/`, and each project imports the ones it follows.

## If your AGENTS.md still says "pin gvs-factory `main`"

That was v1, the seven `gvs-*` skills. It's retired; the last version is tag `v1-final`. Move the repo over:

1. Install the plugin (below) and run `/factory-initialize` in the repo.
2. Replace the old "Software factory" section of `AGENTS.md` with the snippet at the end of this file.
3. Commit `.factory/` and the `AGENTS.md` change to `test`, through a pull request as usual.

## Install

Once per machine:

**Claude Code:**
```bash
claude plugin marketplace add goldvalleysolutions/gvs-factory
claude plugin install factory@gvs-factory
```

If v1 is installed, remove it first: `claude plugin uninstall gvs@gvs-factory-v1`.

**Grok Build (command-line):** Point directly at the `plugins/factory` subdirectory:
```bash
grok plugin install <repo-path>/plugins/factory --trust
# or, for a remote repository:
grok plugin install github.com/goldvalleysolutions/gvs-factory#plugins/factory --trust
```

Installing from the repository root fails because there is no `plugin.json` at that level.

**Clone install (Grok Build Terminal UI, GrokBot):** See [`INSTALL.md`](../INSTALL.md) for the full setup. Note that clone installs load the skills and guard hook but not the factory agents; the harness dispatches agents into fresh sessions or reads the agent file's body when it cannot start an agent (see `HARNESS.md`).

## Set up the repo

Run `/factory-initialize` and answer its form. Gold Valley defaults:

- **Base branch:** `test`. Work items build off `test`, and their pull requests target it; only the human merges `test` into `main` (GV-001). Set `pipeline.base_branch: test` in `.factory/config.yaml`.
- **Merging:** `advise`. The factory checks everything and asks; nothing merges without a yes.
- **Shared standards:** list the ones the repo follows, so initialize imports them into `.factory/knowledge/shared/` with the commit they came from:

```yaml
shared_standards:
  - repo: goldvalleysolutions/gvs-factory
    ref: main
    paths:
      - standards/definition-of-done.md     # every repo
      - standards/ci-minutes.md             # every repo
      - standards/bot-architecture.md       # bots and Core
      - standards/readme-template.md        # bots and Core
      - standards/brand-and-style.md        # site, blog, diagrams, anything with the brand
```

`/factory-reinitialize` refreshes them when the standards change, and shows you what changed before anything is replaced.

- **Gate commands:** the repo's own checks, which `standards/ci-minutes.md` asks you to run locally. The gate runs exactly these eight command keys, in this order:

  1. `install` – dependency install (e.g. `npm ci`)
  2. `lint` – linters (e.g. `npm run lint`)
  3. `typecheck` – type checking (e.g. `npm run typecheck`)
  4. `test` – unit/integration tests (e.g. `npm test`)
  5. `e2e` – Playwright end-to-end tests (runs while compose is up if set)
  6. `build` – production build (e.g. `npm run build`)
  7. `audit` – dependency audit (e.g. `npm audit --audit-level=high`)
  8. `secrets` – gitleaks secret scan (e.g. `gitleaks detect --no-banner`)

  Other keys with non-empty commands are **rejected** by the gate (they would be silently skipped). Empty keys like `coverage: ""` from old templates are allowed. Fold any extra checks (semgrep, smoke, shellcheck) into one of these—typically `build` for a smoke check or `lint` for static analysis. `scripts/verify-local.sh` is still here for work done outside the factory.

### Gold Valley intake defaults (when an agent cannot ask)

When initializing a Gold Valley repo and the agent cannot ask the user (no form support), use these defaults:

- **Intake mode:** `manual` (requests come through chat or `/factory-card`)
- **Merge mode:** `advise` (the factory checks everything, the human merges)
- **Base branch:** `test`
- **Tier 0 auto-approve:** `false` (the human approves every spec)
- **Unattended:** `false` (turn on only when Mike has approved unattended runs for that project)
- **Messaging owner:** `Mike`
- **WIP limit:** `2`

### Bot repos: setup recipe for clean checkouts

Bot repos run Playwright e2e tests that clone Core into `.e2e/core/`. Lint commands that check Core imports fail on a clean checkout because `.e2e/core/` only exists after e2e setup runs.

**Fix:** Clone Core at the pinned commit during lint if it is missing. The lint command must require the pinned commit, not the default branch tip:

```bash
# In package.json scripts (lint:prepare) or Makefile
# CORE_SHA must be set in the bot's config or environment—lint fails if unset.
[ -z "$CORE_SHA" ] && echo "CORE_SHA not set" >&2 && exit 1
if [ ! -d .e2e/core ]; then
  git clone --depth 1 git@github.com:goldvalleysolutions/gvs-core-bot.git .e2e/core
fi
git -C .e2e/core fetch --depth 1 origin "$CORE_SHA"
git -C .e2e/core checkout "$CORE_SHA"
npm run lint:actual
```

This matches the existing bot configs, which clone Core and check out a pinned SHA. Using the default branch tip would let lint pass against Core code the bot was never tested with.

For gitleaks, keep the default rules and add an allowlist for `.e2e/`:

```toml
# .gitleaks.toml
[extend]
useDefault = true

[allowlist]
paths = [
  '''\.e2e/'''
]
```

This keeps the default secret detection rules and allows the `.e2e/` directory (which is gitignored and may contain cloned Core with its own test fixtures).

### Pinning: one factory commit for plugin and standards

The plugin, shared standards, and AGENTS.md snippet must come from the same factory commit. `/factory-initialize` determines this automatically from the plugin's git checkout:

```bash
FACTORY_COMMIT=$(git -C "<plugin-root>/../.." rev-parse HEAD 2>/dev/null)
```

If the plugin is not a git checkout, initialize stops with an error—it cannot pin standards without knowing the factory commit.

Initialize uses `FACTORY_COMMIT` for:
1. `shared_standards.ref` in `config.yaml` (the commit SHA, not a branch name)
2. The first line of each imported standard
3. The AGENTS.md snippet

This prevents drift (e.g., v1.0.0 plugin code with later standards). `/factory-reinitialize` refreshes standards from the configured ref; update `shared_standards.ref` to a new factory commit when you want to adopt changes.

### Refreshing the installed factory

For hosts without a plugin manager (Grok Build Terminal UI, GrokBot), the factory is a git clone at `~/.gvs-factory`.

**Auto-refresh at run start.** When the clone is clean and can fast-forward to `origin/main`, the factory refreshes at the start of each run:
```bash
node ~/.gvs-factory/plugins/factory/scripts/factory.mjs refresh-factory
```

A clean detached checkout that is an ancestor of `origin/main` will fast-forward just like a branch. This keeps the installed factory on the releasable line.

Refresh is skipped (exit 0, run continues) when:
- The working tree has local changes
- The clone has diverged (cannot fast-forward)
- The clone is already up to date

When skipped, the factory logs the reason and continues with the installed version.

Each repo's `.factory/` profile and imported standards are separate—updating the engine does not update them. Run `/factory-reinitialize` per repo after updating the engine.

When you upgrade the factory, update each repo's `shared_standards.ref` to the new commit and run `/factory-reinitialize` to refresh its standards.

## Day to day

`/factory-help` gives the short version. In brief:
- `/factory-card <request>` takes one request to a pull request into `test`.
- You approve the spec and estimate.
- The factory builds, gates, tests and reviews, then asks you to merge.
- You try it on `test`, and merge `test` into `main` when it's ready to publish.

## Snippet for a consuming `AGENTS.md`

```markdown
## Software factory

This repo uses gvs-factory. Start with `/factory-help`.
If `.factory/` isn't here yet, run `/factory-initialize` first, with Gold Valley's answers from
gvs-factory's `docs/adopt.md`. If the factory isn't available (no `/factory-help` skill, and no clone at
`~/.gvs-factory`), stop and say so. Don't work around the factory's gates.

**Plugin install** (Claude Code, Cursor, Grok Build Agents Window): the factory is `factory@gvs-factory`.
**Clone install** (Grok Build Terminal UI, GrokBot): the factory is at `~/.gvs-factory/plugins/factory/`.
Before the first factory command of a session, refresh the engine:
`node ~/.gvs-factory/plugins/factory/scripts/factory.mjs refresh-factory`

The repo's factory profile is `.factory/`:
- standards in `.factory/knowledge/`, with Gold Valley's shared standards in `.factory/knowledge/shared/`;
- settings in `.factory/config.yaml` and `.factory/merge-policy.yaml`.

Change standards and settings only through `/factory-update`. Pull requests target `test`; only the
human merges `test` into `main`.
```
