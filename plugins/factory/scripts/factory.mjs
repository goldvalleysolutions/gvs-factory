#!/usr/bin/env node
// gvs-factory engine. No dependencies; Node 20+.
// Every stage skill and every host talks to the factory through this script, so
// state, status, questions, budget, gates and telemetry look the same everywhere.
// Moves are checked against evidence on disk and in git: an agent's word alone
// never moves a work item forward.
//
//   node factory.mjs <command> [args]
//
// Commands
//   init-profile [--force]                 create .factory/ from templates (keeps existing files)
//   new <id> <title> [--tier N] [--source S]  start a work item in <state dir>/work/<id>/
//   stage <id> <stage> [--note text]       move a work item to a stage (refused without evidence)
//   status [<id>] [--json] [--brief]       print status (one item or all open items)
//   ask <id> <question> [--choices a|b|c]  record a question; status becomes waiting (exit 10);
//                                          writes a relayable human message into state and handoff
//   answer <id> <qid> <answer>             record an answer; status becomes running
//   approve <id>                           approve the spec (and its budget)
//   spend <id> <usd> [--minutes N] [--tokens N]  add spend; tokens only when the host supplies them;
//                                          warns at 100%, stops at 150% (exit 11)
//   raise <id> <usd> <reason>              raise the budget estimate (recorded; the spec gets an amendment)
//   gate <id> [--sync]                     run the project's checks from the base branch's config, after the
//                                          protected-path and quality-floor checks (exit 12 on fail)
//   pr <id> <url>                          record the work item's pull request
//   decide <id>                            check the merge policy mechanically; writes policy-check.md
//   merge <id> [--human]                   merge the PR: in auto mode when policy, approver and a synced gate agree;
//                                          with --human on the human's recorded yes (advise or auto mode)
//   reject <id> <reason>                   end a work item as rejected
//   done <id> [--pr url]                   mark shipped/done
//   fail <id> <reason>                     mark failed (exit 1)
//   wip                                    items waiting on the human; exit 10 when /factory-run should start nothing new
//   board [--port N]                       serve the dashboard on http://127.0.0.1:N (default 4870)
//   guard <command-string>                 exit 2 if a shell command is blocked by the git guardrails
//   telemetry <event-json>                 append one event to <state dir>/telemetry/events.jsonl
//   refresh-factory [path]                 fast-forward ~/.gvs-factory (or path) from origin/main when clean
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
// The factory's own records: its state directory when it sits in the workspace, and the folders older
// versions kept in version control. They never invalidate a gate or count as a code change.
function isFactoryRecord(f, cwd) {
  if (f.startsWith(".factory/state/") || f.startsWith(".factory/work/") || f.startsWith(".factory/telemetry/") || f === ".factory/board.json") return true;
  const rel = path.relative(path.resolve(cwd ?? process.cwd()), stateDir(cwd)).split(path.sep).join("/");
  return !!rel && !rel.startsWith("..") && !path.isAbsolute(rel) && (f === rel || f.startsWith(`${rel}/`));
}
const DEFAULT_PROTECTED = [".factory/config.yaml", ".factory/merge-policy.yaml", ".factory/knowledge/**"];
const COMMAND_ORDER = ["install", "lint", "typecheck", "test", "e2e", "build", "audit", "secrets"];
// Surfaces that always come to the human, whatever the merge mode: intake records them per item.
export const ESCALATE_SURFACES = ["security", "payments", "data", "infra", "messaging", "production-data", "public", "product-decision", "safety"];
// Branches unattended mode must never merge into. Production publishes stay a human decision too.
export const PROTECTED_BASES = ["main", "master", "production", "prod"];

export class Refused extends Error {}
const refuse = (msg) => {
  throw new Refused(msg);
};

