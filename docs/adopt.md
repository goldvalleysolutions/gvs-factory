# Adopting the software factory in a Gold Valley repo

This is the entry point for other Gold Valley repos. The factory is the `factory` plugin in this repo. Gold Valley's shared standards are in `standards/`, and each project imports the ones it follows.

## If your AGENTS.md still says "pin gvs-factory `main`"

That was v1, the seven `gvs-*` skills. It's retired; the last version is tag `v1-final`. Move the repo over:

1. Install the plugin (below) and run `/factory-initialize` in the repo.
2. Replace the old "Software factory" section of `AGENTS.md` with the snippet at the end of this file.
3. Commit `.factory/` and the `AGENTS.md` change to `test`, through a pull request as usual.

## Install

Once per machine:

```bash
claude plugin marketplace add goldvalleysolutions/gvs-factory
claude plugin install factory@gvs-factory
```

If v1 is installed, remove it first: `claude plugin uninstall gvs@gvs-factory-v1`.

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

  Other keys are **rejected** by the gate. Fold any extra checks (semgrep, smoke, shellcheck, coverage) into one of these—typically `build` for a smoke check or `lint` for static analysis. `scripts/verify-local.sh` is still here for work done outside the factory.

### Gold Valley intake defaults (when an agent cannot ask)

When initializing a Gold Valley repo and the agent cannot ask the user (unattended run, no form support), use these defaults:

- **Intake mode:** `manual` (requests come through chat or `/factory-card`)
- **Merge mode:** `advise` (the factory checks everything, the human merges)
- **Base branch:** `test`
- **Tier 0 auto-approve:** `false` (the human approves every spec)
- **WIP limit:** `2`

### Bot repos: setup recipe for clean checkouts

Bot repos run Playwright e2e tests that may clone Core into `.e2e/core/`. This creates a dependency order problem: lint commands that check Core imports fail on a clean checkout because `.e2e/core/` only exists after e2e setup runs.

To fix this, the gate must run commands in the documented order: `install`, `lint`, `typecheck`, `test`, `e2e`, `build`, `audit`, `secrets`. If lint needs files that only e2e creates, do one of:

1. **Preferred:** Make lint skip or mock Core imports when `.e2e/core/` is missing. The lint command must pass on a clean checkout.
2. **Alternative:** Set the bot's gate to match `scripts/verify-local.sh` with `GVS_E2E_REQUIRED=1`, which runs e2e setup before lint. This keeps the gate and the script in sync.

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

Setup agents must import the plugin AND shared standards from the same pinned factory commit. Mixing versions causes drift: v1.0.0 plugin code with later standards breaks.

When running `/factory-initialize`:
1. Record the factory commit you are using (e.g. `v1.0.0` or a commit SHA).
2. Use that same commit for `shared_standards.ref` in `config.yaml`.
3. Record the commit on the first line of each imported standard (the factory does this automatically).

`/factory-reinitialize` refreshes standards from the configured ref; update `shared_standards.ref` to a new factory version when you want to adopt changes.

## Day to day

`/factory-help` gives the short version. In brief:
- `/factory-card <request>` takes one request to a pull request into `test`.
- You approve the spec and estimate.
- The factory builds, gates, tests and reviews, then asks you to merge.
- You try it on `test`, and merge `test` into `main` when it's ready to publish.

## Snippet for a consuming `AGENTS.md`

```markdown
## Software factory

This repo uses the gvs-factory plugin (`factory@gvs-factory`). Start with `/factory-help`.
If `.factory/` isn't here yet, run `/factory-initialize` first, with Gold Valley's answers from
gvs-factory's `docs/adopt.md`. If the plugin isn't installed, stop and say so. Don't work around the
factory's gates.

The repo's factory profile is `.factory/`:
- standards in `.factory/knowledge/`, with Gold Valley's shared standards in `.factory/knowledge/shared/`;
- settings in `.factory/config.yaml` and `.factory/merge-policy.yaml`.

Change standards and settings only through `/factory-update`. Pull requests target `test`; only the
human merges `test` into `main`.
```
