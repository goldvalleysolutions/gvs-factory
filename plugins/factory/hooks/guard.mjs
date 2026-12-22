#!/usr/bin/env node
// PreToolUse hook: blocks destructive git and shell commands. Exit 2 tells the host to refuse the call.
import { approvedMerges, guard } from "../scripts/factory.mjs";

let input = "";
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  let command = "";
  let cwd = process.cwd();
  try {
    const e = JSON.parse(input);
    command = e?.tool_input?.command ?? "";
    cwd = e?.cwd ?? cwd;
  } catch {
    process.exit(0);
  }
  // A merge the engine has cleared (`merge <id>`) is the harness's to run; anything else stays blocked.
  const g = guard(command, { approvedMerges: approvedMerges(cwd) });
  if (g.blocked) {
    console.error(`Blocked by factory guardrails: ${g.why}. If this is really needed, ask the user to run it themselves.`);
    process.exit(2);
  }
  process.exit(0);
});
