---
name: factory-board
description: Opens the factory's live board - every work item as a card moving through the stages, with gate, review and merge results and what each waits on.
disable-model-invocation: true
argument-hint: "[--port N]"
---

# Board

1. Run `node <plugin-root>/scripts/factory.mjs board` (plugin root: two folders above this skill's base directory) in the background, adding `--port N` if one was given. It serves a read-only page on `http://127.0.0.1:4870/` and keeps running.
2. Tell the human the address. Cards update every few seconds from `board.json` in the factory's state directory, which the engine rewrites on every state change from any host. Clicking a card shows every file the item has written.
3. If the port is taken, run it again with `--port 4871`.

**Done when** the server is running and the human has the address.
