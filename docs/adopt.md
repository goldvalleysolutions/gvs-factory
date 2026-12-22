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

- **Gate commands:** the repo's own checks, which `standards/ci-minutes.md` asks you to run locally. For a bot, that's typically `make lint`, `make test`, `make audit`, `make secrets`, `make smoke` and the Playwright suite as `commands.e2e`. The gate runs them on the exact commit and writes the table that the pull request carries. `scripts/verify-local.sh` is still here for work done outside the factory.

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
