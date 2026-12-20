#!/usr/bin/env node
// gvs-factory-v2 engine. No dependencies; Node 20+.
// Every stage skill and every host talks to the factory through this script, so
// state, status, questions, budget and telemetry look the same everywhere.
//
//   node factory.mjs <command> [args]
//
// Commands
//   init-profile [--force]                 create .factory/ from templates (keeps existing files)
//   new <id> <title> [--tier N] [--source S]  start a work item in .factory/work/<id>/
//   stage <id> <stage> [--note text]       move a work item to a stage
//   status [<id>] [--json]                 print status (one item or all open items)
//   ask <id> <question> [--choices a|b|c]  record a question; status becomes waiting (exit 10)
//   answer <id> <qid> <answer>             record an answer; status becomes running
//   approve <id>                           approve the spec (and its budget)
//   spend <id> <usd> [--minutes N]         add spend; warns at 100%, stops at 150% (exit 11)
//   raise <id> <usd> <reason>              raise the budget estimate (recorded; the spec gets an amendment)
//   done <id> [--pr url]                   mark shipped/done
//   fail <id> <reason>                     mark failed (exit 1)
//   guard <command-string>                 exit 2 if a shell command is blocked by the git guardrails
//   telemetry <event-json>                 append one event to .factory/telemetry/events.jsonl
//
// Exit codes (the host contract): 0 ok, 10 waiting on a human, 11 budget stop, 20 approval needed, 1 failure.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const STAGES = ["intake", "readiness", "spec", "approval", "build", "test", "review", "ship", "done"];
export const EXIT = { ok: 0, waiting: 10, budget: 11, approval: 20, failed: 1 };
const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function factoryDir(cwd = process.cwd()) {
  return path.join(cwd, ".factory");
}

function workDir(id, cwd) {
  if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error(`Bad work id: ${id}`);
  return path.join(factoryDir(cwd), "work", id);
}

function now() {
  return new Date().toISOString();
}

export function readState(id, cwd) {
  const file = path.join(workDir(id, cwd), "status.json");
  if (!fs.existsSync(file)) throw new Error(`No work item ${id}`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeState(state, cwd) {
  state.updatedAt = now();
  const dir = workDir(state.id, cwd);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, "status.json.tmp");
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n");
  fs.renameSync(tmp, path.join(dir, "status.json"));
  telemetry({ type: "state", id: state.id, stage: state.stage, status: state.status }, cwd);
  return state;
}

export function telemetry(event, cwd) {
  const dir = path.join(factoryDir(cwd), "telemetry");
  if (!fs.existsSync(factoryDir(cwd))) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, "events.jsonl"), JSON.stringify({ at: now(), ...event }) + "\n");
}

function copyTree(src, dest, force) {
  let written = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(d, { recursive: true });
      written += copyTree(s, d, force);
    } else if (force || !fs.existsSync(d)) {
      fs.copyFileSync(s, d);
      written++;
    }
  }
  return written;
}

export function initProfile({ force = false } = {}, cwd) {
  const dest = factoryDir(cwd);
  fs.mkdirSync(dest, { recursive: true });
  const written = copyTree(path.join(PLUGIN_ROOT, "templates", "profile"), dest, force);
  for (const d of ["work", "audits", "overrides", "telemetry"]) fs.mkdirSync(path.join(dest, d), { recursive: true });
  return { dir: dest, written };
}

function readConfigBudget(tier, cwd) {
  // Tiny reader for the `budget:` block of config.yaml (tierN: usd). Avoids a YAML dependency.
  const file = path.join(factoryDir(cwd), "config.yaml");
  const defaults = { 0: 1, 1: 4, 2: 12, 3: 30 };
  if (!fs.existsSync(file)) return defaults[tier];
  const m = fs.readFileSync(file, "utf8").match(new RegExp(`^\\s*tier${tier}:\\s*([0-9.]+)`, "m"));
  return m ? Number(m[1]) : defaults[tier];
}

export function newItem(id, title, { tier = 1, source = "chat" } = {}, cwd) {
  const dir = workDir(id, cwd);
  if (fs.existsSync(path.join(dir, "status.json"))) throw new Error(`Work item ${id} already exists`);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ["spec.md", "explainer.md", "test-plan.md", "run-report.md"]) {
    const tpl = path.join(PLUGIN_ROOT, "templates", "work", f);
    if (fs.existsSync(tpl))
      fs.writeFileSync(path.join(dir, f), fs.readFileSync(tpl, "utf8").replaceAll("{{id}}", id).replaceAll("{{title}}", title));
  }
  fs.writeFileSync(path.join(dir, "questions.md"), `# Questions for ${id}\n`);
  fs.writeFileSync(path.join(dir, "answers.md"), `# Answers for ${id}\n`);
  return writeState(
    {
      id,
      title,
      source,
      tier: Number(tier),
      stage: "intake",
      status: "running",
      approved: false,
      budget: { estimateUsd: readConfigBudget(Number(tier), cwd), spentUsd: 0, minutes: 0, warned: false },
      questions: [],
      history: [{ at: now(), stage: "intake" }],
      createdAt: now(),
    },
    cwd,
  );
}

