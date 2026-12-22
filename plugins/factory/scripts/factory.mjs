#!/usr/bin/env node
// gvs-factory-v2 engine. No dependencies; Node 20+.
// Every stage skill and every host talks to the factory through this script, so
// state, status, questions, budget, gates and telemetry look the same everywhere.
// Moves are checked against evidence on disk and in git: an agent's word alone
// never moves a work item forward.
//
//   node factory.mjs <command> [args]
//
// Commands
//   init-profile [--force]                 create .factory/ from templates (keeps existing files)
//   new <id> <title> [--tier N] [--source S]  start a work item in .factory/work/<id>/
//   stage <id> <stage> [--note text]       move a work item to a stage (refused without evidence)
//   status [<id>] [--json] [--brief]       print status (one item or all open items)
//   ask <id> <question> [--choices a|b|c]  record a question; status becomes waiting (exit 10)
//   answer <id> <qid> <answer>             record an answer; status becomes running
//   approve <id>                           approve the spec (and its budget)
//   spend <id> <usd> [--minutes N]         add spend; warns at 100%, stops at 150% (exit 11)
//   raise <id> <usd> <reason>              raise the budget estimate (recorded; the spec gets an amendment)
//   gate <id> [--sync]                     run the project's checks from the base branch's config (exit 12 on fail)
//   pr <id> <url>                          record the work item's pull request
//   decide <id>                            check the merge policy mechanically; writes policy-check.md
//   merge <id> [--human]                   merge the PR: in auto mode when policy, approver and a synced gate agree;
//                                          with --human on the human's recorded yes (advise or auto mode)
//   reject <id> <reason>                   end a work item as rejected
//   done <id> [--pr url]                   mark shipped/done
//   fail <id> <reason>                     mark failed (exit 1)
//   board [--port N]                       serve the dashboard on http://127.0.0.1:N (default 4870)
//   guard <command-string>                 exit 2 if a shell command is blocked by the git guardrails
//   telemetry <event-json>                 append one event to .factory/telemetry/events.jsonl
//
// Exit codes (the host contract): 0 ok, 10 waiting on a human, 11 budget stop,
// 12 gate failed (back to build), 20 approval needed, 1 failure or refused move.

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const STAGES = ["intake", "readiness", "spec", "approval", "build", "test", "review", "ship", "done"];
export const EXIT = { ok: 0, waiting: 10, budget: 11, gate: 12, approval: 20, failed: 1 };
const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORK_PREFIX = ".factory/work/";
// Files the engine itself writes; they never invalidate a gate or count as a code change.
const isFactoryRecord = (f) => f.startsWith(WORK_PREFIX) || f.startsWith(".factory/telemetry/") || f === ".factory/board.json";
const DEFAULT_PROTECTED = [".factory/config.yaml", ".factory/merge-policy.yaml", ".factory/knowledge/**"];
const COMMAND_ORDER = ["install", "lint", "typecheck", "test", "e2e", "build", "audit", "secrets"];

export class Refused extends Error {}
const refuse = (msg) => {
  throw new Refused(msg);
};

export function factoryDir(cwd = process.cwd()) {
  return path.join(cwd, ".factory");
}

export function workDir(id, cwd) {
  if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error(`Bad work id: ${id}`);
  return path.join(factoryDir(cwd), "work", id);
}

function now() {
  return new Date().toISOString();
}

// ---- A small YAML reader -----------------------------------------------------
// Enough for the factory's own files: nested maps by indentation, scalars,
// inline lists [a, b], block lists (- item) and comments. No dependency.

function scalar(v) {
  v = v.trim();
  if (v === "") return "";
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  if (v.startsWith("[") && v.endsWith("]"))
    return v
      .slice(1, -1)
      .split(",")
      .map((x) => scalar(x))
      .filter((x) => x !== "");
  if (v === "true") return true;
  if (v === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

function stripComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === q) q = null;
    } else if (c === '"' || c === "'") q = c;
    else if (c === "#" && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

export function parseYaml(text) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((raw) => stripComment(raw).replace(/\s+$/, ""))
    .filter((l) => l.trim())
    .map((l) => ({ indent: l.length - l.trimStart().length, body: l.trim() }));
  const block = (i, indent) => {
    if (lines[i]?.body.startsWith("-")) {
      const arr = [];
      while (i < lines.length && lines[i].indent >= indent) {
        if (lines[i].indent > indent || !lines[i].body.startsWith("-")) {
          i++;
          continue;
        }
        const item = lines[i].body.slice(1).trim();
        const km = item.match(/^([A-Za-z_][\w.-]*):(.*)$/);
        if (!km) {
          arr.push(scalar(item));
          i++;
          continue;
        }
        // "- key: value" starts a map; deeper lines below it belong to the same map.
        const obj = { [km[1]]: scalar(km[2]) };
        const next = lines[i + 1];
        i++;
        if (next && next.indent > indent && !next.body.startsWith("-")) {
          const [more, j] = block(i, next.indent);
          Object.assign(obj, more);
          i = j;
        }
        arr.push(obj);
      }
      return [arr, i];
    }
    const obj = {};
    while (i < lines.length && lines[i].indent >= indent) {
      if (lines[i].indent > indent) {
        i++;
        continue;
      }
      const m = lines[i].body.match(/^([^:]+):(.*)$/);
      if (!m) {
        i++;
        continue;
      }
      const key = m[1].trim();
      const next = lines[i + 1];
      if (m[2].trim() !== "") {
        obj[key] = scalar(m[2]);
        i++;
      } else if (next && (next.indent > indent || (next.indent === indent && next.body.startsWith("-")))) {
        const [v, j] = block(i + 1, next.indent);
        obj[key] = v;
        i = j;
      } else {
        obj[key] = {};
        i++;
      }
    }
    return [obj, i];
  };
  return lines.length ? block(0, lines[0].indent)[0] : {};
}

