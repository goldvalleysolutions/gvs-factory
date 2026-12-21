# Stage 7: Ship

Goal: hand over something that can merge with confidence, merge it when the policy allows, and ask one precise question when it doesn't.

1. Finish `explainer.md`: one sentence, what changed, why this approach, what users will notice, how to check it by hand (numbered, concrete), anything left open.
2. Finish `run-report.md`: per-stage minutes and spend, checks, findings, lessons.
3. Run `gate <id> --sync`. It merges the base branch into the work branch and reruns every check, since other work may have merged since the build. On exit 12, go back to build with the gate file.
4. Push the branch and open a PR when `pipeline.pr` is true. The PR body is the explainer plus a link to the spec. Never push to the base branch. Record it with `pr <id> <url>`.
5. Run `decide <id>`. It checks `merge-policy.yaml` mechanically (tier, surfaces, escalated paths, synced gate, review counts, failed tests, spend) and writes `policy-check.md`.
6. Unless the mode is `off`, dispatch the `approver` agent (model size `models.approver`) with the work-item path. It writes `decision.md`: `APPROVE` or `ESCALATE`.
7. Then:
   - Mode `auto`, rules PASS and decision APPROVE: `merge <id>`. It checks everything again and merges through the git provider (GitHub with `gh`, Bitbucket with its API). On any refusal, treat it as an escalation.
   - Otherwise ask the human with `ask <id> "<the exact decision>" --choices "<a>|<b>|<c>"`, taken from **For the human** in `decision.md` and the reasons in `policy-check.md`. In `advise` mode with everything passing, ask simply: "Merge PR <n>?" with choices "Merge" and "Not yet". The engine exits 10; the host relays it.
   - When the human answers yes to merging (by form, chat or a ticket comment you were told to watch), record it with `answer`, then run `merge <id> --human`. The engine merges only with an answer recorded after the latest `decide`, and still needs a synced gate. Any other answer: act on it (another build round, `reject`, or leave the PR for them).
8. Update the source: comment on the Trello card with the PR link, the explainer summary and any open question, and move it to the review list; or update the Obsidian board; or reply in chat.
9. Lessons: anything the run taught about this project goes in `work/knowledge-proposals.md` for `/factory-update`.
10. `done <id> --pr <url>` once merged (by the factory or the human), or once the human has the PR.

Deploying is separate: `/factory-ship <id> --env <name>`.

**Done when** the PR is merged or waits on the human with one clear question, the explainer is final, and the engine shows done or waiting.
