# Stage 7: Ship and learn

Goal: hand the human something they can merge with confidence, and leave the factory a little better.

1. Finish `explainer.md`: one sentence, what changed, why this approach, what users will notice, how to check it by hand (numbered, concrete), anything left open.
2. Finish `run-report.md`: per-stage minutes and spend, checks, findings, lessons.
3. Push the branch and open a PR when `pipeline.pr` is true. The PR body is the explainer plus a link to the spec. Never push to the default branch.
4. Update the source: comment on the Trello card with the PR link and explainer summary, move it to the review list; or update the Obsidian board; or reply in chat.
5. Lessons: anything the run taught about this project goes in `work/knowledge-proposals.md` for `/factory-update`.
6. `done <id> --pr <url>`.

Deploying is separate: `/factory-ship <id> --env <name>`.

**Done when** the PR (or local branch) exists, the explainer is final and the engine shows done.
