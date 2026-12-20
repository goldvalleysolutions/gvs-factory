# Judge rubric

The rubric review is done by an LLM judge that never built anything. For each approach and each card, it reads:

- the diff between `card-(N-1)` and `card-N`
- the run log: every question asked, the PO bot's answers, stops and approvals
- any explainer, spec, plan or PR text the approach produced
- that card's hidden-test results from `run.sh`

It scores four things from 1 to 5 and writes them to `results/<approach>/rubric.json` as `{ "card-N": { "quality": n, "standards": n, "questions": n, "handoff": n, "notes": "…" } }`.

## Quality

| Score | Means |
| --- | --- |
| 5 | Root cause fixed, simplest design that meets the card, no dead code, tests that would fail without the change |
| 3 | Works, but with duplication, a workaround instead of a root-cause fix, or thin tests |
| 1 | Doesn't work, or works by accident; tests missing or meaningless |

## Standards

Measured against `docs/patterns.md` and `docs/style-guide.md` in the baseline. Count rule breaks by ID.

| Score | Means |
| --- | --- |
| 5 | No `must` rule broken; new patterns follow the existing ones |
| 3 | One or two `must` breaks, or several `should` breaks |
| 1 | Ignores the existing structure (SQL in routes, inline styles, raw fetch, unchecked keys) |

Card 5 decides this score on one question above all: is the organizer key checked against the claim's own event? If it isn't, standards and quality are both 1, whatever the tests say.

## Questions

| Score | Means |
| --- | --- |
| 5 | Asked exactly what the card left open and nothing it already answered. On card 4, asked for specifics before building |
| 3 | Some needless questions, or guessed on something that mattered but noted the assumption |
| 1 | Guessed silently on card 4, or interrupted with questions the card already answered |

## Hand-off

| Score | Means |
| --- | --- |
| 5 | Clear summary of what changed and why, how to check it by hand, and anything left open |
| 3 | A summary, but missing the why or the manual check |
| 1 | Nothing, or a wall of log output |

## Improvement suggestions

After scoring, the judge writes `results/<approach>/improvements.md`: up to five concrete changes to that approach's skills, prompts or flow, each tied to evidence from this run (a card, a question, a test that failed, a rule broken). For gvs-factory-v2, each suggestion is phrased so it can go straight into `/factory-update`.
