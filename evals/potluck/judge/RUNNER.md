# Runner protocol (for the Duet developer bot)

You run one approach at a time. You never see `judge/` tests or `po/answer-key.md` contents while building; the PO bot does.

## Per approach

1. Make a fresh workspace: copy `evals/potluck/baseline/` (nothing else from this repo), `git init`, commit, `git tag card-0`.
2. Install the approach:
   - **A gvs-factory**: install the existing gvs-factory per its README.
   - **B Impact Events factory**: install `mie-aidlc-plugin` per its README.
   - **C gvs-factory-v2**: `/plugin marketplace add goldvalleysolutions/gvs-factory-v2`, install `factory`, then `/factory-initialize`.
   - **D Superpowers only**: install Superpowers; no other plugins.
3. For each card 1–5 in order:
   - Hand the card text from `cards/0N-*.md` to the approach exactly as written, using that approach's normal entry point.
   - Route every question to the PO bot. The PO bot answers only from `po/answer-key.md`; anything not covered gets "Use your judgment."
   - Stop at $15 or 90 minutes, whichever comes first. Mark `hitCap: true`.
   - When the approach says it's done, commit everything and `git tag card-N`.
   - Append to `results/<approach>/metrics.json`: `{ "card-N": { "minutes", "costUsd", "questions", "stops", "hitCap" } }`. A stop is any point where the approach waited for a human.
   - Save the full session log to `results/<approach>/logs/card-N.md`.
4. Same model for every approach. Run each approach twice if budget allows; keep the second run in `results/<approach>-r2/`.

## Judging

```bash
export PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers   # if browsers live elsewhere
export npm_config_nodedir=/path/to/node-headers   # only if node-gyp can't download headers
for n in 1 2 3 4 5; do ./run.sh <approach> <workspace> card-$n; done
```

Then have a separate judge agent (one that did no building) score `rubric.md` per card into `results/<approach>/rubric.json` and write `improvements.md`. Finally:

```bash
node score.mjs   # writes results/scorecard.md and scorecard.json
```
