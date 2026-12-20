#!/usr/bin/env node
// PreToolUse hook: blocks destructive git and shell commands. Exit 2 tells the host to refuse the call.
import { guard } from "../scripts/factory.mjs";

let input = "";
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  let command = "";
  try {
    command = JSON.parse(input)?.tool_input?.command ?? "";
  } catch {
    process.exit(0);
  }
  const g = guard(command);
  if (g.blocked) {
    console.error(`Blocked by factory guardrails: ${g.why}. If this is really needed, ask the user to run it themselves.`);
    process.exit(2);
  }
  process.exit(0);
});