export function setStage(id, stage, { note } = {}, cwd) {
  if (!STAGES.includes(stage)) throw new Error(`Unknown stage ${stage}. Stages: ${STAGES.join(", ")}`);
  const s = readState(id, cwd);
  const from = STAGES.indexOf(s.stage);
  const to = STAGES.indexOf(stage);
  if (to > STAGES.indexOf("approval") && !s.approved) {
    s.stage = "approval";
    s.status = "waiting-approval";
    writeState(s, cwd);
    return { state: s, code: EXIT.approval };
  }
  // Going back is allowed (review sends work back to build); skipping forward past more than one stage is not.
  if (to > from + 1 && !(s.stage === "spec" && stage === "build")) {
    throw new Error(`Can't jump from ${s.stage} to ${stage}`);
  }
  s.stage = stage;
  s.status = stage === "done" ? "done" : "running";
  s.history.push({ at: now(), stage, ...(note ? { note } : {}) });
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function ask(id, question, { choices } = {}, cwd) {
  const s = readState(id, cwd);
  const qid = `Q${s.questions.length + 1}`;
  s.questions.push({ id: qid, question, choices: choices ?? [], askedAt: now(), answer: null });
  s.status = "waiting";
  const opts = choices?.length ? `\n\nChoices:\n${choices.map((c, i) => `${i + 1}. ${c}`).join("\n")}\n- Or write your own answer.` : "";
  fs.appendFileSync(path.join(workDir(id, cwd), "questions.md"), `\n## ${qid}\n\n${question}${opts}\n`);
  writeState(s, cwd);
  return { state: s, qid, code: EXIT.waiting };
}

export function answer(id, qid, text, cwd) {
  const s = readState(id, cwd);
  const q = s.questions.find((x) => x.id === qid);
  if (!q) throw new Error(`No question ${qid}`);
  q.answer = text;
  q.answeredAt = now();
  fs.appendFileSync(path.join(workDir(id, cwd), "answers.md"), `\n## ${qid}\n\n${text}\n`);
  if (s.questions.every((x) => x.answer !== null) && s.status === "waiting") s.status = "running";
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function approve(id, cwd) {
  const s = readState(id, cwd);
  s.approved = true;
  s.approvedAt = now();
  if (s.stage === "approval") {
    s.stage = "build";
    s.history.push({ at: now(), stage: "build", note: "approved" });
  }
  s.status = "running";
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function spend(id, usd, { minutes = 0 } = {}, cwd) {
  const s = readState(id, cwd);
  s.budget.spentUsd = Math.round((s.budget.spentUsd + Number(usd)) * 100) / 100;
  s.budget.minutes += Number(minutes);
  const ratio = s.budget.spentUsd / s.budget.estimateUsd;
  let code = EXIT.ok;
  let message = null;
  if (ratio >= 1.5) {
    s.status = "budget-stop";
    code = EXIT.budget;
    message = `Stopped: spent $${s.budget.spentUsd} of a $${s.budget.estimateUsd} estimate (150% cap).`;
  } else if (ratio >= 1 && !s.budget.warned) {
    s.budget.warned = true;
    message = `Warning: spend has reached the $${s.budget.estimateUsd} estimate.`;
  }
  writeState(s, cwd);
  return { state: s, code, message };
}

export function raise(id, usd, reason, cwd) {
  const s = readState(id, cwd);
  s.budget.history = [...(s.budget.history ?? []), { at: now(), from: s.budget.estimateUsd, to: Number(usd), reason }];
  s.budget.estimateUsd = Number(usd);
  s.budget.warned = false;
  if (s.status === "budget-stop") s.status = "running";
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function done(id, { pr } = {}, cwd) {
  const s = readState(id, cwd);
  s.stage = "done";
  s.status = "done";
  if (pr) s.pr = pr;
  s.history.push({ at: now(), stage: "done" });
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function fail(id, reason, cwd) {
  const s = readState(id, cwd);
  s.status = "failed";
  s.failure = reason;
  writeState(s, cwd);
  return { state: s, code: EXIT.failed };
}

export function listItems(cwd) {
  const dir = path.join(factoryDir(cwd), "work");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((d) => fs.existsSync(path.join(dir, d, "status.json")))
    .map((d) => readState(d, cwd));
}

export function formatStatus(s) {
  const b = s.budget;
  const open = s.questions.filter((q) => q.answer === null).map((q) => q.id);
  return [
    `${s.id} · ${s.title}`,
    `  stage ${s.stage} · ${s.status} · tier ${s.tier}${s.approved ? " · approved" : ""}`,
    `  budget $${b.spentUsd} of $${b.estimateUsd} · ${b.minutes} min`,
    ...(open.length ? [`  waiting on ${open.join(", ")} (see questions.md)`] : []),
    ...(s.pr ? [`  PR ${s.pr}`] : []),
  ].join("\n");
}

// Git guardrails. Blocks commands that rewrite or discard history, or push to protected branches.
const BLOCKED = [
  [/\bgit\s+push\b.*\s(--force|-f)(\s|$)/, "force push"],
  [/\bgit\s+push\b.*\s--force-with-lease/, "force push"],
  [/\bgit\s+push\b(?:\s+\S+)?\s+(?:\S+:)?(main|master|production|prod)(\s|$)/, "push to a protected branch"],
  [/\bgit\s+reset\s+--hard\b/, "reset --hard"],
  [/\bgit\s+clean\s+-[a-z]*f/, "git clean -f"],
  [/\bgit\s+branch\s+-D\b/, "branch -D"],
  [/\bgit\s+checkout\s+--\s+\./, "discard all changes"],
  [/\bgit\s+restore\s+(--staged\s+)?\.(\s|$)/, "discard all changes"],
  [/\brm\s+-rf?\s+(\/|~|\.git)(\s|$|\/)/, "dangerous rm"],
];

export function guard(command) {
  for (const [re, why] of BLOCKED) if (re.test(command)) return { blocked: true, why };
  return { blocked: false };
}

function parseFlags(args) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) {
      const key = args[i].slice(2);
      const next = args[i + 1];
      if (next === undefined || next.startsWith("--")) flags[key] = true;
      else flags[key] = args[++i];
    } else rest.push(args[i]);
  }
  return { flags, rest };
}

function main(argv) {
  const [cmd, ...args] = argv;
  const { flags, rest } = parseFlags(args);
  const out = (r) => {
    if (flags.json) console.log(JSON.stringify(r.state ?? r, null, 2));
    else if (r.state) console.log(formatStatus(r.state));
    if (r.message) console.error(r.message);
    return r.code ?? 0;
  };
  switch (cmd) {
    case "init-profile": {
      const r = initProfile({ force: !!flags.force });
      console.log(`Profile at ${r.dir} (${r.written} files written)`);
      return 0;
    }
    case "new":
      return out({ state: newItem(rest[0], rest.slice(1).join(" "), { tier: flags.tier ?? 1, source: flags.source ?? "chat" }), code: 0 });
    case "stage":
      return out(setStage(rest[0], rest[1], { note: flags.note }));
    case "status": {
      const items = rest[0] ? [readState(rest[0])] : listItems().filter((s) => s.status !== "done");
      if (flags.json) console.log(JSON.stringify(items, null, 2));
      else console.log(items.length ? items.map(formatStatus).join("\n\n") : "No open work items.");
      return 0;
    }
    case "ask":
      return out(ask(rest[0], rest.slice(1).join(" "), { choices: flags.choices ? String(flags.choices).split("|") : [] }));
    case "answer":
      return out(answer(rest[0], rest[1], rest.slice(2).join(" ")));
    case "approve":
      return out(approve(rest[0]));
    case "spend":
      return out(spend(rest[0], rest[1], { minutes: flags.minutes ?? 0 }));
    case "raise":
      return out(raise(rest[0], rest[1], rest.slice(2).join(" ")));
    case "done":
      return out(done(rest[0], { pr: flags.pr }));
    case "fail":
      return out(fail(rest[0], rest.slice(1).join(" ")));
    case "guard": {
      const g = guard(args.join(" "));
      if (g.blocked) {
        console.error(`Blocked by factory guardrails: ${g.why}. Ask the user to run it themselves if it's really needed.`);
        return 2;
      }
      return 0;
    }
    case "telemetry":
      telemetry(JSON.parse(rest.join(" ")));
      return 0;
    default:
      console.error(`Usage: factory.mjs <init-profile|new|stage|status|ask|answer|approve|spend|raise|done|fail|guard|telemetry> ...`);
      return 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