// Strip ref and remote prefixes so `refs/heads/main`, `origin/main` and `main` compare equal.
export function normalizeBranchName(branch) {
  let s = String(branch ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (/^refs\/heads\//i.test(s)) s = s.slice("refs/heads/".length);
  else if (/^refs\/remotes\//i.test(s)) s = s.replace(/^refs\/remotes\/[^/]+\//i, "");
  else if (/^origin\//i.test(s)) s = s.slice("origin/".length);
  return s.replace(/\/+$/, "").toLowerCase();
}

function originRemoteExists(cwd) {
  return git(cwd, "remote").out.split(/\s+/).includes("origin");
}

function defaultFromRemoteShow(text) {
  const m = String(text ?? "").match(/HEAD branch:\s+(\S+)/i);
  if (!m || m[1] === "(unknown)") return null;
  return normalizeBranchName(m[1]);
}

function defaultFromLsRemote(text) {
  const m = String(text ?? "").match(/^ref:\s+refs\/heads\/(\S+)\s+HEAD/m);
  return m ? normalizeBranchName(m[1]) : null;
}

// The repository default branch. Prefer the local origin/HEAD ref; if that is
// missing (single-branch clones, no fetch of HEAD), ask origin. Null means unknown.
export function repoDefaultBranch(cwd) {
  if (!cwd || !vcs.hasGit(cwd)) return null;
  const r = git(cwd, "symbolic-ref", "--quiet", "refs/remotes/origin/HEAD");
  if (r.ok && r.out) return normalizeBranchName(r.out);
  const r2 = git(cwd, "rev-parse", "--abbrev-ref", "origin/HEAD");
  if (r2.ok && r2.out && r2.out !== "origin/HEAD") return normalizeBranchName(r2.out);
  if (!originRemoteExists(cwd)) return null;
  const ls = spawnSync("git", ["ls-remote", "--symref", "origin", "HEAD"], {
    cwd: cwd ?? process.cwd(),
    encoding: "utf8",
    timeout: 15000,
  });
  if (ls.status === 0) {
    const name = defaultFromLsRemote(ls.stdout);
    if (name) return name;
  }
  const show = spawnSync("git", ["remote", "show", "origin"], {
    cwd: cwd ?? process.cwd(),
    encoding: "utf8",
    timeout: 20000,
  });
  if (show.status === 0) return defaultFromRemoteShow(show.stdout);
  return null;
}

export function defaultBranchConfirmed(cwd) {
  return !!repoDefaultBranch(cwd);
}

export function isProtectedBase(branch, cwd) {
  const name = normalizeBranchName(branch);
  if (!name) return false;
  if (PROTECTED_BASES.includes(name)) return true;
  const def = repoDefaultBranch(cwd);
  return !!(def && name === def);
}

// Unattended merge is allowed only when the default branch is known and the
// target is neither a named protected branch nor that default.
export function unattendedTargetUnsafe(branch, cwd) {
  if (isProtectedBase(branch, cwd)) return `unattended mode never merges into ${normalizeBranchName(branch) || branch}`;
  if (!cwd || !vcs.hasGit(cwd) || !defaultBranchConfirmed(cwd))
    return "the repository default branch couldn't be confirmed; unattended mode will not merge until it is known";
  return null;
}

export function unattendedEnabled(cwd) {
  return !!readConfig(cwd)?.pipeline?.unattended;
}

export function messageRecipient(cwd) {
  const cfg = readConfig(cwd);
  return cfg?.messaging?.owner || cfg?.pipeline?.unattended_owner || "Mike";
}

export function factoryDir(cwd = process.cwd()) {
  return path.join(cwd, ".factory");
}

// The factory's own state: work items, telemetry and the board. The harness chooses where it lives with
// FACTORY_STATE_DIR and keeps it durable; by default it's `.factory/state/`, which the profile keeps out
// of version control. It never travels with the product's code.
export function stateDir(cwd = process.cwd()) {
  const env = process.env.FACTORY_STATE_DIR;
  return env ? path.resolve(cwd, env) : path.join(factoryDir(cwd), "state");
}

export function workDir(id, cwd) {
  if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error(`Bad work id: ${id}`);
  return path.join(stateDir(cwd), "work", id);
}

const LEGACY_DIRS = ["work", "telemetry"];

// Copies work items and telemetry that older versions kept in `.factory/` into the state directory.
// Version control is the harness's: it says what to remove there, and touches nothing.
export function migrateState(cwd) {
  const fdir = factoryDir(cwd);
  const dest = stateDir(cwd);
  let items = 0;
  for (const d of LEGACY_DIRS) {
    const src = path.join(fdir, d);
    if (!fs.existsSync(src)) continue;
    fs.mkdirSync(path.join(dest, d), { recursive: true });
    if (d === "work") items += fs.readdirSync(src).filter((x) => fs.existsSync(path.join(src, x, "status.json"))).length;
    copyTree(src, path.join(dest, d), false);
  }
  const legacy = [...LEGACY_DIRS.map((d) => `.factory/${d}`), ".factory/board.json"].filter((p) => fs.existsSync(path.join(cwd ?? process.cwd(), p)));
  return {
    dir: dest,
    items,
    legacy,
    message: legacy.length
      ? `Copied ${items} work item(s) to ${dest}. Remove the old copies from version control (git: \`git rm -r --cached ${legacy.join(" ")}\`, then delete them and commit), and make sure \`.factory/.gitignore\` lists \`state/\`.`
      : `Nothing to migrate; state is in ${dest}.`,
  };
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
    escalate_surfaces: ESCALATE_SURFACES,
    escalate_paths: [],
    escalate_over_estimate: true,
    escalate_over_lines: 400,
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
  if (!fs.existsSync(file)) {
    if (fs.existsSync(path.join(factoryDir(cwd), "work", id, "status.json")))
      throw new Error(`Work item ${id} is in the old place, .factory/work/; run \`migrate-state\` to move it into the factory's state directory`);
    throw new Error(`No work item ${id}`);
  }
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
  const file = path.join(dir, "status.json");
  // status.json is the snapshot; events.jsonl is the item's append-only log of what changed.
  let prev = {};
  try {
    prev = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {}
  const changed = Object.keys({ ...prev, ...state }).filter((k) => k !== "updatedAt" && JSON.stringify(prev[k]) !== JSON.stringify(state[k]));
  const last = state.history?.at(-1);
  fs.appendFileSync(
    path.join(dir, "events.jsonl"),
    JSON.stringify({ at: state.updatedAt, stage: state.stage, status: state.status, round: state.round ?? 0, changed, ...(last?.note && changed.includes("history") ? { note: last.note } : {}) }) + "\n",
  );
  atomicWrite(file, JSON.stringify(state, null, 2) + "\n");
  telemetry({ type: "state", id: state.id, stage: state.stage, status: state.status }, cwd);
  writeBoard(cwd);
  return state;
}

export function telemetry(event, cwd) {
  const dir = path.join(stateDir(cwd), "telemetry");
  if (!fs.existsSync(factoryDir(cwd))) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, "events.jsonl"), JSON.stringify({ at: now(), ...event }) + "\n");
}

// ---- Human messages (host relays; the engine never sends) ---------------------------
// When the factory needs a person, it writes a clear message into state and exposes it
// on `handoff`. The host (Grok Bot, Claude Code, Cursor, …) delivers it and brings the
// answer back. See HARNESS.md "Human messages".

function clearHumanMessage(s) {
  delete s.message;
}

export function formatHumanMessage(message) {
  if (!message) return "";
  const choices = (message.choices ?? []).length
    ? ["", "Choices:", ...message.choices.map((c, i) => `${i + 1}. ${c}`), "- Or write your own answer."]
    : [];
  return [
    `To: ${message.to}`,
    `Kind: ${message.kind}`,
    `Work item: ${message.workItem.id} — ${message.workItem.title}`,
    `Stage: ${message.workItem.stage} (${message.workItem.status})`,
    "",
    message.summary,
    "",
    message.body,
    ...choices,
    "",
    `How to answer: ${message.howToAnswer}`,
    "",
  ].join("\n");
}

// Records a relayable message for the human. Call whenever the run stops for a person.
export function setHumanMessage(s, { kind, summary, body, howToAnswer, choices = [] }, cwd) {
  const message = {
    to: messageRecipient(cwd),
    kind,
    workItem: { id: s.id, title: s.title, stage: s.stage, status: s.status },
    summary,
    body,
    howToAnswer,
    choices,
    createdAt: now(),
  };
  s.message = message;
  fs.writeFileSync(path.join(workDir(s.id, cwd), "message.md"), formatHumanMessage(message));
  return message;
}

// Wall-clock per stage from history timestamps. Tokens only when the host reported them.
export function timing(s) {
  const history = s.history ?? [];
  const stages = [];
  for (let i = 0; i < history.length; i++) {
    const start = history[i].at;
    const end = i + 1 < history.length ? history[i + 1].at : s.updatedAt;
    const ms = Date.parse(end) - Date.parse(start);
    stages.push({
      stage: history[i].stage,
      startedAt: start,
      endedAt: end,
      elapsedMs: Number.isFinite(ms) && ms >= 0 ? ms : null,
      note: history[i].note ?? null,
    });
  }
  const totalMs = s.createdAt && s.updatedAt ? Date.parse(s.updatedAt) - Date.parse(s.createdAt) : null;
  const tokens = s.budget?.tokens;
  return {
    stages,
    totalMs: Number.isFinite(totalMs) && totalMs >= 0 ? totalMs : null,
    tokens: tokens == null ? null : tokens,
    tokensStatus: tokens == null ? "unavailable" : "recorded",
  };
}

function formatElapsed(ms) {
  if (ms == null || !Number.isFinite(ms)) return "unknown";
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  if (min < 60) return rem ? `${min}m ${rem}s` : `${min}m`;
  const hr = Math.floor(min / 60);
  return `${hr}h ${min % 60}m`;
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
  for (const d of ["audits", "overrides"]) fs.mkdirSync(path.join(dest, d), { recursive: true });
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

// Result values a test row can carry. Only `fail` (the product is wrong) sends work back. `pre-existing`
// (also broken on the base branch) and `open` (a non-blocking edge-case failure) go to the delivery notes
// and the backlog. `blocked` means the row couldn't be tested because the test or its fixture is broken and
// one fix didn't help: it doesn't send work back, but the merge comes to the human.
export const TEST_RESULTS = ["pass", "fail", "pre-existing", "open", "blocked"];

function tableRows(file, text) {
  if (text === undefined && !fs.existsSync(file)) return [];
  return (text ?? fs.readFileSync(file, "utf8"))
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

// ---- Version Control Adapter -----------------------------------------------------
// Abstracts version control operations. Git is the default; a non-git fallback uses
// FACTORY_REVISION_CMD or file state. The engine only reads version control, never writes.

function git(cwd, ...args) {
  const r = spawnSync("git", args, { cwd: cwd ?? process.cwd(), encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
}

function isGitRepo(cwd) {
  return git(cwd, "rev-parse", "--is-inside-work-tree").out === "true";
}

// VCS adapter interface. Each method returns { ok, value, reason? } or the value directly.
// The git implementation is the default; non-git falls back to env vars or marks "not checked".
const vcs = {
  // Check if version control is available
  available(cwd) {
    return isGitRepo(cwd) || !!process.env.FACTORY_REVISION_CMD;
  },

  // Check if git specifically is available
  hasGit(cwd) {
    return isGitRepo(cwd);
  },

  // The id of the code as it is now
  revision(cwd) {
    const cmd = process.env.FACTORY_REVISION_CMD;
    if (cmd) {
      const r = spawnSync(cmd, { cwd: cwd ?? process.cwd(), shell: true, encoding: "utf8" });
      return r.status === 0 ? (r.stdout ?? "").trim() || null : null;
    }
    return isGitRepo(cwd) ? git(cwd, "rev-parse", "HEAD").out : null;
  },

  // The base branch reference
  baseRef(cwd) {
    if (!isGitRepo(cwd)) return null;
    const base = readConfig(cwd)?.pipeline?.base_branch || "main";
    return git(cwd, "rev-parse", "--verify", "--quiet", `origin/${base}`).ok ? `origin/${base}` : base;
  },

  // Files changed between two revisions
  changedFiles(cwd, from, to = "HEAD") {
    if (!isGitRepo(cwd)) return { ok: false, value: [], reason: "no git" };
    const r = git(cwd, "diff", "--name-only", `${from}...${to}`);
    return { ok: r.ok, value: r.ok ? r.out.split("\n").filter(Boolean) : [] };
  },

  // Uncommitted (dirty) files
  dirtyFiles(cwd) {
    if (!isGitRepo(cwd)) return { ok: false, value: [], reason: "no git" };
    const r = git(cwd, "status", "--porcelain");
    return {
      ok: r.ok,
      value: r.ok ? r.out.split("\n").filter(Boolean).map((l) => l.slice(3)) : [],
    };
  },

  // Raw diff output
  diff(cwd, ...args) {
    if (!isGitRepo(cwd)) return { ok: false, out: "", reason: "no git" };
    return git(cwd, "diff", ...args);
  },

  // Show a file from a ref
  showFile(cwd, ref, filePath) {
    if (!isGitRepo(cwd)) return { ok: false, out: "", reason: "no git" };
    return git(cwd, "show", `${ref}:${filePath}`);
  },

  // Check if work contains the base (is ancestor)
  containsBase(cwd, ref) {
    if (!isGitRepo(cwd)) return { ok: false, value: false, reason: "no git" };
    const ok = spawnSync("git", ["merge-base", "--is-ancestor", ref, "HEAD"], { cwd: cwd ?? process.cwd() }).status === 0;
    return { ok: true, value: ok };
  },

  // Current branch name
  branch(cwd) {
    if (!isGitRepo(cwd)) return null;
    return git(cwd, "rev-parse", "--abbrev-ref", "HEAD").out;
  },
};

// Legacy exports for backward compatibility
export function revision(cwd) {
  return vcs.revision(cwd);
}

function baseRef(cwd) {
  return vcs.baseRef(cwd);
}

function changedFiles(cwd, from, to = "HEAD") {
  const r = vcs.changedFiles(cwd, from, to);
  return r.value || [];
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

// ---- Quality floor -----------------------------------------------------------------
// A branch must not reach green by lowering the bar. Only what the branch adds or removes counts:
// new suppression comments, skipped or focused tests, empty catch blocks, deleted test files, and
// assertions removed from test files that remain. The base branch's `.factory/knowledge/exceptions.md`
// can allow a case (a row naming the rule and a path glob, with an owner and an optional expiry).

export const TEST_FILE = /(^|\/)(tests?|__tests__|specs?|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.(py|go)$|Tests?\.(java|kt|cs)$/;
const PROSE_FILE = /\.(md|mdx|txt|rst|adoc)$/i;
const LOCKFILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|Cargo\.lock|go\.sum|poetry\.lock|Pipfile\.lock|composer\.lock|Gemfile\.lock|uv\.lock)$/;
export const FLOOR_RULES = [
  {
    id: "suppression",
    why: "new suppression comment",
    re: /@ts-(ignore|nocheck|expect-error)|eslint-disable|istanbul ignore|c8 ignore|#\s*noqa|#\s*type:\s*ignore|pragma:\s*no cover|nosemgrep|gitleaks:allow|\/\/\s*nolint|@SuppressWarnings/,
  },
  {
    id: "skipped-test",
    why: "test skipped or focused",
    re: /\b(it|test|describe|context)\.(skip|only|fixme)\s*\(|\b(xit|xdescribe|xtest)\s*\(|@pytest\.mark\.(skip|xfail)|@unittest\.skip|@Disabled\b|\bt\.Skip(Now|f)?\s*\(/,
  },
  { id: "empty-catch", why: "empty catch block", re: /catch\s*(\([^)]*\))?\s*\{\s*\}|except[^:\n]*:\s*pass\s*$/ },
];
const ASSERTION = /\bexpect\s*\(|\bassert\w*\s*[(.]|\.should\b|\bt\.(Error|Fatal)f?\s*\(/;

function floorExceptions(cwd, ref) {
  const r = git(cwd, "show", `${ref}:.factory/knowledge/exceptions.md`);
  if (!r.ok) return [];
  const today = new Date().toISOString().slice(0, 10);
  return tableRows(null, r.out)
    .filter((c) => c.length >= 4 && c[0] && !/^rule$/i.test(c[0]))
    .map(([rule, glob, reason, owner, expires = ""]) => ({ rule: rule.toLowerCase(), glob: glob.replace(/`/g, ""), reason, owner, expires: expires.trim() }))
    .filter((e) => e.owner && (!/^\d{4}-\d{2}-\d{2}$/.test(e.expires) || e.expires >= today));
}

// Findings for the branch against the base: [{ rule, file, line, text }].
export function floorFindings(cwd, ref) {
  const findings = [];
  const deleted = git(cwd, "diff", "--name-only", "--diff-filter=D", `${ref}...HEAD`);
  for (const f of deleted.ok ? deleted.out.split("\n").filter(Boolean) : [])
    if (TEST_FILE.test(f) && !isFactoryRecord(f, cwd)) findings.push({ rule: "deleted-test", file: f, line: 0, text: "test file deleted" });
  const d = git(cwd, "diff", "-U0", "--no-color", "--no-ext-diff", "--src-prefix=a/", "--dst-prefix=b/", `${ref}...HEAD`);
  if (!d.ok) return findings;
  let file = null;
  let line = 0;
  const net = {};
  for (const l of d.out.split("\n")) {
    if (l.startsWith("+++ ")) {
      file = l === "+++ /dev/null" ? null : l.slice(6);
      continue;
    }
    if (l.startsWith("--- ") || l.startsWith("diff --git")) continue;
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(l);
    if (hunk) {
      line = Number(hunk[1]);
      continue;
    }
    if (!file || isFactoryRecord(file, cwd) || PROSE_FILE.test(file) || LOCKFILE.test(file)) continue;
    if (l.startsWith("+")) {
      const text = l.slice(1);
      for (const r of FLOOR_RULES) if (r.re.test(text)) findings.push({ rule: r.id, file, line, text: text.trim().slice(0, 120) });
      if (TEST_FILE.test(file) && ASSERTION.test(text)) net[file] = (net[file] ?? 0) + 1;
      line++;
    } else if (l.startsWith("-") && TEST_FILE.test(file) && ASSERTION.test(l.slice(1))) net[file] = (net[file] ?? 0) - 1;
  }
  for (const [f, n] of Object.entries(net))
    if (n < 0) findings.push({ rule: "assertions-removed", file: f, line: 0, text: `${-n} more assertion(s) removed than added` });
  const allowed = floorExceptions(cwd, ref);
  return findings.filter((x) => !allowed.some((e) => (e.rule === "*" || e.rule === x.rule) && matches(x.file, [e.glob || "**"])));
}

// Lines changed outside tests, lockfiles and the factory's records: the size a reviewer has to read.
export function changedLines(cwd, ref) {
  const r = git(cwd, "diff", "--numstat", `${ref}...HEAD`);
  if (!r.ok) return 0;
  return r.out
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"))
    .filter(([a, , f]) => a !== "-" && f && !TEST_FILE.test(f) && !LOCKFILE.test(f) && !isFactoryRecord(f, cwd))
    .reduce((n, [a, d]) => n + Number(a) + Number(d), 0);
}

// The gate's verdict still holds if nothing but work-item files changed since it ran.
function gateHolds(state, cwd) {
  const g = state.gate;
  if (!g || g.result !== "PASS") return false;
  const head = revision(cwd);
  if (!head) return false;
  if (head === g.commit) return true;
  if (process.env.FACTORY_REVISION_CMD || !vcs.hasGit(cwd)) return false;
  const r = git(cwd, "diff", "--name-only", g.commit, head);
  return r.ok && r.out.split("\n").filter(Boolean).every((f) => isFactoryRecord(f, cwd));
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
  if (r.from && vcs.hasGit(cwd)) {
    const d = git(cwd, "diff", "--name-only", r.from, "HEAD");
    const u = git(cwd, "ls-files", "--others", "--exclude-standard");
    changed = [...new Set([...d.out.split("\n"), ...u.out.split("\n")])].filter((f) => f && !isFactoryRecord(f, cwd));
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
    const cfg = readConfig(cwd);
    const canAuto =
      unattendedEnabled(cwd) || (!!cfg?.pipeline?.auto_approve_tier0 && Number(s.tier) === 0);
    if (canAuto) {
      s.approved = true;
      s.approvedAt = now();
      s.approvedBy = unattendedEnabled(cwd) ? "unattended" : "tier0-auto";
      clearHumanMessage(s);
      // Fall through: move into the requested stage with approval already recorded.
    } else {
      s.stage = "approval";
      s.status = "waiting-approval";
      setHumanMessage(
        s,
        {
          kind: "approval",
          summary: `Please approve the spec and estimate for “${s.title}”.`,
          body: [
            `Work item \`${s.id}\` is ready for your approval.`,
            "Review the three-line summary, acceptance criteria and estimate in the spec, then approve or reject.",
          ].join("\n"),
          howToAnswer: `Reply on this channel, or run \`/factory-approve ${s.id}\` to approve.`,
          choices: ["Approve", "Reject / needs changes"],
        },
        cwd,
      );
      writeState(s, cwd);
      return { state: s, code: EXIT.approval };
    }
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
      s.status = "waiting";
      setHumanMessage(
        s,
        {
          kind: "decision",
          summary: `Round limit reached on “${s.title}”: ${s.round} of ${limit} rounds used.`,
          body: [
            `Work item \`${s.id}\` has used every review round.`,
            "Choose whether to grant one more build round, accept the current result, or reject the item.",
          ].join("\n"),
          howToAnswer: `Reply on this channel. To grant a round, the host records the answer with \`answer ${id} <qid> <text> --grant-round\` then resumes. Reject with \`reject ${id} <reason>\`.`,
          choices: ["Grant another round", "Accept the current result", "Reject"],
        },
        cwd,
      );
      writeState(s, cwd);
      refuse(`round ${s.round} of ${limit} used; ask the human (\`ask ${id} …\`) or \`fail ${id} <reason>\``);
    }
    s.rework = { round: (s.round ?? 0) + 1, from: revision(cwd), ...why, granted: !!s.reworkGranted, at: now() };
    s.reworkGranted = false;
  } else if (to > from) checkEvidence(s, stage, cwd);
  if (stage === "build" && (to < from || !s.round)) s.round = (s.round ?? 0) + 1;
  if (to < from) clearHandover(s);
  s.stage = stage;
  s.status = "running";
  s.history.push({ at: now(), stage, ...(note ? { note } : {}) });
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function ask(id, question, { choices } = {}, cwd) {
  const s = readState(id, cwd);
  const qid = `Q${s.questions.length + 1}`;
  const opts = choices?.length ? choices : [];
  s.questions.push({ id: qid, question, choices: opts, askedAt: now(), answer: null });
  s.status = "waiting";
  const choiceBlock = opts.length ? `\n\nChoices:\n${opts.map((c, i) => `${i + 1}. ${c}`).join("\n")}\n- Or write your own answer.` : "";
  fs.appendFileSync(path.join(workDir(id, cwd), "questions.md"), `\n## ${qid}\n\n${question}${choiceBlock}\n`);
  setHumanMessage(
    s,
    {
      kind: "answers",
      summary: question,
      body: `Work item \`${s.id}\` (“${s.title}”) needs your answer to ${qid}.`,
      howToAnswer: `Reply on this channel with your choice or free text. The host records it with \`answer ${id} ${qid} <text>\`, then resumes.`,
      choices: opts,
    },
    cwd,
  );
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
  if (s.questions.every((x) => x.answer !== null) && s.status === "waiting") {
    s.status = "running";
    clearHumanMessage(s);
  }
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
  s.approvedBy = s.approvedBy ?? "human";
  clearHumanMessage(s);
  if (s.stage === "approval") {
    s.stage = "build";
    s.round = Math.max(1, s.round ?? 0);
    s.history.push({ at: now(), stage: "build", note: "approved" });
  }
  s.status = "running";
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function spend(id, usd, { minutes = 0, tokens } = {}, cwd) {
  const s = readState(id, cwd);
  s.budget.spentUsd = Math.round((s.budget.spentUsd + Number(usd)) * 100) / 100;
  s.budget.minutes += Number(minutes);
  if (tokens != null && tokens !== "" && Number.isFinite(Number(tokens))) {
    s.budget.tokens = (s.budget.tokens ?? 0) + Number(tokens);
  }
  const ratio = s.budget.spentUsd / s.budget.estimateUsd;
  let code = EXIT.ok;
  let message = null;
  if (ratio >= 1.5) {
    s.status = "budget-stop";
    code = EXIT.budget;
    message = `Stopped: spent $${s.budget.spentUsd} of a $${s.budget.estimateUsd} estimate (150% cap).`;
    setHumanMessage(
      s,
      {
        kind: "budget",
        summary: `Budget stop on “${s.title}”: $${s.budget.spentUsd} of $${s.budget.estimateUsd}.`,
        body: [
          `Work item \`${s.id}\` hit the 150% spend cap.`,
          "Raise the estimate to continue, or stop the item.",
        ].join("\n"),
        howToAnswer: `Reply with a new estimate (the host runs \`raise ${id} <usd> <reason>\` then resumes), or reject the item.`,
        choices: ["Raise the budget", "Stop / reject"],
      },
      cwd,
    );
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
  if (s.status === "budget-stop") {
    s.status = "running";
    clearHumanMessage(s);
  }
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

// ---- Gate ------------------------------------------------------------------------
// Runs the checks the base branch's config names, so a branch can't change the
// checks that judge it. Agents read the short gate-*.md, not the full log.

function commandsFromBase(cwd) {
  if (!vcs.hasGit(cwd)) {
    const cfg = readConfig(cwd);
    return { commands: cfg.commands ?? {}, protectedPaths: cfg.pipeline?.protected_paths, from: "the working tree (no git)" };
  }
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

// Gate commands run through a shell. Bash scripts (.sh) need bash: Node's default shell is
// /bin/sh (often dash), which rejects bashisms when the command is invoked as `sh script.sh`
// or the file is not executable. Run `.sh` paths with `bash <script>` so they work either way.
export function runGateCommand(cmd, cwd) {
  const opts = { cwd: cwd ?? process.cwd(), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 };
  const trimmed = String(cmd).trim();
  const m = trimmed.match(/^((?:\.\/|\/)?[\w./-]+\.sh)(\s+.*)?$/);
  if (m) {
    const script = m[1];
    const args = (m[2] ?? "").trim().split(/\s+/).filter(Boolean);
    return spawnSync("bash", [script, ...args], opts);
  }
  if (/\.sh(\s|$)/.test(trimmed)) {
    return spawnSync(trimmed, { ...opts, shell: "/bin/bash" });
  }
  return spawnSync(trimmed, { ...opts, shell: true });
}

export function gate(id, { sync = false } = {}, cwd) {
  const s = readState(id, cwd);
  const head = revision(cwd);
  if (!head) refuse("the gate needs a revision id for the code: use git, or have the harness set FACTORY_REVISION_CMD to a command that prints one");
  const hasGit = vcs.hasGit(cwd);
  const dir = workDir(id, cwd);
  const round = s.round || 1;
  const rows = [];
  let log = "";
  let failure = null;
  const ref = hasGit ? baseRef(cwd) : null;

  if (sync) {
    // Bringing the work up to date with the base is the harness's job (merge or rebase, its choice).
    // The gate only checks it happened.
    if (!hasGit) rows.push(["contains the base", "not checked", "no git: the harness vouches the workspace is up to date"]);
    else {
      const has = spawnSync("git", ["merge-base", "--is-ancestor", ref, "HEAD"], { cwd: cwd ?? process.cwd() }).status === 0;
      rows.push([`contains ${ref}`, has ? "pass" : "fail", ""]);
      if (!has)
        failure = {
          name: "sync",
          output: `The work doesn't contain ${ref}. Bring it up to date with the base (merge or rebase), resolve any conflicts, and run the gate again.`,
        };
      else if (s.gate?.result === "PASS" && s.gate.commit === head) {
        // Already up to date and unchanged since the last passing gate: its result stands.
        const name = `gate-r${round}-synced`;
        fs.writeFileSync(
          path.join(dir, `${name}.md`),
          [`GATE: PASS`, `COMMIT: ${head}`, `ROUND: ${round}`, `SYNCED: yes`, "", "## Summary", "", `- The work already contains ${ref} and hasn't changed since \`${s.gate.file}\` passed; that result stands`, ""].join("\n"),
        );
        s.gate = { ...s.gate, synced: true, at: now(), file: `${name}.md` };
        writeState(s, cwd);
        return { state: s, code: EXIT.ok, message: `GATE: PASS (synced; reused ${s.gate.file.replace("-synced", "")})` };
      }
    }
  }

  if (hasGit) {
    const dirty = git(cwd, "status", "--porcelain")
      .out.split("\n")
      .filter(Boolean)
      .map((l) => l.slice(3))
      .filter((f) => !isFactoryRecord(f, cwd));
    if (dirty.length) {
      rows.push(["clean tree", "fail", `${dirty.length} uncommitted file(s)`]);
      failure ??= { name: "clean tree", output: `Commit these first:\n${dirty.join("\n")}` };
    }
  } else rows.push(["clean tree", "not checked", "no git"]);

  const { commands, protectedPaths, from } = commandsFromBase(cwd);
  const protectedList = Array.isArray(protectedPaths) && protectedPaths.length ? protectedPaths : DEFAULT_PROTECTED;
  if (hasGit) {
    const touched = changedFiles(cwd, ref).filter((f) => matches(f, protectedList));
    if (touched.length) {
      rows.push(["protected paths", "fail", touched.join(", ")]);
      failure ??= { name: "protected paths", output: `The branch changes protected files:\n${touched.join("\n")}\nChange these through /factory-update on the base branch.` };
    } else rows.push(["protected paths", "pass", ""]);
    const floor = floorFindings(cwd, ref);
    if (floor.length) {
      rows.push(["quality floor", "fail", `${floor.length} finding(s)`]);
      failure ??= {
        name: "quality floor",
        output: [
          "The branch lowers the quality floor. Fix each of these without suppressing, skipping or deleting checks:",
          ...floor.map((x) => `- ${x.rule}: ${x.file}${x.line ? `:${x.line}` : ""} ${x.text}`),
          "If one is genuinely needed, ask the human: an exception goes in .factory/knowledge/exceptions.md on the base branch, through /factory-update.",
        ].join("\n"),
      };
    } else rows.push(["quality floor", "pass", ""]);
  } else {
    rows.push(["protected paths", "not checked", "no git"]);
    rows.push(["quality floor", "not checked", "no git"]);
  }

  // Check for unknown command keys with non-empty values - those would be silently skipped.
  // Empty unknown keys (like `coverage: ""` from old templates) are harmless and allowed.
  const unknownKeys = Object.keys(commands).filter((k) => !COMMAND_ORDER.includes(k) && commands[k]);
  if (unknownKeys.length) {
    rows.push(["unknown commands", "fail", unknownKeys.join(", ")]);
    failure ??= {
      name: "unknown commands",
      output: `The config has command keys the gate does not run: ${unknownKeys.join(", ")}. ` +
        `The gate runs only: ${COMMAND_ORDER.join(", ")}. ` +
        `Move the command into one of these keys, or remove the key if the check is not needed.`,
    };
  }

  if (!failure) {
    for (const name of COMMAND_ORDER) {
      const cmd = commands[name];
      if (!cmd || typeof cmd !== "string") {
        rows.push([name, "not configured", ""]);
        continue;
      }
      const t0 = Date.now();
      const r = runGateCommand(cmd, cwd);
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
  const commit = head;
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
  clearHandover(s);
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
  if (vcs.hasGit(cwd)) {
    const files = changedFiles(cwd, baseRef(cwd)).filter((f) => !isFactoryRecord(f, cwd));
    const hit = files.filter((f) => matches(f, p.escalate_paths));
    if (hit.length) reasons.push(`changes escalated paths: ${hit.slice(0, 8).join(", ")}${hit.length > 8 ? ` and ${hit.length - 8} more` : ""}`);
    const limit = Number(p.escalate_over_lines);
    const size = limit > 0 ? changedLines(cwd, baseRef(cwd)) : 0;
    if (limit > 0 && size > limit) reasons.push(`changes ${size} lines outside tests and lockfiles (over ${limit})`);
  } else if ((p.escalate_paths ?? []).length) reasons.push("can't list the changed files without git, so escalated paths can't be ruled out");
  if (!s.gate?.synced || !gateHolds(s, cwd)) reasons.push("no passing gate after syncing with the base branch");
  const h = header(path.join(dir, "review.md"));
  if (Number(h.CRITICAL) || Number(h.HIGH)) reasons.push("open critical or high review findings");
  const rowsNow = testRows(path.join(dir, "test-results.md"));
  if (rowsNow.some((r) => r.includes("fail"))) reasons.push("failed test rows");
  if (rowsNow.some((r) => r.includes("blocked"))) reasons.push("blocked test rows: some criteria couldn't be tested");
  if (p.escalate_over_estimate && s.budget.spentUsd > s.budget.estimateUsd)
    reasons.push(`spend $${s.budget.spentUsd} is over the $${s.budget.estimateUsd} estimate`);
  const verdict = reasons.length ? "ESCALATE" : "PASS";
  const commit = revision(cwd) ?? "";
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
  const base = readConfig(cwd)?.pipeline?.base_branch || "main";
  const unattended = unattendedEnabled(cwd);
  const prBase = s.delivery?.base;
  const prBaseOk =
    prBase &&
    normalizeBranchName(prBase) === normalizeBranchName(base) &&
    !unattendedTargetUnsafe(prBase, cwd);
  const canAutoMerge =
    unattended && verdict === "PASS" && !unattendedTargetUnsafe(base, cwd) && prBaseOk && p.mode !== "off";
  if (canAutoMerge) {
    clearHumanMessage(s);
  } else if (p.mode !== "off") {
    // Always emit a relayable message when a person must decide the merge — never stop silently.
    const reasonLines = reasons.length ? reasons.map((r) => `- ${r}`).join("\n") : "- Every merge-policy rule passed; mode still asks you.";
    setHumanMessage(
      s,
      {
        kind: verdict === "ESCALATE" ? "decision" : "merge",
        summary:
          verdict === "ESCALATE"
            ? `Merge of “${s.title}” needs your decision (${reasons[0] ?? "escalated"}).`
            : `Merge ${s.pr ?? "the delivery"} for “${s.title}”?`,
        body: [
          `Work item \`${s.id}\` is at ship.`,
          s.pr ? `Delivery: ${s.pr}` : "Delivery is ready; reference will appear once opened.",
          `Base branch: \`${base}\`${unattended && unattendedTargetUnsafe(base, cwd) ? " (protected or default unconfirmed — unattended mode never merges here)" : ""}.`,
          prBase ? `Pull request base: \`${prBase}\`.` : "Pull request base was not recorded; unattended mode cannot merge until it is.",
          "",
          "Policy check:",
          reasonLines,
        ].join("\n"),
        howToAnswer: s.pr
          ? `Reply “Merge” or “Not yet”. On Merge the host records the answer and runs \`merge ${id} --human\`, then merges.`
          : `Reply with your decision on this channel. The host records it and resumes \`/factory-resume ${id}\`.`,
        choices: ["Merge", "Not yet"],
      },
      cwd,
    );
  }
  writeState(s, cwd);
  return { state: s, code: EXIT.ok, message: `RULES: ${verdict}${reasons.length ? ` (${reasons.join("; ")})` : ""} · mode ${p.mode}` };
}

// A new gate or a rework round voids a merge clearance and an outstanding delivery request.
function clearHandover(s) {
  delete s.mergeApproved;
  if (s.status === "waiting-merge" || s.status === "waiting-delivery") s.status = "running";
}

// Hands the change over for delivery. The harness opens it (a PR, a merge request, a patch) with
// whatever it has, then records the reference with `delivered`.
export function deliver(id, cwd) {
  const s = readState(id, cwd);
  if (s.stage !== "ship") refuse(`${id} is at ${s.stage}; only a shipped item can be delivered`);
  if (!s.gate?.synced || !gateHolds(s, cwd)) refuse(`run \`gate ${id} --sync\` first: delivery needs a passing gate on the code as it is, up to date with the base`);
  const dir = workDir(id, cwd);
  const evidenceDir = path.join(dir, "evidence");
  const cfg = readConfig(cwd);
  const d = {
    id,
    title: s.title,
    revision: s.gate.commit,
    base: cfg?.pipeline?.base_branch || "main",
    branch: vcs.branch(cwd),
    description: path.join(dir, "explainer.md"),
    evidence: fs.existsSync(evidenceDir) ? fs.readdirSync(evidenceDir).sort().map((f) => path.join(evidenceDir, f)) : [],
    source: s.source,
    at: now(),
  };
  atomicWrite(path.join(dir, "delivery.json"), JSON.stringify(d, null, 2) + "\n");
  s.delivery = { requestedAt: d.at, revision: d.revision, ref: s.pr ?? null };
  s.status = "waiting-delivery";
  writeState(s, cwd);
  return {
    state: s,
    code: EXIT.ok,
    message: `Ready to deliver: open ${d.branch ? `${d.branch} into ${d.base}` : "the change"} titled "${d.title}", with ${d.description} as the description and the evidence attached, then \`delivered ${id} <reference> --base <pr-base>\``,
  };
}

// The harness reports where the change was delivered: a PR URL, a merge request id, a patch reference.
// `--base` is the branch the pull request actually targets; unattended merge requires it.
export function delivered(id, ref, cwd, { base } = {}) {
  if (!ref || !String(ref).trim()) refuse(`\`delivered ${id}\` needs the delivery's reference, such as the PR URL`);
  const s = readState(id, cwd);
  if (s.stage !== "ship") refuse(`${id} is at ${s.stage}; only a shipped item can be delivered`);
  s.pr = String(ref).trim();
  s.delivery = {
    ...(s.delivery ?? {}),
    ref: s.pr,
    deliveredAt: now(),
    ...(base ? { base: String(base).trim() } : {}),
  };
  if (s.status === "waiting-delivery") s.status = "running";
  s.history.push({ at: now(), stage: "ship", note: `delivered ${s.pr}${base ? ` into ${base}` : ""}` });
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

// Authorises the merge: in auto mode on the policy and the approver; in unattended mode when
// rules PASS and the base is not protected (never main/production); otherwise on the human's yes
// recorded after the latest decide. The harness merges and reports it with `merged`.
export function merge(id, { human = false } = {}, cwd) {
  const s = readState(id, cwd);
  const dir = workDir(id, cwd);
  const p = readPolicy(cwd);
  const cfg = readConfig(cwd);
  const base = cfg?.pipeline?.base_branch || "main";
  const unattended = unattendedEnabled(cwd);
  const prBase = s.delivery?.base;
  const askHuman = (why) => {
    setHumanMessage(
      s,
      {
        kind: "merge",
        summary: `Merge of “${s.title}” needs your decision.`,
        body: [
          `Work item \`${s.id}\` cannot be auto-merged.`,
          why,
          s.pr ? `Delivery: ${s.pr}` : "",
          `Configured base: \`${base}\`.`,
          prBase ? `Pull request base: \`${prBase}\`.` : "Pull request base was not recorded.",
        ]
          .filter(Boolean)
          .join("\n"),
        howToAnswer: `Reply “Merge” or “Not yet”. On Merge the host records the answer and runs \`merge ${id} --human\`, then merges.`,
        choices: ["Merge", "Not yet"],
      },
      cwd,
    );
    writeState(s, cwd);
    refuse(why);
  };
  if (p.mode === "off") refuse("merge-policy mode is off: the human merges, and the harness records it with `merged`");
  if (!human && unattended) {
    const unsafeBase = unattendedTargetUnsafe(base, cwd);
    if (unsafeBase) askHuman(`${unsafeBase}; ask the human, then \`merge ${id} --human\` on their yes`);
    if (!prBase)
      askHuman(`unattended merge needs the pull request's base branch; record it with \`delivered ${id} <ref> --base <branch>\``);
    const unsafePr = unattendedTargetUnsafe(prBase, cwd);
    if (unsafePr) askHuman(`${unsafePr}; the pull request targets a protected, default, or unconfirmed branch`);
    if (normalizeBranchName(prBase) !== normalizeBranchName(base))
      askHuman(`the pull request targets ${prBase}, which differs from the configured base ${base}`);
  }
  const unattendedMayMerge = unattended && !unattendedTargetUnsafe(base, cwd);
  if (!human && p.mode !== "auto" && !unattendedMayMerge)
    refuse(`merge-policy mode is ${p.mode}: ask the human, then \`merge ${id} --human\` on their yes`);
  if (s.stage !== "ship") refuse(`${id} is at ${s.stage}; only a shipped item can be merged`);
  if (!s.pr) refuse(`nothing delivered yet: \`deliver ${id}\`, then the harness records \`delivered ${id} <reference>\``);
  if (!s.decision) refuse(`run \`decide ${id}\` first`);
  if (s.gate?.commit && s.decision.commit && s.decision.commit !== s.gate.commit)
    refuse(`the code changed since \`decide ${id}\`; decide again, and ask again if the human must say yes`);
  let by = "policy";
  if (human) {
    const yes = (s.questions ?? []).some((q) => q.answer !== null && q.answeredAt > s.decision.at);
    if (!yes) refuse(`no answer from the human since the last decide; ask with \`ask ${id} …\` and record it with \`answer\``);
    by = "human";
  } else if (unattendedMayMerge && p.mode !== "auto") {
    // Unattended can clear a merge into test (or any non-protected base) when rules PASS.
    if (s.decision.rules !== "PASS") refuse("the merge policy escalated; ask the human");
    by = "unattended";
  } else {
    if (s.decision.rules !== "PASS") refuse("the merge policy escalated; ask the human");
    const d = fs.existsSync(path.join(dir, "decision.md")) ? fs.readFileSync(path.join(dir, "decision.md"), "utf8").split("\n")[0].trim() : "";
    if (d !== "APPROVE") refuse(`decision.md starts with ${JSON.stringify(d)}, not APPROVE`);
    by = "policy";
  }
  if (!s.gate?.synced || !gateHolds(s, cwd)) refuse(`run \`gate ${id} --sync\` again: the code changed since the last synced gate`);
  s.mergeApproved = { by, ref: s.pr, method: p.merge_method || "squash", revision: s.gate.commit, at: now(), base: prBase || base };
  clearHumanMessage(s);
  s.status = "waiting-merge";
  writeState(s, cwd);
  return { state: s, code: EXIT.ok, message: `Cleared to merge ${s.pr} into ${base} (${s.mergeApproved.method}, by ${by}). The harness merges it, then \`merged ${id}\`.` };
}

export const DONE_NOTE =
  "The work item is done and ends here. Report the result and anything left open as notes. Offer no follow-up and start nothing new until the human asks for it.";

// The harness reports the delivery merged, whoever merged it.
export function merged(id, cwd) {
  const s = readState(id, cwd);
  if (s.stage !== "ship") refuse(`${id} is at ${s.stage}; only a shipped item can be merged`);
  if (!s.pr) refuse(`nothing delivered yet; record the delivery with \`delivered ${id} <reference>\` first`);
  s.merged = { at: now(), by: s.mergeApproved?.by ?? "human", ref: s.pr };
  s.stage = "done";
  s.status = "done";
  clearHumanMessage(s);
  s.history.push({ at: now(), stage: "done", note: `merged ${s.pr}` });
  writeState(s, cwd);
  return { state: s, code: EXIT.ok, message: `Merged ${s.pr}. ${DONE_NOTE}` };
}

// Approved merges the guard lets through: the harness merges exactly what the engine cleared.
export function approvedMerges(cwd) {
  try {
    return listItems(cwd)
      .filter((x) => x.status === "waiting-merge" && x.mergeApproved?.ref)
      .filter((x) => !(x.mergeApproved.by === "unattended" && unattendedTargetUnsafe(x.mergeApproved.base, cwd)))
      .flatMap((x) => [x.mergeApproved.ref, x.mergeApproved.ref.match(/\/pull\/(\d+)/)?.[1]].filter(Boolean));
  } catch {
    return [];
  }
}

// Older name for `delivered`.
export function setPr(id, pr, cwd) {
  return delivered(id, pr, cwd);
}

// Finishes an item the factory won't merge: merge policy off, or the PR left with the human.
export function done(id, { pr } = {}, cwd) {
  const s = readState(id, cwd);
  if (s.stage !== "ship") refuse(`${id} is at ${s.stage}; only a shipped item can be done`);
  if (!s.pr && !pr && !gateHolds(s, cwd)) refuse(`the gate no longer matches the code; run \`gate ${id} --sync\``);
  s.stage = "done";
  s.status = "done";
  if (pr) s.pr = pr;
  clearHumanMessage(s);
  s.history.push({ at: now(), stage: "done" });
  writeState(s, cwd);
  return { state: s, code: EXIT.ok, message: DONE_NOTE };
}

export function reject(id, reason, cwd) {
  const s = readState(id, cwd);
  fs.writeFileSync(path.join(workDir(id, cwd), "rejection.md"), `# Rejected: ${s.title}\n\n${reason}\n`);
  s.status = "rejected";
  s.rejection = reason;
  clearHumanMessage(s);
  s.history.push({ at: now(), stage: s.stage, note: "rejected" });
  writeState(s, cwd);
  return { state: s, code: EXIT.ok };
}

export function fail(id, reason, cwd) {
  const s = readState(id, cwd);
  s.status = "failed";
  s.failure = reason;
  clearHumanMessage(s);
  writeState(s, cwd);
  return { state: s, code: EXIT.failed };
}

export function listItems(cwd) {
  const dir = path.join(stateDir(cwd), "work");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((d) => fs.existsSync(path.join(dir, d, "status.json")))
    .map((d) => readState(d, cwd));
}

export function waitingOn(s, cwd) {
  if (s.status === "waiting-approval") return "your approval of the spec and estimate";
  if (s.status === "budget-stop") return "a raised budget";
  const open = (s.questions ?? []).filter((q) => q.answer === null);
  if (open.length) return `answers to ${open.map((q) => q.id).join(", ")}`;
  if (s.status === "waiting-delivery") return "delivery of the change";
  if (s.status === "waiting-merge") return `the merge of ${s.pr}`;
  if (s.roundsExhausted && s.message) return "a decision on the round limit";
  if (s.stage === "ship" && s.status !== "done" && s.decision) {
    if (s.decision.rules === "PASS" && s.decision.mode === "auto") return null;
    // Unattended may clear a PASS merge into a non-protected base without asking.
    const cfgBase = cwd ? readConfig(cwd)?.pipeline?.base_branch || "main" : "main";
    const prBase = s.delivery?.base;
    if (
      s.decision.rules === "PASS" &&
      cwd &&
      unattendedEnabled(cwd) &&
      !unattendedTargetUnsafe(cfgBase, cwd) &&
      prBase &&
      !unattendedTargetUnsafe(prBase, cwd) &&
      normalizeBranchName(prBase) === normalizeBranchName(cfgBase)
    )
      return null;
    return "your merge";
  }
  return null;
}

// What the item needs from the harness right now, as data, so a harness never has to read prose.
export function handoff(id, cwd) {
  const s = readState(id, cwd);
  const open = (s.questions ?? []).filter((q) => q.answer === null);
  let needs = "nothing";
  let next = `/factory-resume ${id}`;
  let delivery = null;
  if (s.status === "done") (needs = "nothing"), (next = null);
  else if (s.status === "rejected" || s.status === "failed") (needs = "nothing"), (next = null);
  else if (s.status === "waiting-approval") (needs = "approval"), (next = `/factory-approve ${id}`);
  else if (s.status === "budget-stop") needs = "budget";
  else if (open.length) needs = "answers";
  else if (s.roundsExhausted && s.message) (needs = "answers"), (next = `/factory-resume ${id}`);
  else if (s.status === "waiting-delivery") {
    needs = "delivery";
    const f = path.join(workDir(id, cwd), "delivery.json");
    delivery = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
  }   else if (s.status === "waiting-merge") (needs = "merge"), (next = null);
  // Delivered and waiting on the human, with nothing asked: watch the delivery, don't resume.
  else if (waitingOn(s, cwd) === "your merge") (needs = "review"), (next = null);
  const t = timing(s);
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
    delivery,
    merge: s.status === "waiting-merge" ? s.mergeApproved : null,
    // Relayable message for the human. When present and needs is approval/answers/budget/review,
    // the host delivers it (Grok Bot app, ticket comment, chat) and waits — never stop silently.
    message: s.message ?? null,
    waitingOn: waitingOn(s, cwd),
    next,
    timing: {
      totalElapsed: formatElapsed(t.totalMs),
      totalMs: t.totalMs,
      tokens: t.tokens,
      tokensStatus: t.tokensStatus,
      stages: t.stages.map((x) => ({ stage: x.stage, elapsed: formatElapsed(x.elapsedMs), elapsedMs: x.elapsedMs })),
    },
  };
}

// Items waiting on the human (not on the harness). /factory-run starts no new ticket while this
// reaches `pipeline.wip_limit` (default 2; 0 turns the cap off), so work doesn't pile up unreviewed.
export function wip(cwd) {
  const limit = Number(readConfig(cwd)?.pipeline?.wip_limit ?? 2);
  const waiting = listItems(cwd)
    .filter((s) => !["done", "rejected", "failed", "waiting-delivery", "waiting-merge"].includes(s.status) && waitingOn(s, cwd))
    .map((s) => ({ id: s.id, title: s.title, waitingOn: waitingOn(s, cwd) }));
  return { limit, waiting, full: limit > 0 && waiting.length >= limit };
}

export function formatStatus(s, { brief = false, cwd } = {}) {
  const b = s.budget;
  const wait = waitingOn(s, cwd);
  const t = timing(s);
  const tokensLine = t.tokensStatus === "recorded" ? `${t.tokens} tokens` : "tokens unavailable";
  if (brief)
    return `${s.id} · ${s.stage} · ${s.status}${wait ? ` · waiting on ${wait}` : ""} · $${b.spentUsd}/$${b.estimateUsd} · ${formatElapsed(t.totalMs)} · ${tokensLine}`;
  return [
    `${s.id} · ${s.title}`,
    `  stage ${s.stage} · ${s.status} · tier ${s.tier}${s.approved ? ` · approved${s.approvedBy ? ` (${s.approvedBy})` : ""}` : ""}${s.round ? ` · round ${s.round}` : ""}`,
    `  budget $${b.spentUsd} of $${b.estimateUsd} · ${b.minutes} min · elapsed ${formatElapsed(t.totalMs)} · ${tokensLine}`,
    ...(s.gate ? [`  gate ${s.gate.result}${s.gate.synced ? " (synced)" : ""}${s.gate.failedAt ? ` at ${s.gate.failedAt}` : ""}`] : []),
    ...(wait ? [`  waiting on ${wait}`] : []),
    ...(s.message ? [`  message for ${s.message.to}: ${s.message.summary}`] : []),
    ...(s.pr ? [`  PR ${s.pr}`] : []),
  ].join("\n");
}

// ---- Board -----------------------------------------------------------------------
// The engine rewrites <state dir>/board.json on every state change, so any host that
// calls the engine keeps the dashboard current. `board` serves it locally.

const BOARD_FILES = /\.(md|json|log)$/;

export function writeBoard(cwd) {
  const fdir = stateDir(cwd);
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
      waitingOn: waitingOn(s, cwd),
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
  const fdir = stateDir(cwd);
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
  [/\bgh\s+pr\s+merge\b/, "merging a PR the engine hasn't cleared (`merge <id>` checks the merge policy first)"],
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

export function guard(command, { approvedMerges: cleared = [] } = {}) {
  for (const seg of commandSegments(command)) {
    if (/\bgh\s+pr\s+merge\b/.test(seg)) {
      const target = seg.match(/\bgh\s+pr\s+merge\s+(\S+)/)?.[1];
      if (target && cleared.some((c) => c === target || target.endsWith(`/pull/${c}`))) continue;
    }
    for (const [re, why] of BLOCKED) if (re.test(seg)) return { blocked: true, why };
  }
  return { blocked: false };
}

// ---- Factory refresh -------------------------------------------------------------
// For hosts without a plugin manager (Grok Build, GrokBot), the factory is a git clone at ~/.gvs-factory.
// This refreshes it from origin/main when the clone is clean and can fast-forward.
// Returns { refreshed, skipped, reason, message } where:
//   refreshed: true if updated, false otherwise
//   skipped: true if refresh was skipped but the run should continue (dirty, diverged, up to date)
//   reason: why refresh was skipped or failed
// Exit code: 0 for success or expected skip, 1 for failure (not found, not a repo, fetch/merge failed)

const DEFAULT_FACTORY_DIR = path.join(process.env.HOME ?? "", ".gvs-factory");

export function refreshFactory(factoryDir = DEFAULT_FACTORY_DIR) {
  // Failures: conditions that should stop the run
  if (!fs.existsSync(factoryDir)) return { refreshed: false, skipped: false, reason: "not found", message: `Factory clone not found at ${factoryDir}` };
  if (!fs.existsSync(path.join(factoryDir, ".git"))) return { refreshed: false, skipped: false, reason: "not a repo", message: `${factoryDir} is not a git repository` };
  // Skips: conditions where we continue with the installed version
  const dirty = git(factoryDir, "status", "--porcelain").out.trim();
  if (dirty) return { refreshed: false, skipped: true, reason: "dirty", message: `Factory clone has local changes; continuing with installed version` };
  const fetch = git(factoryDir, "fetch", "origin", "main");
  if (!fetch.ok) return { refreshed: false, skipped: false, reason: "fetch failed", message: `Failed to fetch origin/main: ${fetch.err}` };
  const local = git(factoryDir, "rev-parse", "HEAD").out;
  const remote = git(factoryDir, "rev-parse", "origin/main").out;
  if (local === remote) return { refreshed: false, skipped: true, reason: "up to date", message: "Factory clone is already up to date with origin/main" };
  const canFF = git(factoryDir, "merge-base", "--is-ancestor", "HEAD", "origin/main").ok;
  if (!canFF) return { refreshed: false, skipped: true, reason: "diverged", message: "Factory clone has diverged from origin/main; continuing with installed version" };
  const merge = git(factoryDir, "merge", "--ff-only", "origin/main");
  if (!merge.ok) return { refreshed: false, skipped: false, reason: "merge failed", message: `Failed to fast-forward: ${merge.err}` };
  const newHead = git(factoryDir, "rev-parse", "--short", "HEAD").out;
  return { refreshed: true, skipped: false, reason: "updated", from: local.slice(0, 7), to: newHead, message: `Factory updated from ${local.slice(0, 7)} to ${newHead}` };
}

// ---- Doctor: dependency checks ---------------------------------------------------
// Reports which dependencies are present, missing, or too old, with guidance on each.
// Never installs anything. Suggests user-local installs, never Homebrew.

function getVersion(cmd, args, extract) {
  try {
    const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 10000 });
    if (r.status !== 0) return null;
    return extract ? extract(r.stdout ?? "") : (r.stdout ?? "").trim();
  } catch {
    return null;
  }
}

function checkNode() {
  const version = getVersion("node", ["--version"], (s) => s.trim().replace(/^v/, ""));
  if (!version) return { status: "missing", message: "Node.js is not installed" };
  const major = parseInt(version.split(".")[0], 10);
  if (major < 20) return { status: "too-old", version, message: `Node.js ${version} is too old (requires 20+)` };
  return { status: "ok", version, message: `Node.js ${version}` };
}

function checkGit() {
  const version = getVersion("git", ["--version"], (s) => s.match(/git version ([\d.]+)/)?.[1]);
  if (!version) return { status: "missing", message: "git is not installed (optional: use FACTORY_REVISION_CMD for non-git)" };
  return { status: "ok", version, message: `git ${version}` };
}

function checkGh() {
  const version = getVersion("gh", ["--version"], (s) => s.match(/gh version ([\d.]+)/)?.[1]);
  if (!version) return { status: "missing", message: "gh CLI is not installed (optional: needed for GitHub PRs and Issues)" };
  const auth = spawnSync("gh", ["auth", "status"], { encoding: "utf8", timeout: 10000 });
  if (auth.status !== 0) return { status: "not-configured", version, message: `gh ${version} is installed but not authenticated` };
  return { status: "ok", version, message: `gh ${version} (authenticated)` };
}

function checkGitleaks() {
  const version = getVersion("gitleaks", ["version"], (s) => s.match(/v?([\d.]+)/)?.[1]);
  if (!version) return { status: "missing", message: "gitleaks is not installed (required for secret scanning)" };
  return { status: "ok", version, message: `gitleaks ${version}` };
}

function checkSemgrep() {
  const version = getVersion("semgrep", ["--version"], (s) => s.trim());
  if (!version) return { status: "missing", message: "semgrep is not installed (required for code scanning)" };
  return { status: "ok", version, message: `semgrep ${version}` };
}

function checkPython() {
  for (const cmd of ["python3", "python"]) {
    const version = getVersion(cmd, ["--version"], (s) => s.match(/Python ([\d.]+)/)?.[1]);
    if (version) {
      const parts = version.split(".").map((x) => parseInt(x, 10));
      if (parts[0] >= 3 && parts[1] >= 10) return { status: "ok", version, message: `Python ${version} (for semgrep)` };
      return { status: "too-old", version, message: `Python ${version} is too old (semgrep needs 3.10+)` };
    }
  }
  return { status: "missing", message: "Python 3.10+ not installed (needed for semgrep)" };
}

function dockerInfo() {
  const direct = spawnSync("docker", ["info"], { encoding: "utf8", timeout: 10000 });
  if (direct.status === 0) return { ok: true, via: "docker" };
  // Shared Linux hosts often expose Docker only through passwordless sudo.
  const viaSudo = spawnSync("sudo", ["-n", "docker", "info"], { encoding: "utf8", timeout: 10000 });
  if (viaSudo.status === 0) return { ok: true, via: "sudo" };
  return { ok: false, via: null };
}

function checkDocker(cwd) {
  const hasDockerfile = fs.existsSync(path.join(cwd, "Dockerfile"));
  const hasCompose = ["compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"].some((f) => fs.existsSync(path.join(cwd, f)));
  const needed = hasDockerfile || hasCompose;

  const version =
    getVersion("docker", ["--version"], (s) => s.match(/Docker version ([\d.]+)/)?.[1]) ||
    getVersion("sudo", ["-n", "docker", "--version"], (s) => s.match(/Docker version ([\d.]+)/)?.[1]);
  if (!version) {
    if (needed) return { status: "missing", message: "Docker is not installed (required: this repo has Dockerfile or compose)" };
    return { status: "not-needed", message: "Docker is not installed (not needed: no Dockerfile or compose)" };
  }
  const info = dockerInfo();
  if (!info.ok) {
    if (needed) return { status: "not-running", version, message: `Docker ${version} is installed but not running (required for this repo)` };
    return { status: "not-running", version, message: `Docker ${version} is installed but not running` };
  }
  if (info.via === "sudo") {
    return { status: "ok", version, via: "sudo", message: `Docker ${version} (available via sudo -n docker)` };
  }
  return { status: "ok", version, via: "docker", message: `Docker ${version} (running)` };
}

function checkTrivy(cwd) {
  const hasDockerfile = fs.existsSync(path.join(cwd, "Dockerfile"));
  const hasCompose = ["compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"].some((f) => fs.existsSync(path.join(cwd, f)));
  const needed = hasDockerfile || hasCompose;
  
  const version = getVersion("trivy", ["--version"], (s) => s.match(/Version: ([\d.]+)/)?.[1]);
  if (!version) {
    if (needed) return { status: "missing", message: "trivy is not installed (required for container scanning when Docker is used)" };
    return { status: "not-needed", message: "trivy is not installed (not needed: no Dockerfile or compose)" };
  }
  return { status: "ok", version, message: `trivy ${version}` };
}

function checkIntake(cwd) {
  const configFile = path.join(factoryDir(cwd), "config.yaml");
  if (!fs.existsSync(configFile)) return { status: "not-configured", message: "No .factory/config.yaml (run /factory-initialize)" };
  const cfg = readConfig(cwd);
  const mode = cfg?.intake?.mode || "manual";
  const sources = cfg?.intake?.sources || [];
  return { status: "ok", message: `Intake: ${mode} mode, sources: ${sources.join(", ") || "none"}` };
}

export function doctor(cwd = process.cwd()) {
  const checks = [
    { name: "node", ...checkNode(), required: true, install: "https://nodejs.org/ or nvm (https://github.com/nvm-sh/nvm)" },
    { name: "git", ...checkGit(), required: false, install: "https://git-scm.com/downloads (or use FACTORY_REVISION_CMD)" },
    { name: "gitleaks", ...checkGitleaks(), required: false, install: "https://github.com/gitleaks/gitleaks/releases (download binary to ~/.local/bin)" },
    { name: "semgrep", ...checkSemgrep(), required: false, install: "pip install semgrep (into ~/.local/bin or a venv)" },
    { name: "python", ...checkPython(), required: false, install: "https://www.python.org/downloads/ (needed only for semgrep)" },
    { name: "gh", ...checkGh(), required: false, install: "https://cli.github.com/ (then 'gh auth login')" },
    { name: "docker", ...checkDocker(cwd), required: false, install: "https://docs.docker.com/get-docker/" },
    { name: "trivy", ...checkTrivy(cwd), required: false, install: "https://aquasecurity.github.io/trivy/latest/getting-started/installation/" },
    { name: "intake", ...checkIntake(cwd), required: false, install: "Run /factory-initialize to set up the project" },
  ];
  
  const issues = checks.filter((c) => c.status !== "ok" && c.status !== "not-needed");
  const requiredIssues = issues.filter((c) => c.required);
  
  return {
    checks,
    issues,
    hasRequiredIssues: requiredIssues.length > 0,
    summary: requiredIssues.length > 0
      ? `${requiredIssues.length} required dependency issue(s) found`
      : issues.length > 0
        ? `All required dependencies OK; ${issues.length} optional issue(s)`
        : "All dependencies OK",
  };
}

export function formatDoctor(result) {
  const lines = ["## Factory Doctor", ""];
  const statusIcon = (s) => {
    if (s === "ok") return "✓";
    if (s === "not-needed") return "○";
    if (s === "missing" || s === "too-old") return "✗";
    return "!";
  };
  
  for (const c of result.checks) {
    const icon = statusIcon(c.status);
    const req = c.required ? " (required)" : "";
    lines.push(`${icon} ${c.name}: ${c.message}${req}`);
    if (c.status !== "ok" && c.status !== "not-needed" && c.install) {
      lines.push(`    Install: ${c.install}`);
    }
  }
  
  lines.push("");
  lines.push(result.summary);
  
  if (result.hasRequiredIssues || result.issues.length > 0) {
    lines.push("");
    if (result.hasRequiredIssues) {
      lines.push("Node 20+ is required. The factory cannot run without it.");
    } else {
      lines.push("Reduced mode: continuing with missing optional dependencies.");
      const scannerIssues = result.issues.filter(c => c.name === "gitleaks" || c.name === "semgrep");
      const gitIssue = result.issues.find(c => c.name === "git");
      if (scannerIssues.length > 0) {
        const names = scannerIssues.map(c => c.name).join(", ");
        lines.push(`  - Missing ${names}: verification will be INCOMPLETE (not PASS). Install to complete verification.`);
      }
      if (gitIssue) {
        lines.push("  - Missing git: version-control checks will be skipped; use FACTORY_REVISION_CMD for non-git repos.");
      }
    }
    lines.push("");
    lines.push("Do not use Homebrew on multi-account Macs (permission issues).");
    lines.push("Install binaries to ~/.local/bin or use official standalone downloads.");
  }
  
  return lines.join("\n");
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
    else if (r.state) console.log(formatStatus(r.state, { brief: true, cwd: process.cwd() }));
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
      if (flags.json) console.log(JSON.stringify(items.map((s) => ({ ...s, timing: timing(s) })), null, 2));
      else
        console.log(
          items.length
            ? items.map((s) => formatStatus(s, { brief: !!flags.brief, cwd: process.cwd() })).join(flags.brief ? "\n" : "\n\n")
            : "No open work items.",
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
      return out(spend(rest[0], rest[1], { minutes: flags.minutes ?? 0, tokens: flags.tokens }));
    case "raise":
      return out(raise(rest[0], rest[1], rest.slice(2).join(" ")));
    case "gate":
      return out(gate(rest[0], { sync: !!flags.sync }));
    case "deliver":
      return out(deliver(rest[0]));
    case "delivered":
    case "pr":
      return out(delivered(rest[0], rest.slice(1).join(" "), undefined, { base: flags.base }));
    case "merged":
      return out(merged(rest[0]));
    case "migrate-state": {
      const r = migrateState();
      console.log(r.message);
      return 0;
    }
    case "path":
      console.log(rest[0] ? workDir(rest[0]) : stateDir());
      return 0;
    case "wip": {
      const w = wip();
      if (flags.json) console.log(JSON.stringify(w, null, 2));
      else
        console.log(
          w.waiting.length
            ? `${w.waiting.length} item(s) waiting on you (limit ${w.limit || "off"}):\n${w.waiting.map((x) => `- ${x.id}: ${x.waitingOn}`).join("\n")}`
            : "Nothing is waiting on you.",
        );
      return w.full ? EXIT.waiting : 0;
    }
    case "decide":
      return out(decide(rest[0]));
    case "merge":
      return out(merge(rest[0], { human: !!flags.human }));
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
      const g = guard(args.join(" "), { approvedMerges: approvedMerges() });
      if (g.blocked) {
        console.error(`Blocked by factory guardrails: ${g.why}. Ask the user to run it themselves if it's really needed.`);
        return 2;
      }
      return 0;
    }
    case "telemetry":
      telemetry(JSON.parse(rest.join(" ")));
      return 0;
    case "refresh-factory": {
      const r = refreshFactory(rest[0] || undefined);
      if (flags.json) console.log(JSON.stringify(r, null, 2));
      else console.log(r.message);
      // Exit 0 for success or expected skip (dirty, diverged, up to date)
      // Exit 1 for failure (not found, not a repo, fetch/merge failed)
      return r.refreshed || r.skipped ? 0 : 1;
    }
    case "doctor": {
      const r = doctor();
      if (flags.json) console.log(JSON.stringify(r, null, 2));
      else console.log(formatDoctor(r));
      return r.hasRequiredIssues ? 1 : 0;
    }
    default:
      console.error(
        "Usage: factory.mjs <init-profile|migrate-state|path|wip|new|stage|status|handoff|scope|ask|answer|approve|spend|raise|gate|deliver|delivered|decide|merge|merged|reject|done|fail|board|guard|telemetry|refresh-factory|doctor> ...",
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
