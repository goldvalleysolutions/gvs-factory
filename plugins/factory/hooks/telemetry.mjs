#!/usr/bin/env node
// PostToolUse hook: records which skills and agents ran, so /factory-update can see what's used.
// Writes only when the project has a .factory/ profile. Never blocks.
//
// Supported payload shapes:
//   Claude Code PostToolUse: { tool_name, tool_input: { skill?, command?, subagent_type? }, session_id, cwd }
//   Grok Build postToolUse:  { tool_name, tool_input: { ... }, conversation_id, cwd }
import { telemetry } from "../scripts/factory.mjs";

let input = "";
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  try {
    const e = JSON.parse(input);
    const ti = e.tool_input ?? {};
    // Claude Code uses session_id; Grok Build uses conversation_id
    const session = e.session_id ?? e.conversation_id;
    telemetry(
      { type: "tool", tool: e.tool_name, skill: ti.skill ?? ti.command ?? undefined, agent: ti.subagent_type ?? undefined, session },
      e.cwd ?? process.cwd(),
    );
  } catch {
    // telemetry is best-effort
  }
  process.exit(0);
});
