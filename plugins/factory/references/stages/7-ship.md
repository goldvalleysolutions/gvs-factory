# Stage 7: Ship

Goal: hand over something that can merge with confidence, have it merged when the policy allows, and ask one precise question when it doesn't.

The factory decides and records. The harness delivers and merges with whatever tools it has (see `HARNESS.md`). When the factory runs inside an agent session, that session is the harness: it does the git and code-host steps below itself.

1. Finish `explainer.md`: one sentence, what changed, why this approach, what users will notice, how to check it by hand (numbered, concrete), anything left open.
2. Finish `run-report.md`: per-stage minutes and spend, checks, findings, lessons.
3. Bring the work up to date with the base branch (merge or rebase; resolve conflicts as a build would), then run `gate <id> --sync`. It checks the work contains the base and reruns every check, since other work may have merged since the build. When nothing changed since the last passing gate, that result stands and nothing reruns. On exit 12, go back to build with the gate file.
4. When `pipeline.pr` is true, run `deliver <id>`. It writes `delivery.json` (title, revision, branch, base, the explainer as the description, evidence files) and the handoff shows `needs: delivery`. The harness delivers it: push the branch and open the PR (GitHub, Bitbucket, GitLab) or whatever its code host takes, never to the base branch. Then record it with `delivered <id> <reference> --base <pr-base>`, where `<pr-base>` is the branch the pull request actually targets. With `pipeline.pr` false, the work stays on its branch: skip to step 8.
5. Run `decide <id>`. It checks `merge-policy.yaml` mechanically (tier, surfaces, escalated paths, synced gate, review counts, failed tests, spend) and writes `policy-check.md`.
6. Dispatch the `approver` agent (model size `models.approver`) with the work-item path only when the mode is `auto` and `policy-check.md` says `RULES: PASS`. It writes `decision.md`: `APPROVE` or `ESCALATE`. Otherwise the human decides anyway: skip the approver and build the question from `policy-check.md` and `review.md`.
7. Then:
   - Mode `auto`, rules PASS and decision APPROVE: `merge <id>`. It checks everything again and clears the merge; the handoff shows `needs: merge` with the reference and method. The harness merges it, then `merged <id>`. On any refusal, treat it as an escalation.
   - `pipeline.unattended: true`, rules PASS, recorded PR base equals `pipeline.base_branch`, the repository default branch can be confirmed, and that base is not protected (`main` / `master` / `production` / `prod`, including ref prefixes, or the repository default branch): `merge <id>` (no `--human`). It records `mergeApproved.by: unattended`. The harness merges into that base (typically `test`), then `merged <id>`. Unattended never clears a merge into a protected base, a PR that targets a different branch, or a checkout whose default branch cannot be confirmed — treat that as an escalation with a message.
   - Otherwise the human must decide. `decide` already wrote a relayable `message` onto the handoff — deliver it. Also ask with `ask <id> "<the exact decision>" --choices "<a>|<b>|<c>"`, taken from **For the human** in `decision.md` and the reasons in `policy-check.md`. In `advise` mode with everything passing, ask simply: "Merge <reference>?" with choices "Merge" and "Not yet". The engine exits 10; the harness relays the message. Never leave the item waiting on a merge without that message.
   - When the human answers yes to merging (by form, chat or a ticket comment you were told to watch), record it with `answer`, then `merge <id> --human`. The engine clears it only with an answer recorded after the latest `decide`, and only on a synced gate that still holds. The harness merges, then `merged <id>`. Any other answer: act on it (another build round, `reject`, or leave the delivery with them).
8. Update the source on the channel the request came in on: comment on the Trello card with the delivery link, the explainer summary and any open question, and move it to the review list; or update the Obsidian board; or reply in chat.
9. Leftovers: open findings, `pre-existing` and `open` test rows and follow-up ideas go in `work/backlog.md`, and in the update to the source as notes. Lessons about this project go in `work/knowledge-proposals.md`, for the next scheduled `/factory-update`. Don't offer to start any of them: the hand-off ends with what the human must decide about this item, and nothing else.
10. The item ends with `merged <id>` when it was merged (by the factory's clearance or by the human, reported by the harness), or with `done <id>` once the human has the delivery and the factory won't merge it.

## After done

The item ends at `done`. Report the result in a few lines: the delivery, what changed, and **Left open** as notes. Then stop:

- Offer no follow-up, and give no command or card text for one.
- Don't offer `/factory-update`, `/factory-feedback` or an audit.
- Deliver nothing more for this item.

New work starts only when the human asks for it in their own words: a new `/factory-card`, a ticket they mark ready, or `/factory-update`. A yes to this item's merge question is not such an ask.

Deploying is separate: `/factory-ship <id> --env <name>`.

**Done when** the delivery is merged or waits on the human with one clear question about it, the explainer is final, and the engine shows done or waiting.