// ---- Config --------------------------------------------------------------------

export function readConfig(cwd) {
  const file = path.join(factoryDir(cwd), "config.yaml");
  if (!fs.existsSync(file)) return {};
  return parseYaml(fs.readFileSync(file, "utf8"));
}

export function readPolicy(cwd) {
  const file = path.join(factoryDir(cwd), "merge-policy.yaml");
  const defaults = {
    mode: "advise",
    auto_merge_max_tier: 1,
    merge_method: "squash",
    escalate_surfaces: ["security", "payments", "data", "infra"],
    escalate_paths: [],
    escalate_over_estimate: true,
  };
  if (!fs.existsSync(file)) return defaults;
  return { ...defaults, ...parseYaml(fs.readFileSync(file, "utf8")) };
}

function readConfigBudget(tier, cwd) {
  const defaults = { 0: 1, 1: 4, 2: 12, 3: 30 };
  const v = readConfig(cwd)?.budget?.[`tier${tier}`];
  return typeof v === "number" ? v : defaults[tier];
}

// ---- State ---------------------------------------------------------------------

export function readState(id, cwd) {
  const file = path.join(workDir(id, cwd), "status.json");
  if (!fs.existsSync(file)) throw new Error(`No work item ${id}`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function atomicWrite(file, text) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function writeState(state, cwd) {
  state.updatedAt = now();
  const dir = workDir(state.id, cwd);
  fs.mkdirSync(dir, { recursive: true });
  atomicWrite(path.join(dir, "status.json"), JSON.stringify(state, null, 2) + "\n");
  telemetry({ type: "state", id: state.id, stage: state.stage, status: state.status }, cwd);
  writeBoard(cwd);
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

// ---- Work files ------------------------------------------------------------------

// Header lines are "KEY: value" lines at the top of a file, before the first blank line or heading.
export function header(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim() || line.startsWith("#")) break;
    const m = line.match(/^([A-Z][A-Z_-]*):\s*(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

function list(v) {
  return String(v ?? "")
    .split(/[,\s]+/)
    .map((x) => x.trim().toLowerCase())
    .filter((x) => x && x !== "none");
}

// Result values a test row can carry. Only `fail` sends work back; `pre-existing` (also broken on the
// base branch) and `open` (a non-blocking edge-case failure) go to the delivery notes and the backlog.
export const TEST_RESULTS = ["pass", "fail", "pre-existing", "open"];

function tableRows(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l))
    .map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
}

export function testRows(file) {
  return tableRows(file)
    .map((cells) => cells.map((c) => c.toLowerCase()))
    .filter((cells) => cells.some((c) => TEST_RESULTS.includes(c)));
}

// IDs (first cell) of test rows marked fail.
function failedRowIds(file) {
  return tableRows(file)
    .filter((cells) => cells.slice(1).some((c) => c.toLowerCase() === "fail"))
    .map((cells) => cells[0]);
}

// IDs (first cell) of review findings with critical or high severity.
function blockingFindingIds(file) {
  return tableRows(file)
    .filter((cells) => cells.slice(1).some((c) => ["critical", "high"].includes(c.toLowerCase())))
    .map((cells) => cells[0]);
}

// ---- Git -------------------------------------------------------------------------

function git(cwd, ...args) {
  const r = spawnSync("git", args, { cwd: cwd ?? process.cwd(), encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
}

function isGitRepo(cwd) {
  return git(cwd, "rev-parse", "--is-inside-work-tree").out === "true";
}

function revision(cwd) {
  return isGitRepo(cwd) ? git(cwd, "rev-parse", "HEAD").out : null;
}

function baseRef(cwd) {
  const base = readConfig(cwd)?.pipeline?.base_branch || "main";
  return git(cwd, "rev-parse", "--verify", "--quiet", `origin/${base}`).ok ? `origin/${base}` : base;
}

function changedFiles(cwd, from, to = "HEAD") {
  const r = git(cwd, "diff", "--name-only", `${from}...${to}`);
  return r.ok ? r.out.split("\n").filter(Boolean) : [];
}

function globToRegex(glob) {
  const esc = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "\u0000")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]");
  return new RegExp(`^${esc.replace(/\u0000/g, ".*")}$`);
}

export function matches(file, globs) {
  return (globs ?? []).some((g) => globToRegex(String(g)).test(file));
}

// The gate's verdict still holds if nothing but work-item files changed since it ran.
function gateHolds(state, cwd) {
  const g = state.gate;
  if (!g || g.result !== "PASS") return false;
  if (!isGitRepo(cwd)) return false;
  const head = git(cwd, "rev-parse", "HEAD").out;
  if (head === g.commit) return true;
  const r = git(cwd, "diff", "--name-only", g.commit, head);
  return r.ok && r.out.split("\n").filter(Boolean).every(isFactoryRecord);
}

// ---- Lifecycle -------------------------------------------------------------------

export function newItem(id, title, { tier = 1, source = "chat" } = {}, cwd) {
  const dir = workDir(id, cwd);
  if (fs.existsSync(path.join(dir, "status.json"))) throw new Error(`Work item ${id} already exists`);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ["request.md", "spec.md", "explainer.md", "test-plan.md", "run-report.md"]) {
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
      surfaces: [],
      stage: "intake",
      status: "running",
      approved: false,
      round: 0,
      gate: null,
      budget: { estimateUsd: readConfigBudget(Number(tier), cwd), spentUsd: 0, minutes: 0, warned: false },
      questions: [],
      history: [{ at: now(), stage: "intake" }],
      createdAt: now(),
    },
    cwd,
  );
}

// What has to be true on disk before a work item may enter each stage.
function checkEvidence(s, stage, cwd) {
  const dir = workDir(s.id, cwd);
  const from = s.stage;
  if (from === "intake" && stage === "readiness") {
    const h = header(path.join(dir, "request.md"));
    if (h.DECISION === "REJECT") refuse(`request.md says DECISION: REJECT; use \`reject ${s.id} <reason>\``);
    if (h.DECISION !== "ACCEPT" && h.DECISION !== "NEEDS-INFO")
      refuse(`request.md needs a header line DECISION: ACCEPT, NEEDS-INFO or REJECT (found ${h.DECISION || "none"})`);
    if (/^[0-3]$/.test(h.TIER ?? "")) s.tier = Number(h.TIER);
    s.surfaces = list(h.SURFACES);
    s.budget.estimateUsd = Math.max(s.budget.estimateUsd, readConfigBudget(s.tier, cwd));
  }
  if (from === "build" && stage === "test") {
    if (!gateHolds(s, cwd)) refuse(`no passing gate for the current commit; run \`gate ${s.id}\` and fix what fails`);
  }
  if (from === "test" && stage === "review") {
    const rows = testRows(path.join(dir, "test-results.md"));
    if (!rows.length) refuse("test-results.md has no rows marked pass or fail");
    const failed = rows.filter((r) => r.includes("fail")).length;
    if (failed) refuse(`${failed} test row(s) failed; send the item back to build`);
  }
  if (from === "review" && stage === "ship") {
    const h = header(path.join(dir, "review.md"));
    if (!("CRITICAL" in h) || !("HIGH" in h)) refuse("review.md needs header lines CRITICAL: n and HIGH: n");
    if (Number(h.CRITICAL) || Number(h.HIGH)) refuse(`review has ${h.CRITICAL} critical and ${h.HIGH} high findings open`);
    if (!gateHolds(s, cwd)) refuse(`the gate no longer matches the code; run \`gate ${s.id}\` again`);
  }
}

// What a send-back to build is for: failed test rows, critical or high findings, or a failed gate.
function reworkReason(s, cwd) {
  const dir = workDir(s.id, cwd);
  return {
    items: s.stage === "test" || s.stage === "ship" ? failedRowIds(path.join(dir, "test-results.md")) : [],
    findings: s.stage === "review" || s.stage === "ship" ? blockingFindingIds(path.join(dir, "review.md")) : [],
    gate: s.gate?.result === "FAIL" ? s.gate.failedAt ?? "gate" : null,
  };
}

// The scope of the current round. Round 1 covers everything; a rework round covers what sent it back
// plus the files the rework has changed since it started.
export function scope(id, cwd) {
  const s = readState(id, cwd);
  if (!s.rework || s.rework.round !== s.round) return { id, round: s.round ?? 0, full: true, items: [], findings: [], gate: null, changed: [] };
  const r = s.rework;
  let changed = [];
  if (r.from && isGitRepo(cwd)) {
    const d = git(cwd, "diff", "--name-only", r.from, "HEAD");
    const u = git(cwd, "ls-files", "--others", "--exclude-standard");
    changed = [...new Set([...d.out.split("\n"), ...u.out.split("\n")])].filter((f) => f && !isFactoryRecord(f));
  }
  return { id, round: s.round, full: false, from: r.from, items: r.items, findings: r.findings, gate: r.gate, granted: r.granted, changed };
}

export function formatScope(sc) {
  if (sc.full) return `${sc.id} · round ${sc.round} · full scope: test every row and review the whole change`;
  return [
    `${sc.id} · rework round ${sc.round} (from ${String(sc.from ?? "?").slice(0, 7)})${sc.granted ? " · granted by the human" : ""}`,
    `  failed rows to rerun: ${sc.items.join(", ") || "none"}`,
    `  findings to close: ${sc.findings.join(", ") || "none"}`,
    ...(sc.gate ? [`  gate check to fix: ${sc.gate}`] : []),
    `  files the rework changed: ${sc.changed.join(", ") || "none yet"}`,
    "  Rerun the failed rows and every row covering a changed file; carry the rest over. Review only the rework's diff.",
  ].join("\n");
}

export function setStage(id, stage, { note } = {}, cwd) {
  if (!STAGES.includes(stage)) throw new Error(`Unknown stage ${stage}. Stages: ${STAGES.join(", ")}`);
  if (stage === "done") refuse(`use \`done ${id}\` to finish a work item`);
  const s = readState(id, cwd);
  if (["done", "rejected", "failed"].includes(s.status)) refuse(`${id} is ${s.status}`);
  const from = STAGES.indexOf(s.stage);
  const to = STAGES.indexOf(stage);
  if (to > STAGES.indexOf("approval") && !s.approved) {
    s.stage = "approval";
    s.status = "waiting-approval";
    writeState(s, cwd);
    return { state: s, code: EXIT.approval };
  }
  if (to > from + 1 && !(s.stage === "spec" && stage === "build")) refuse(`Can't jump from ${s.stage} to ${stage}`);
  if (to < from) {
    // Going back: only test, review or ship may send work back to build, only on evidence that something
    // blocks (or a round the human granted), and that starts a rework round scoped to what failed.
    if (stage !== "build" || !["test", "review", "ship"].includes(s.stage)) refuse(`Can't go back from ${s.stage} to ${stage}`);
    const why = reworkReason(s, cwd);
    if (!why.items.length && !why.findings.length && !why.gate && !s.reworkGranted)
      refuse(
        `nothing sends ${id} back to build: no failed test row, no critical or high finding, no failed gate. ` +
          `Medium and low findings, pre-existing and open rows go in the explainer and the backlog. ` +
          `Only the human can grant a round: \`answer ${id} <qid> <text> --grant-round\``,
      );
    const limit = Number(readConfig(cwd)?.pipeline?.review_rounds ?? 3) + (s.extraRounds ?? 0);
    if (s.round >= limit) {
      s.roundsExhausted = true;
      writeState(s, cwd);
      refuse(`round ${s.round} of ${limit} used; ask the human (\`ask ${id} …\`) or \`fail ${id} <reason>\``);
    }
    s.rework = { round: (s.round ?? 0) + 1, from: revision(cwd), ...why, granted: !!s.reworkGranted, at: now() };
    s.reworkGranted = false;
  } else if (to > from) checkEvidence(s, stage, cwd);
  if (stage === "build" && (to < from || !s.round)) s.round = (s.round ?? 0) + 1;
  s.stage = stage;
  s.status = "running";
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

export function answer(id, qid, text, { grantRound = false } = {}, cwd) {
  const s = readState(id, cwd);
  const q = s.questions.find((x) => x.id === qid);
  if (!q) throw new Error(`No question ${qid}`);
  q.answer = text;
  q.answeredAt = now();
  fs.appendFileSync(path.join(workDir(id, cwd), "answers.md"), `\n## ${qid}\n\n${text}\n`);
  if (s.questions.every((x) => x.answer !== null) && s.status === "waiting") s.status = "running";
  // Only an answer that asks for another round grants one: exactly one, past the limit if it was reached.
  if (grantRound) {
    s.reworkGranted = true;
    if (s.roundsExhausted) {
      s.extraRounds = (s.extraRounds ?? 0) + 1;
      s.roundsExhausted = false;
    }
  }
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function approve(id, cwd) {
  const s = readState(id, cwd);
  s.approved = true;
  s.approvedAt = now();
  if (s.stage === "approval") {
    s.stage = "build";
    s.round = Math.max(1, s.round ?? 0);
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

// ---- Gate ------------------------------------------------------------------------
// Runs the checks the base branch's config names, so a branch can't change the
// checks that judge it. Agents read the short gate-*.md, not the full log.

function commandsFromBase(cwd) {
  const ref = baseRef(cwd);
  const r = git(cwd, "show", `${ref}:.factory/config.yaml`);
  if (r.ok && r.out) {
    const cfg = parseYaml(r.out);
    return { commands: cfg.commands ?? {}, protectedPaths: cfg.pipeline?.protected_paths, from: ref };
  }
  const cfg = readConfig(cwd);
  return { commands: cfg.commands ?? {}, protectedPaths: cfg.pipeline?.protected_paths, from: "the working tree (no config on the base branch yet)" };
}

function tail(text, n = 30) {
  return String(text).split(/\r?\n/).slice(-n).join("\n");
}

export function gate(id, { sync = false } = {}, cwd) {
  const s = readState(id, cwd);
  if (!isGitRepo(cwd)) refuse("the gate needs a git repository");
  const dir = workDir(id, cwd);
  const round = s.round || 1;
  const rows = [];
  let log = "";
  let failure = null;
  const ref = baseRef(cwd);

  if (sync) {
    if (ref.startsWith("origin/")) git(cwd, "fetch", "origin", ref.slice("origin/".length));
    const m = git(cwd, "merge", "--no-edit", ref);
    rows.push([`sync with ${ref}`, m.ok ? "pass" : "fail", ""]);
    log += `$ git merge --no-edit ${ref}\n${m.out}\n${m.err}\n\n`;
    if (!m.ok) {
      git(cwd, "merge", "--abort");
      failure = { name: "sync", output: `${m.out}\n${m.err}` };
    }
  }

  const dirty = git(cwd, "status", "--porcelain")
    .out.split("\n")
    .filter(Boolean)
    .map((l) => l.slice(3))
    .filter((f) => !isFactoryRecord(f));
  if (dirty.length) {
    rows.push(["clean tree", "fail", `${dirty.length} uncommitted file(s)`]);
    failure ??= { name: "clean tree", output: `Commit these first:\n${dirty.join("\n")}` };
  }

  const { commands, protectedPaths, from } = commandsFromBase(cwd);
  const protectedList = Array.isArray(protectedPaths) && protectedPaths.length ? protectedPaths : DEFAULT_PROTECTED;
  const touched = changedFiles(cwd, ref).filter((f) => matches(f, protectedList));
  if (touched.length) {
    rows.push(["protected paths", "fail", touched.join(", ")]);
    failure ??= { name: "protected paths", output: `The branch changes protected files:\n${touched.join("\n")}\nChange these through /factory-update on the base branch.` };
  } else rows.push(["protected paths", "pass", ""]);

  if (!failure) {
    for (const name of COMMAND_ORDER) {
      const cmd = commands[name];
      if (!cmd || typeof cmd !== "string") {
        rows.push([name, "not configured", ""]);
        continue;
      }
      const t0 = Date.now();
      const r = spawnSync(cmd, { cwd: cwd ?? process.cwd(), shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
      const secs = Math.round((Date.now() - t0) / 1000);
      const output = `${r.stdout ?? ""}${r.stderr ?? ""}`;
      log += `$ ${cmd}\n${output}\n(exit ${r.status}, ${secs}s)\n\n`;
      const ok = r.status === 0;
      rows.push([name, ok ? "pass" : "fail", `\`${cmd}\` · ${secs}s`]);
      if (!ok) {
        failure = { name, output };
        break;
      }
    }
  }

  const result = failure ? "FAIL" : "PASS";
  const commit = git(cwd, "rev-parse", "HEAD").out;
  const name = `gate-r${round}${sync ? "-synced" : ""}`;
  const md = [
    `GATE: ${result}`,
    `COMMIT: ${commit}`,
    `ROUND: ${round}`,
    `SYNCED: ${sync ? "yes" : "no"}`,
    "",
    "## Summary",
    "",
    failure ? `- Failed at **${failure.name}**; the end of its output is below, the full log is \`${name}.log\`` : "- Every configured check passed",
    `- Commands read from ${from}`,
    "",
    "| Check | Result | Detail |",
    "| --- | --- | --- |",
    ...rows.map((r) => `| ${r.join(" | ")} |`),
    ...(failure ? ["", "## Failure", "", "```", tail(failure.output), "```"] : []),
    "",
  ].join("\n");
  fs.writeFileSync(path.join(dir, `${name}.md`), md);
  fs.writeFileSync(path.join(dir, `${name}.log`), log);
  s.gate = { result, commit, round, synced: sync, at: now(), failedAt: failure?.name ?? null, file: `${name}.md` };
  writeState(s, cwd);
  return { state: s, code: failure ? EXIT.gate : EXIT.ok, message: `GATE: ${result}${failure ? ` at ${failure.name} (read ${name}.md)` : ""}` };
}

// ---- Merge decision ------------------------------------------------------------------

export function decide(id, cwd) {
  const s = readState(id, cwd);
  const dir = workDir(id, cwd);
  const p = readPolicy(cwd);
  const reasons = [];
  if (s.tier > Number(p.auto_merge_max_tier)) reasons.push(`tier ${s.tier} is above the auto-merge limit (${p.auto_merge_max_tier})`);
  const surf = (s.surfaces ?? []).filter((x) => (p.escalate_surfaces ?? []).includes(x));
  if (surf.length) reasons.push(`touches ${surf.join(", ")}`);
  if (isGitRepo(cwd)) {
    const files = changedFiles(cwd, baseRef(cwd)).filter((f) => !isFactoryRecord(f));
    const hit = files.filter((f) => matches(f, p.escalate_paths));
    if (hit.length) reasons.push(`changes escalated paths: ${hit.slice(0, 8).join(", ")}${hit.length > 8 ? ` and ${hit.length - 8} more` : ""}`);
  }
  if (!s.gate?.synced || !gateHolds(s, cwd)) reasons.push("no passing gate after syncing with the base branch");
  const h = header(path.join(dir, "review.md"));
  if (Number(h.CRITICAL) || Number(h.HIGH)) reasons.push("open critical or high review findings");
  if (testRows(path.join(dir, "test-results.md")).some((r) => r.includes("fail"))) reasons.push("failed test rows");
  if (p.escalate_over_estimate && s.budget.spentUsd > s.budget.estimateUsd)
    reasons.push(`spend $${s.budget.spentUsd} is over the $${s.budget.estimateUsd} estimate`);
  const verdict = reasons.length ? "ESCALATE" : "PASS";
  const commit = isGitRepo(cwd) ? git(cwd, "rev-parse", "HEAD").out : "";
  fs.writeFileSync(
    path.join(dir, "policy-check.md"),
    [
      `RULES: ${verdict}`,
      `MODE: ${p.mode}`,
      `COMMIT: ${commit}`,
      "",
      "## Summary",
      "",
      ...(reasons.length ? reasons.map((r) => `- ${r}`) : ["- Every merge-policy rule passed"]),
      "",
    ].join("\n"),
  );
  s.decision = { rules: verdict, mode: p.mode, reasons, commit, at: now() };
  writeState(s, cwd);
  return { state: s, code: EXIT.ok, message: `RULES: ${verdict}${reasons.length ? ` (${reasons.join("; ")})` : ""} · mode ${p.mode}` };
}

export function prProvider(remoteUrl) {
  if (/github\.com[/:]/.test(remoteUrl)) return "github";
  if (/bitbucket\.org[/:]/.test(remoteUrl)) return "bitbucket";
  return "unknown";
}

export function bitbucketPr(prUrl) {
  const m = String(prUrl).match(/bitbucket\.org\/([^/]+)\/([^/]+)\/pull-requests\/(\d+)/);
  return m ? { workspace: m[1], repo: m[2], number: m[3] } : null;
}

// Merges on the factory's own judgment (auto mode: policy PASS and approver APPROVE), or on the
// human's word (--human: they answered the merge question after the latest decide, in any mode but off).
export async function merge(id, { human = false } = {}, cwd) {
  const s = readState(id, cwd);
  const dir = workDir(id, cwd);
  const p = readPolicy(cwd);
  if (p.mode === "off") refuse("merge-policy mode is off: merge the PR yourself");
  if (!human && p.mode !== "auto") refuse(`merge-policy mode is ${p.mode}: ask the human, then \`merge ${id} --human\` on their yes`);
  if (s.stage !== "ship") refuse(`${id} is at ${s.stage}; only a shipped item can be merged`);
  if (!s.pr) refuse(`no PR recorded; run \`pr ${id} <url>\` after opening it`);
  if (!s.decision) refuse(`run \`decide ${id}\` first`);
  if (human) {
    const yes = (s.questions ?? []).some((q) => q.answer !== null && q.answeredAt > s.decision.at);
    if (!yes) refuse(`no answer from the human since the last decide; ask with \`ask ${id} …\` and record it with \`answer\``);
  } else {
    if (s.decision.rules !== "PASS") refuse("the merge policy escalated; ask the human");
    const d = fs.existsSync(path.join(dir, "decision.md")) ? fs.readFileSync(path.join(dir, "decision.md"), "utf8").split("\n")[0].trim() : "";
    if (d !== "APPROVE") refuse(`decision.md starts with ${JSON.stringify(d)}, not APPROVE`);
  }
  if (!s.gate?.synced || !gateHolds(s, cwd)) refuse(`run \`gate ${id} --sync\` again: the code changed since the last synced gate`);
  const branch = git(cwd, "rev-parse", "--abbrev-ref", "HEAD").out;
  const head = git(cwd, "rev-parse", "HEAD").out;
  const remote = git(cwd, "rev-parse", `origin/${branch}`).out;
  if (head !== remote) refuse(`${branch} isn't pushed: local ${head.slice(0, 7)}, origin ${remote.slice(0, 7) || "missing"}`);
  const provider = prProvider(git(cwd, "remote", "get-url", "origin").out);
  const method = p.merge_method || "squash";
  if (provider === "github") {
    const r = spawnSync("gh", ["pr", "merge", String(s.pr), `--${method}`], { cwd, encoding: "utf8" });
    if (r.status !== 0) refuse(`gh pr merge failed: ${(r.stderr || r.stdout).trim()}`);
  } else if (provider === "bitbucket") {
    const pr = bitbucketPr(s.pr);
    if (!pr) refuse(`can't read a Bitbucket PR from ${s.pr}`);
    const token = process.env.BITBUCKET_TOKEN;
    const basic = process.env.BITBUCKET_USER && process.env.BITBUCKET_APP_PASSWORD;
    if (!token && !basic) refuse("set BITBUCKET_TOKEN, or BITBUCKET_USER and BITBUCKET_APP_PASSWORD, to merge on Bitbucket");
    const auth = token
      ? `Bearer ${token}`
      : `Basic ${Buffer.from(`${process.env.BITBUCKET_USER}:${process.env.BITBUCKET_APP_PASSWORD}`).toString("base64")}`;
    const strategy = { squash: "squash", merge: "merge_commit", rebase: "fast_forward" }[method] ?? "squash";
    const res = await fetch(`https://api.bitbucket.org/2.0/repositories/${pr.workspace}/${pr.repo}/pullrequests/${pr.number}/merge`, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({ merge_strategy: strategy }),
    });
    if (!res.ok) refuse(`Bitbucket merge failed: ${res.status} ${await res.text()}`);
  } else refuse("origin is neither GitHub nor Bitbucket; merge by hand");
  s.merged = { at: now(), provider, method, by: human ? "human" : "factory" };
  s.stage = "done";
  s.status = "done";
  s.history.push({ at: now(), stage: "done", note: `merged on ${provider}` });
  writeState(s, cwd);
  return { state: s, code: EXIT.ok, message: `Merged ${s.pr}` };
}

export function setPr(id, pr, cwd) {
  const s = readState(id, cwd);
  s.pr = pr;
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function done(id, { pr } = {}, cwd) {
  const s = readState(id, cwd);
  if (s.stage !== "ship") refuse(`${id} is at ${s.stage}; only a shipped item can be done`);
  if (isGitRepo(cwd) && !gateHolds(s, cwd)) refuse(`the gate no longer matches the code; run \`gate ${id} --sync\``);
  s.stage = "done";
  s.status = "done";
  if (pr) s.pr = pr;
  s.history.push({ at: now(), stage: "done" });
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function reject(id, reason, cwd) {
  const s = readState(id, cwd);
  fs.writeFileSync(path.join(workDir(id, cwd), "rejection.md"), `# Rejected: ${s.title}\n\n${reason}\n`);
  s.status = "rejected";
  s.rejection = reason;
  s.history.push({ at: now(), stage: s.stage, note: "rejected" });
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

export function waitingOn(s) {
  if (s.status === "waiting-approval") return "your approval of the spec and estimate";
  if (s.status === "budget-stop") return "a raised budget";
  const open = (s.questions ?? []).filter((q) => q.answer === null);
  if (open.length) return `answers to ${open.map((q) => q.id).join(", ")}`;
  if (s.stage === "ship" && s.status !== "done" && s.decision && (s.decision.rules !== "PASS" || s.decision.mode !== "auto")) return "your merge";
  return null;
}

// What the item needs from the harness right now, as data, so a harness never has to read prose.
export function handoff(id, cwd) {
  const s = readState(id, cwd);
  const open = (s.questions ?? []).filter((q) => q.answer === null);
  let needs = "nothing";
  let next = `/factory-resume ${id}`;
  if (s.status === "done") (needs = "nothing"), (next = null);
  else if (s.status === "rejected" || s.status === "failed") (needs = "nothing"), (next = null);
  else if (s.status === "waiting-approval") (needs = "approval"), (next = `/factory-approve ${id}`);
  else if (s.status === "budget-stop") needs = "budget";
  else if (open.length) needs = "answers";
  else if (waitingOn(s) === "your merge") needs = "merge";
  return {
    id,
    title: s.title,
    source: s.source,
    stage: s.stage,
    status: s.status,
    round: s.round ?? 0,
    needs,
    questions: open.map((q) => ({ id: q.id, question: q.question, choices: q.choices ?? [] })),
    pr: s.pr ?? null,
    waitingOn: waitingOn(s),
    next,
  };
}

export function formatStatus(s, { brief = false } = {}) {
  const b = s.budget;
  const wait = waitingOn(s);
  if (brief) return `${s.id} · ${s.stage} · ${s.status}${wait ? ` · waiting on ${wait}` : ""} · $${b.spentUsd}/$${b.estimateUsd}`;
  return [
    `${s.id} · ${s.title}`,
    `  stage ${s.stage} · ${s.status} · tier ${s.tier}${s.approved ? " · approved" : ""}${s.round ? ` · round ${s.round}` : ""}`,
    `  budget $${b.spentUsd} of $${b.estimateUsd} · ${b.minutes} min`,
    ...(s.gate ? [`  gate ${s.gate.result}${s.gate.synced ? " (synced)" : ""}${s.gate.failedAt ? ` at ${s.gate.failedAt}` : ""}`] : []),
    ...(wait ? [`  waiting on ${wait}`] : []),
    ...(s.pr ? [`  PR ${s.pr}`] : []),
  ].join("\n");
}

// ---- Board -----------------------------------------------------------------------
// The engine rewrites .factory/board.json on every state change, so any host that
// calls the engine keeps the dashboard current. `board` serves it locally.

const BOARD_FILES = /\.(md|json|log)$/;

export function writeBoard(cwd) {
  const fdir = factoryDir(cwd);
  if (!fs.existsSync(path.join(fdir, "work"))) return;
  const items = listItems(cwd).map((s) => {
    const dir = workDir(s.id, cwd);
    const files = fs
      .readdirSync(dir)
      .filter((f) => BOARD_FILES.test(f))
      .sort();
    const review = header(path.join(dir, "review.md"));
    return {
      id: s.id,
      title: s.title,
      source: s.source,
      tier: s.tier,
      surfaces: s.surfaces ?? [],
      stage: s.stage,
      status: s.status,
      round: s.round ?? 0,
      waitingOn: waitingOn(s),
      budget: s.budget,
      gate: s.gate ? { result: s.gate.result, synced: s.gate.synced, failedAt: s.gate.failedAt, round: s.gate.round } : null,
      review: "CRITICAL" in review ? { critical: Number(review.CRITICAL), high: Number(review.HIGH) } : null,
      decision: s.decision ? { rules: s.decision.rules, mode: s.decision.mode, reasons: s.decision.reasons } : null,
      pr: s.pr ?? null,
      history: s.history,
      updatedAt: s.updatedAt,
      files,
    };
  });
  atomicWrite(path.join(fdir, "board.json"), JSON.stringify({ updatedAt: now(), items }, null, 2) + "\n");
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".log": "text/plain; charset=utf-8",
};

export function boardServer(cwd) {
  const fdir = factoryDir(cwd);
  return http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    const send = (code, type, body) => {
      res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
      res.end(body);
    };
    if (req.method !== "GET") return send(405, "text/plain", "read-only");
    if (url.pathname === "/" || url.pathname === "/dashboard.html")
      return send(200, MIME[".html"], fs.readFileSync(path.join(PLUGIN_ROOT, "dashboard", "dashboard.html")));
    if (url.pathname === "/board.json") {
      const file = path.join(fdir, "board.json");
      if (!fs.existsSync(file)) writeBoard(cwd);
      return send(200, MIME[".json"], fs.existsSync(file) ? fs.readFileSync(file) : '{"items":[]}');
    }
    const m = url.pathname.match(/^\/work\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+)$/);
    if (m && BOARD_FILES.test(m[2]) && !m[1].includes("..") && !m[2].includes("..")) {
      const file = path.join(fdir, "work", m[1], m[2]);
      if (fs.existsSync(file)) return send(200, MIME[path.extname(file)], fs.readFileSync(file));
    }
    send(404, "text/plain", "not found");
  });
}

// ---- Guardrails --------------------------------------------------------------------

// Blocks commands that rewrite or discard history, push to protected branches, or
// merge around the policy check.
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
  [/\bgh\s+pr\s+merge\b/, "merging outside the engine (use `merge`, which checks the merge policy)"],
];

// The separate commands in a shell line, without heredoc bodies, so a flag on one command (`gh api -f`)
// or text quoted in a heredoc never counts against another command.
export function commandSegments(command) {
  const kept = [];
  let end = null;
  for (const line of String(command).split("\n")) {
    if (end) {
      if (line.trim() === end) end = null;
      continue;
    }
    kept.push(line);
    const m = line.match(/<<-?\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?/);
    if (m) end = m[1];
  }
  return kept
    .join("\n")
    .split(/&&|\|\||[;|\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function guard(command) {
  for (const seg of commandSegments(command)) for (const [re, why] of BLOCKED) if (re.test(seg)) return { blocked: true, why };
  return { blocked: false };
}

// ---- CLI -------------------------------------------------------------------------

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

async function main(argv) {
  const [cmd, ...args] = argv;
  const { flags, rest } = parseFlags(args);
  const out = (r) => {
    if (flags.json) console.log(JSON.stringify(r.state ?? r, null, 2));
    else if (r.state) console.log(formatStatus(r.state, { brief: true }));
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
      const items = rest[0] ? [readState(rest[0])] : listItems().filter((s) => !["done", "rejected"].includes(s.status));
      if (flags.json) console.log(JSON.stringify(items, null, 2));
      else
        console.log(
          items.length ? items.map((s) => formatStatus(s, { brief: !!flags.brief })).join(flags.brief ? "\n" : "\n\n") : "No open work items.",
        );
      return 0;
    }
    case "ask":
      return out(ask(rest[0], rest.slice(1).join(" "), { choices: flags.choices ? String(flags.choices).split("|") : [] }));
    case "answer":
      return out(answer(rest[0], rest[1], rest.slice(2).join(" "), { grantRound: !!flags["grant-round"] }));
    case "scope": {
      const sc = scope(rest[0]);
      console.log(flags.json ? JSON.stringify(sc, null, 2) : formatScope(sc));
      return 0;
    }
    case "handoff": {
      const h = handoff(rest[0]);
      console.log(flags.json ? JSON.stringify(h, null, 2) : `${h.id} · ${h.stage} · ${h.status} · needs ${h.needs}${h.next ? ` · next ${h.next}` : ""}`);
      return 0;
    }
    case "approve":
      return out(approve(rest[0]));
    case "spend":
      return out(spend(rest[0], rest[1], { minutes: flags.minutes ?? 0 }));
    case "raise":
      return out(raise(rest[0], rest[1], rest.slice(2).join(" ")));
    case "gate":
      return out(gate(rest[0], { sync: !!flags.sync }));
    case "pr":
      return out(setPr(rest[0], rest[1]));
    case "decide":
      return out(decide(rest[0]));
    case "merge":
      return out(await merge(rest[0], { human: !!flags.human }));
    case "reject":
      return out(reject(rest[0], rest.slice(1).join(" ")));
    case "done":
      return out(done(rest[0], { pr: flags.pr }));
    case "fail":
      return out(fail(rest[0], rest.slice(1).join(" ")));
    case "board": {
      writeBoard();
      const port = Number(flags.port ?? 4870);
      boardServer().listen(port, "127.0.0.1", () => console.log(`Factory board: http://127.0.0.1:${port}/`));
      return new Promise(() => {});
    }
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
      console.error(
        "Usage: factory.mjs <init-profile|new|stage|status|handoff|scope|ask|answer|approve|spend|raise|gate|pr|decide|merge|reject|done|fail|board|guard|telemetry> ...",
      );
      return 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
}
