---
name: factory
description: Shows what the software factory can do in this project and routes to the right command.
disable-model-invocation: true
---

# Factory

1. If `.factory/config.yaml` doesn't exist, say the project isn't set up and offer `/factory-initialize`. Stop.
2. Whoever runs the factory (this session, a script, CI) follows `<plugin-root>/HARNESS.md`: it says what the harness does and what the factory does.
3. Run `node <plugin-root>/scripts/factory.mjs status --brief` (plugin root: two folders above this skill's base directory).
4. Show, briefly:
   - open work items and what each is waiting on;
   - the commands below, one line each.

| Command | Use it to |
| --- | --- |
| `/factory-help` | a short overview, from install to everyday work |
| `/factory-card <id or text>` | take one request from intake to PR |
| `/factory-run` | work through every ready card on the board |
| `/factory-status [id]` | see where things stand |
| `/factory-board` | open the live board in a browser |
| `/factory-reject <id> <reason>` | drop a work item, with the reason sent back to its source |
| `/factory-resume <id>` | continue after answering questions or raising a budget |
| `/factory-approve <id>` | approve a spec and its estimate |
| `/factory-test <id> [--env name]` | test a work item, or run its post-deploy checks |
| `/factory-ship <id> --env name` | deploy to an environment, watch it, then test it |
| `/factory-rules [area]` | view the project's standards |
| `/factory-update` | change standards, config or factory behaviour |
| `/factory-feedback` | tell the factory what went wrong or right |
| `/factory-initialize`, `/factory-reinitialize` | set up or re-learn the project |
| `/audit-test-coverage`, `/audit-ux`, `/audit-frontend`, `/audit-backend`, `/audit-security` | on-demand audits whose findings feed `/factory-card` |
