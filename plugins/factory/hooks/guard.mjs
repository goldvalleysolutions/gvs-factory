#!/usr/bin/env node
// PreToolUse / beforeShellExecution hook: blocks destructive git and shell commands.
// Exit 2 tells the host to refuse the call.
//
// Supported payload shapes:
//   Claude Code PreToolUse:          { tool_input: { command: "..." }, cwd: "..." }
//   Grok Build preToolUse (camel):   { toolInput: { command: "..." }, cwd: "..." }
//   Grok Build preToolUse (snake):   { tool_input: { command: "..." }, cwd: "..." }
//   Grok Build beforeShellExecution: { command: "...", cwd: "..." }
import { approvedMerges, guard } from "../scripts/factory.mjs";

let input = "";
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  let command = "";
  let cwd = process.cwd();
  try {
    const e = JSON.parse(input);
    // Claude Code: tool_input.command (snake_case)
    // Grok Build preToolUse: toolInput.command (camelCase) or tool_input.command
    // Grok Build beforeShellExecution: command at top level
    command = e?.tool_input?.command ?? e?.toolInput?.command ?? e?.command ?? "";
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
