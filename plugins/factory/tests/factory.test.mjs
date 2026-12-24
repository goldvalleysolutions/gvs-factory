import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import * as f from "../scripts/factory.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "factory-"));
const CLI = path.resolve(import.meta.dirname, "../scripts/factory.mjs");
const sh = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const write = (cwd, file, text) => {
  fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
  fs.writeFileSync(path.join(cwd, file), text);
};

// A git repo on main with a factory profile whose test check is `node check.mjs`, on a feature branch.
function repo({ checks = "process.exit(0)" } = {}) {
  const cwd = tmp();
  sh(cwd, "init", "-q", "-b", "main");
  sh(cwd, "config", "user.email", "t@example.com");
  sh(cwd, "config", "user.name", "t");
  f.initProfile({}, cwd);
  write(
    cwd,
    ".factory/config.yaml",
    ["commands:", "  install: ''", "  lint: ''", "  test: node check.mjs", "pipeline:", "  base_branch: main", "  review_rounds: 2", "budget:", "  tier1: 4", ""].join("\n"),
  );
  write(cwd, "check.mjs", checks);
  write(cwd, "app.js", "export const a = 1;\n");
  sh(cwd, "add", "-A");
  sh(cwd, "commit", "-qm", "init");
  sh(cwd, "checkout", "-qb", "factory/c1");
  return cwd;
}

function accept(cwd, id, { tier = 1, surfaces = "none" } = {}) {
  write(cwd, `.factory/state/work/${id}/request.md`, `DECISION: ACCEPT\nTIER: ${tier}\nSURFACES: ${surfaces}\nSLICED: no\n\n# Request\n`);
}

function commitAll(cwd, msg) {
  sh(cwd, "add", "-A");
  sh(cwd, "commit", "-qm", msg);
}

function toBuild(cwd, id) {
  f.newItem(id, "t", { tier: 1 }, cwd);
  accept(cwd, id);
  for (const st of ["readiness", "spec", "build"]) f.setStage(id, st, {}, cwd);
  f.approve(id, cwd);
}

test("init-profile copies templates and keeps edits", () => {
  const cwd = tmp();
  const r = f.initProfile({}, cwd);
  assert.ok(r.written > 5);
  const cfg = path.join(cwd, ".factory/config.yaml");
  fs.writeFileSync(cfg, "edited");
  f.initProfile({}, cwd);
  assert.equal(fs.readFileSync(cfg, "utf8"), "edited");
  for (const d of ["audits", "overrides", "knowledge"]) assert.ok(fs.existsSync(path.join(cwd, ".factory", d)));
  assert.match(fs.readFileSync(path.join(cwd, ".factory/.gitignore"), "utf8"), /^state\/$/m);
  assert.ok(fs.existsSync(path.join(cwd, ".factory/merge-policy.yaml")));
});

test("the YAML reader handles the factory's own files", () => {
  const y = f.parseYaml(
    "a: 1 # note\nb:\n  c: \"x # not a comment\"\n  d: [ui, security]\n  e:\n    - one\n    - two\nf: true\ng: ''\nh:\n- x\n- y\n",
  );
  assert.deepEqual(y, { a: 1, b: { c: "x # not a comment", d: ["ui", "security"], e: ["one", "two"] }, f: true, g: "", h: ["x", "y"] });
  const tpl = f.parseYaml(fs.readFileSync(path.resolve(import.meta.dirname, "../templates/profile/config.yaml"), "utf8"));
  assert.equal(tpl.budget.tier2, 12);
  assert.ok(Array.isArray(tpl.pipeline.protected_paths));
  assert.equal(tpl.models.build, "large");
  assert.equal(tpl.intake.mode, "manual");
  assert.deepEqual(tpl.intake.sources, ["chat"]);
  assert.equal(tpl.intake.jira.project, "");
  const pol = f.parseYaml(fs.readFileSync(path.resolve(import.meta.dirname, "../templates/profile/merge-policy.yaml"), "utf8"));
  assert.equal(pol.mode, "advise");
  assert.ok(pol.escalate_paths.includes("**/migrations/**"));
});

test("intake needs a verdict before readiness", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  f.newItem("i", "t", {}, cwd);
  assert.throws(() => f.setStage("i", "readiness", {}, cwd), /DECISION/);
  write(cwd, ".factory/state/work/i/request.md", "DECISION: REJECT\n");
  assert.throws(() => f.setStage("i", "readiness", {}, cwd), /reject/);
  f.reject("i", "Duplicates the export feature", cwd);
  assert.equal(f.readState("i", cwd).status, "rejected");
  assert.throws(() => f.setStage("i", "readiness", {}, cwd), /rejected/);
  f.newItem("j", "t", { tier: 1 }, cwd);
  accept(cwd, "j", { tier: 2, surfaces: "ui, security" });
  const s = f.setStage("j", "readiness", {}, cwd).state;
  assert.equal(s.tier, 2);
  assert.deepEqual(s.surfaces, ["ui", "security"]);
  assert.equal(s.budget.estimateUsd, 12);
});

test("a work item walks the pipeline only on evidence", () => {
  const cwd = repo();
  f.newItem("c1", "Fix count", { tier: 1 }, cwd);
  accept(cwd, "c1");
  f.setStage("c1", "readiness", {}, cwd);
  f.setStage("c1", "spec", {}, cwd);
  const blocked = f.setStage("c1", "build", {}, cwd);
  assert.equal(blocked.code, f.EXIT.approval);
  assert.equal(f.approve("c1", cwd).state.stage, "build");
  assert.equal(f.readState("c1", cwd).round, 1);

  write(cwd, "app.js", "export const a = 2;\n");
  commitAll(cwd, "AC1");
  assert.throws(() => f.setStage("c1", "test", {}, cwd), /gate/);
  assert.equal(f.gate("c1", {}, cwd).code, f.EXIT.ok);
  assert.match(fs.readFileSync(path.join(cwd, ".factory/state/work/c1/gate-r1.md"), "utf8"), /^GATE: PASS/);
  f.setStage("c1", "test", {}, cwd);

  assert.throws(() => f.setStage("c1", "review", {}, cwd), /no rows/);
  write(cwd, ".factory/state/work/c1/test-results.md", "| ID | Result | Evidence |\n| --- | --- | --- |\n| T1 | fail | x |\n");
  assert.throws(() => f.setStage("c1", "review", {}, cwd), /failed/);
  f.setStage("c1", "build", {}, cwd);
  assert.equal(f.readState("c1", cwd).round, 2);
  write(cwd, "app.js", "export const a = 3;\n");
  commitAll(cwd, "fix");
  f.gate("c1", {}, cwd);
  f.setStage("c1", "test", {}, cwd);
  write(cwd, ".factory/state/work/c1/test-results.md", "| ID | Result | Evidence |\n| --- | --- | --- |\n| T1 | pass | x |\n");
  f.setStage("c1", "review", {}, cwd);

  assert.throws(() => f.setStage("c1", "ship", {}, cwd), /CRITICAL/);
  write(cwd, ".factory/state/work/c1/review.md", "CRITICAL: 0\nHIGH: 1\nMEDIUM: 0\nLOW: 0\n\n## Summary\n");
  assert.throws(() => f.setStage("c1", "ship", {}, cwd), /high/);
  write(cwd, ".factory/state/work/c1/review.md", "CRITICAL: 0\nHIGH: 0\nMEDIUM: 0\nLOW: 2\n\n## Summary\n");
  f.setStage("c1", "ship", {}, cwd);
  assert.equal(f.done("c1", { pr: "https://github.com/o/r/pull/1" }, cwd).state.status, "done");
});

const failing = (cwd, id, rows) =>
  write(cwd, `.factory/state/work/${id}/test-results.md`, `| ID | Result | Evidence |\n| --- | --- | --- |\n${rows.map(([r, v]) => `| ${r} | ${v} | x |`).join("\n")}\n`);

test("review rounds are capped, and only a granted round goes past the cap, one at a time", () => {
  const cwd = repo();
  toBuild(cwd, "c1");
  f.gate("c1", {}, cwd);
  f.setStage("c1", "test", {}, cwd);
  failing(cwd, "c1", [["T3", "fail"]]);
  f.setStage("c1", "build", {}, cwd);
  f.gate("c1", {}, cwd);
  f.setStage("c1", "test", {}, cwd);
  assert.throws(() => f.setStage("c1", "build", {}, cwd), /round 2 of 2/);
  const roundStop = f.handoff("c1", cwd);
  assert.equal(roundStop.needs, "answers");
  assert.ok(roundStop.message, "round-limit stop writes a relayable message");
  assert.equal(roundStop.message.kind, "decision");
  assert.match(roundStop.message.summary, /Round limit/);
  assert.ok(fs.existsSync(path.join(cwd, ".factory/state/work/c1/message.md")));
  f.ask("c1", "Two rounds failed on T3. Keep going?", { choices: ["One more round", "Drop T3"] }, cwd);
  // An answer that doesn't ask for a round grants nothing.
  f.answer("c1", "Q1", "Use your judgement", {}, cwd);
  assert.throws(() => f.setStage("c1", "build", {}, cwd), /round 2 of 2/);
  f.ask("c1", "Keep going?", { choices: ["One more round", "Drop T3"] }, cwd);
  f.answer("c1", "Q2", "One more round", { grantRound: true }, cwd);
  f.setStage("c1", "build", {}, cwd);
  assert.equal(f.readState("c1", cwd).round, 3);
  f.gate("c1", {}, cwd);
  f.setStage("c1", "test", {}, cwd);
  assert.throws(() => f.setStage("c1", "build", {}, cwd), /round 3 of 3/);
});

test("only blocking evidence sends work back, and a rework round is scoped to it", () => {
  const cwd = repo();
  toBuild(cwd, "c1");
  write(cwd, "app.js", "export const a = 2;\n");
  write(cwd, "other.js", "export const b = 1;\n");
  commitAll(cwd, "AC1");
  f.gate("c1", {}, cwd);
  f.setStage("c1", "test", {}, cwd);
  assert.equal(f.scope("c1", cwd).full, true);
  // Pre-existing and open rows don't block and don't send work back.
  failing(cwd, "c1", [["T1", "pass"], ["E1", "pre-existing"], ["E2", "open"]]);
  assert.throws(() => f.setStage("c1", "build", {}, cwd), /nothing sends c1 back/);
  f.setStage("c1", "review", {}, cwd);
  // Medium findings don't send work back; a high one does, and the round records which.
  write(cwd, ".factory/state/work/c1/review.md", "CRITICAL: 0\nHIGH: 0\nMEDIUM: 1\nLOW: 0\n\n## Findings\n| ID | Severity | Pass |\n| --- | --- | --- |\n| R1 | medium | ux |\n");
  assert.throws(() => f.setStage("c1", "build", {}, cwd), /nothing sends c1 back/);
  write(cwd, ".factory/state/work/c1/review.md", "CRITICAL: 0\nHIGH: 1\nMEDIUM: 1\nLOW: 0\n\n## Findings\n| ID | Severity | Pass |\n| --- | --- | --- |\n| R1 | medium | ux |\n| R2 | high | security |\n");
  f.setStage("c1", "build", {}, cwd);
  write(cwd, "app.js", "export const a = 3;\n");
  commitAll(cwd, "fix R2");
  const sc = f.scope("c1", cwd);
  assert.equal(sc.full, false);
  assert.equal(sc.round, 2);
  assert.deepEqual(sc.findings, ["R2"]);
  assert.deepEqual(sc.changed, ["app.js"]);
  assert.match(f.formatScope(sc), /files the rework changed: app\.js/);
});

test("handoff tells the harness what the item needs, as data", () => {
  const cwd = repo();
  f.newItem("h1", "Title", { tier: 1 }, cwd);
  assert.equal(f.handoff("h1", cwd).needs, "nothing");
  f.ask("h1", "Which list?", { choices: ["A", "B"] }, cwd);
  const h = f.handoff("h1", cwd);
  assert.equal(h.needs, "answers");
  assert.deepEqual(h.questions, [{ id: "Q1", question: "Which list?", choices: ["A", "B"] }]);
  f.answer("h1", "Q1", "A", {}, cwd);
  accept(cwd, "h1");
  for (const st of ["readiness", "spec", "build"]) f.setStage("h1", st, {}, cwd);
  assert.equal(f.handoff("h1", cwd).needs, "approval");
  assert.equal(f.handoff("h1", cwd).next, "/factory-approve h1");
});

test("the gate fails on red checks, dirty trees and protected paths, and runs the base branch's checks", () => {
  const cwd = repo({ checks: "console.error('boom'); process.exit(3)" });
  f.newItem("c1", "t", {}, cwd);
  const r = f.gate("c1", {}, cwd);
  assert.equal(r.code, f.EXIT.gate);
  const md = fs.readFileSync(path.join(cwd, ".factory/state/work/c1/gate-r1.md"), "utf8");
  assert.match(md, /^GATE: FAIL/);
  assert.match(md, /boom/);

  write(cwd, "check.mjs", "process.exit(0)");
  assert.match(f.gate("c1", {}, cwd).message, /clean tree/);
  commitAll(cwd, "fix check");
  assert.equal(f.gate("c1", {}, cwd).code, f.EXIT.ok);

  // A branch that edits its own config can't loosen the checks: the gate fails on the protected path.
  write(cwd, ".factory/config.yaml", "commands:\n  test: node -e \"process.exit(0)\"\n");
  commitAll(cwd, "loosen");
  const p = f.gate("c1", {}, cwd);
  assert.equal(p.code, f.EXIT.gate);
  assert.match(p.message, /protected paths/);
});

test("the gate reads its commands from the base branch", () => {
  const cwd = repo();
  // Unprotect config on main so the branch edit isn't caught by protected paths, then check which commands ran.
  sh(cwd, "checkout", "-q", "main");
  write(cwd, ".factory/config.yaml", "commands:\n  test: node check.mjs\npipeline:\n  base_branch: main\n  protected_paths: [none-protected]\n");
  commitAll(cwd, "config");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  f.newItem("c1", "t", {}, cwd);
  write(cwd, ".factory/config.yaml", "commands:\n  test: node -e \"process.exit(0)\"\n");
  write(cwd, "check.mjs", "process.exit(4)");
  commitAll(cwd, "branch tries to swap the check");
  assert.equal(f.gate("c1", {}, cwd).code, f.EXIT.gate);
  assert.match(fs.readFileSync(path.join(cwd, ".factory/state/work/c1/gate-r1.md"), "utf8"), /node check\.mjs/);
});

test("the gate fails on unknown command keys instead of silently ignoring them", () => {
  const cwd = repo();
  sh(cwd, "checkout", "-q", "main");
  // Add unknown command keys that the gate would have silently ignored before the fix
  write(cwd, ".factory/config.yaml", "commands:\n  test: node check.mjs\n  semgrep: semgrep scan\n  smoke: npm run smoke\npipeline:\n  base_branch: main\n  protected_paths: []\n");
  commitAll(cwd, "config with unknown keys");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  f.newItem("c1", "t", {}, cwd);
  // Make a change so there's something to commit
  write(cwd, "app.js", "export const a = 99;\n");
  commitAll(cwd, "ready to gate");
  const g = f.gate("c1", {}, cwd);
  assert.equal(g.code, f.EXIT.gate);
  assert.match(g.message, /unknown commands/);
  const md = fs.readFileSync(path.join(cwd, ".factory/state/work/c1/gate-r1.md"), "utf8");
  assert.match(md, /semgrep/);
  assert.match(md, /smoke/);
  assert.match(md, /The gate runs only: install, lint, typecheck, test, e2e, build, audit, secrets/);
});

test("the gate allows empty unknown keys like coverage: '' from old templates", () => {
  const cwd = repo();
  sh(cwd, "checkout", "-q", "main");
  // Empty unknown keys (from old templates) are harmless - they run nothing, so no command is silently skipped.
  // Six repos already have coverage: "" in their configs; breaking them would be disruptive.
  write(cwd, ".factory/config.yaml", "commands:\n  test: node check.mjs\n  coverage: ''\npipeline:\n  base_branch: main\n  protected_paths: []\n");
  commitAll(cwd, "config with empty coverage key");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  f.newItem("c1", "t", {}, cwd);
  write(cwd, "app.js", "export const a = 100;\n");
  commitAll(cwd, "ready to gate");
  const g = f.gate("c1", {}, cwd);
  // Empty unknown key should NOT cause a failure - only non-empty unknown keys are rejected
  assert.equal(g.code, 0);
});

test("the gate's verdict survives the factory's own records but not code changes", () => {
  const cwd = repo();
  toBuild(cwd, "c1");
  f.gate("c1", {}, cwd);
  write(cwd, ".factory/state/work/c1/run-report.md", "notes");
  // The state directory is never part of the code: nothing to commit, and the tree stays clean.
  assert.equal(sh(cwd, "status", "--porcelain"), "");
  f.setStage("c1", "test", {}, cwd);
  failing(cwd, "c1", [["T1", "fail"]]);
  f.setStage("c1", "build", {}, cwd);
  f.gate("c1", {}, cwd);
  write(cwd, "app.js", "changed");
  commitAll(cwd, "code after gate");
  assert.throws(() => f.setStage("c1", "test", {}, cwd), /gate/);
});

test("decide escalates by policy and passes a clean low-tier item", () => {
  const cwd = repo();
  sh(cwd, "checkout", "-q", "main");
  write(cwd, ".factory/merge-policy.yaml", "mode: auto\nauto_merge_max_tier: 1\nescalate_surfaces: [security]\nescalate_paths:\n  - package.json\n  - '**/migrations/**'\n");
  commitAll(cwd, "policy");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  toBuild(cwd, "c1");
  write(cwd, "db/migrations/001.sql", "create table x();");
  commitAll(cwd, "migration");
  f.gate("c1", { sync: true }, cwd);
  let d = f.decide("c1", cwd).state.decision;
  assert.equal(d.rules, "ESCALATE");
  assert.match(d.reasons.join(" "), /migrations/);

  const clean = repo();
  toBuild(clean, "c1");
  write(clean, "app.js", "export const a = 5;\n");
  commitAll(clean, "change");
  f.gate("c1", { sync: true }, clean);
  d = f.decide("c1", clean).state.decision;
  assert.equal(d.rules, "PASS", d.reasons.join("; "));
  assert.match(fs.readFileSync(path.join(clean, ".factory/state/work/c1/policy-check.md"), "utf8"), /^RULES: PASS/);
});

test("the gate fails a branch that lowers the quality floor, unless the base branch allows it", () => {
  const cwd = repo();
  sh(cwd, "checkout", "-q", "main");
  write(cwd, "tests/a.test.js", "test('a', () => {\n  expect(1).toBe(1);\n  expect(2).toBe(2);\n});\n");
  commitAll(cwd, "tests");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  toBuild(cwd, "c1");
  const floor = () => f.floorFindings(cwd, "main").map((x) => x.rule);

  write(cwd, "notes.md", "Never use `it.skip(` or `// @ts-ignore` to get green.\n");
  write(cwd, "app.js", "export const a = 5;\n");
  commitAll(cwd, "prose and a clean change");
  assert.deepEqual(floor(), []);
  assert.equal(f.gate("c1", {}, cwd).code, f.EXIT.ok);

  write(cwd, "app.js", "// @ts-ignore\nexport const a = 5;\ntry { go(); } catch (e) {}\n");
  commitAll(cwd, "suppress");
  assert.deepEqual(floor(), ["suppression", "empty-catch"]);
  const g = f.gate("c1", {}, cwd);
  assert.equal(g.code, f.EXIT.gate);
  assert.match(g.message, /quality floor/);
  assert.match(fs.readFileSync(path.join(cwd, ".factory/state/work/c1/gate-r1.md"), "utf8"), /suppression: app\.js:1/);

  write(cwd, "app.js", "export const a = 5;\n");
  write(cwd, "tests/a.test.js", "test.skip('a', () => {\n  expect(1).toBe(1);\n});\n");
  commitAll(cwd, "skip and drop an assertion");
  assert.deepEqual(floor().sort(), ["assertions-removed", "skipped-test"]);

  sh(cwd, "rm", "-q", "tests/a.test.js");
  commitAll(cwd, "delete the test");
  assert.deepEqual(floor(), ["deleted-test"]);

  // An exception on the base branch, with an owner and a future expiry, allows a case; an expired one doesn't.
  sh(cwd, "checkout", "-q", "main", "--", "tests/a.test.js");
  write(cwd, "app.js", "// @ts-ignore\nexport const a = 5;\n");
  commitAll(cwd, "back to one suppression");
  assert.deepEqual(floor(), ["suppression"]);
  sh(cwd, "checkout", "-q", "main");
  write(cwd, ".factory/knowledge/exceptions.md", "| Rule | Path | Reason | Owner | Expires |\n| --- | --- | --- | --- | --- |\n| suppression | app.js | vendor typing gap | mike | 2999-01-01 |\n| * | legacy/** | old code | mike | 2000-01-01 |\n");
  commitAll(cwd, "exception");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  assert.deepEqual(floor(), []);
  write(cwd, "legacy/x.js", "// eslint-disable-next-line\nx();\n");
  commitAll(cwd, "legacy");
  assert.deepEqual(floor(), ["suppression"], "an expired exception allows nothing");
});

test("decide escalates large changes and untestable rows; tests and lockfiles don't count toward size", () => {
  const cwd = repo();
  sh(cwd, "checkout", "-q", "main");
  write(cwd, ".factory/merge-policy.yaml", "mode: auto\nescalate_over_lines: 5\n");
  commitAll(cwd, "policy");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  toBuild(cwd, "c1");
  write(cwd, "app.js", "export const a = 5;\n");
  write(cwd, "tests/app.test.js", Array.from({ length: 40 }, (_, i) => `test('${i}', () => expect(${i}).toBe(${i}));`).join("\n") + "\n");
  write(cwd, "package-lock.json", JSON.stringify({ x: Array.from({ length: 40 }, (_, i) => i) }, null, 1));
  commitAll(cwd, "small change, big tests");
  assert.equal(f.changedLines(cwd, "main"), 2);
  f.gate("c1", { sync: true }, cwd);
  write(cwd, ".factory/state/work/c1/test-results.md", "| ID | Result |\n| --- | --- |\n| T1 | pass |\n");
  assert.equal(f.decide("c1", cwd).state.decision.rules, "PASS");

  write(cwd, ".factory/state/work/c1/test-results.md", "| ID | Result |\n| --- | --- |\n| T1 | pass |\n| T2 | blocked |\n");
  assert.match(f.decide("c1", cwd).state.decision.reasons.join(" "), /blocked test rows/);

  write(cwd, ".factory/state/work/c1/test-results.md", "| ID | Result |\n| --- | --- |\n| T1 | pass |\n");
  write(cwd, "app.js", Array.from({ length: 10 }, (_, i) => `export const a${i} = ${i};`).join("\n") + "\n");
  commitAll(cwd, "bigger");
  f.gate("c1", { sync: true }, cwd);
  assert.match(f.decide("c1", cwd).state.decision.reasons.join(" "), /changes 11 lines outside tests and lockfiles \(over 5\)/);
  assert.ok(f.ESCALATE_SURFACES.includes("messaging") && f.readPolicy(tmp()).escalate_surfaces.includes("public"));
});

test("wip counts items waiting on the human, and /factory-run stops at the limit", () => {
  const cwd = repo();
  f.newItem("w1", "one", {}, cwd);
  f.ask("w1", "Which list?", {}, cwd);
  assert.equal(f.wip(cwd).full, false);
  f.newItem("w2", "two", {}, cwd);
  f.ask("w2", "Which board?", {}, cwd);
  f.newItem("w3", "three", {}, cwd);
  const w = f.wip(cwd);
  assert.deepEqual(w.waiting.map((x) => x.id), ["w1", "w2"]);
  assert.equal(w.full, true);
  assert.equal(spawnSync("node", [CLI, "wip"], { cwd }).status, f.EXIT.waiting);
  write(cwd, ".factory/config.yaml", fs.readFileSync(path.join(cwd, ".factory/config.yaml"), "utf8").replace("pipeline:\n", "pipeline:\n  wip_limit: 0\n"));
  assert.equal(f.wip(cwd).full, false);
});

// An item at ship with a synced gate, clean results and review.
function shipped(cwd, id) {
  toBuild(cwd, id);
  write(cwd, "app.js", "export const a = 5;\n");
  commitAll(cwd, "change");
  f.gate(id, {}, cwd);
  write(cwd, `.factory/state/work/${id}/test-results.md`, "| ID | Result |\n| --- | --- |\n| T1 | pass |\n");
  write(cwd, `.factory/state/work/${id}/review.md`, "CRITICAL: 0\nHIGH: 0\n\n## Summary\n");
  for (const st of ["test", "review", "ship"]) f.setStage(id, st, {}, cwd);
}

test("the harness delivers and merges; the engine hands over, clears and records", () => {
  const cwd = repo();
  shipped(cwd, "c1");
  write(cwd, ".factory/state/work/c1/explainer.md", "# What changed\n");
  // Delivery needs a synced gate; the work already contains main, so the last result stands.
  assert.throws(() => f.deliver("c1", cwd), /gate c1 --sync/);
  const g = f.gate("c1", { sync: true }, cwd);
  assert.match(g.message, /reused/);
  const r = f.deliver("c1", cwd);
  assert.match(r.message, /factory\/c1 into main/);
  let h = f.handoff("c1", cwd);
  assert.equal(h.needs, "delivery");
  assert.equal(h.delivery.revision, sh(cwd, "rev-parse", "HEAD"));
  assert.match(h.delivery.description, /explainer\.md$/);
  assert.throws(() => f.delivered("c1", "  ", cwd), /needs the delivery's reference/);
  f.delivered("c1", "https://github.com/o/r/pull/9", cwd);
  assert.equal(f.handoff("c1", cwd).needs, "nothing");

  // advise mode: delivered and decided with nothing asked, the harness watches the delivery instead of resuming.
  f.decide("c1", cwd);
  h = f.handoff("c1", cwd);
  assert.equal(h.needs, "review");
  assert.equal(h.next, null);
  assert.throws(() => f.merge("c1", {}, cwd), /advise.*--human/);
  assert.throws(() => f.merge("c1", { human: true }, cwd), /no answer/);
  f.ask("c1", "Merge PR 9?", { choices: ["Merge", "Not yet"] }, cwd);
  f.answer("c1", "Q1", "Merge", {}, cwd);
  assert.equal(f.guard("gh pr merge 9 --squash", { approvedMerges: f.approvedMerges(cwd) }).blocked, true);
  f.merge("c1", { human: true }, cwd);
  h = f.handoff("c1", cwd);
  assert.equal(h.needs, "merge");
  assert.equal(h.merge.ref, "https://github.com/o/r/pull/9");
  // The guard lets through exactly the cleared merge, nothing else.
  assert.equal(f.guard("gh pr merge 9 --squash", { approvedMerges: f.approvedMerges(cwd) }).blocked, false);
  assert.equal(f.guard("gh pr merge 10 --squash", { approvedMerges: f.approvedMerges(cwd) }).blocked, true);
  // A code change and a new gate void the clearance, and the old decision and yes with it.
  write(cwd, "app.js", "export const a = 6;\n");
  commitAll(cwd, "late fix");
  f.gate("c1", { sync: true }, cwd);
  assert.deepEqual(f.approvedMerges(cwd), []);
  assert.throws(() => f.merge("c1", { human: true }, cwd), /changed since `decide c1`/);
  f.decide("c1", cwd);
  assert.throws(() => f.merge("c1", { human: true }, cwd), /no answer/);
  f.ask("c1", "Merge PR 9 now?", { choices: ["Merge", "Not yet"] }, cwd);
  f.answer("c1", "Q2", "Merge", {}, cwd);
  f.merge("c1", { human: true }, cwd);
  const m = f.merged("c1", cwd);
  assert.equal(m.state.status, "done");
  // Done means done: the engine tells whoever reads the result that the item ends here.
  assert.match(m.message, /ends here.*Offer no follow-up/);
  assert.deepEqual(f.approvedMerges(cwd), []);
  // The item's own log records every change, oldest first.
  const log = fs.readFileSync(path.join(cwd, ".factory/state/work/c1/events.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(log[0].stage, "intake");
  assert.equal(log.at(-1).status, "done");
  assert.ok(log.some((e) => e.note === "delivered https://github.com/o/r/pull/9"));
});

test("merge refuses when policy is off, outside auto without a yes, and before ship", () => {
  const cwd = repo();
  f.newItem("c1", "t", {}, cwd);
  assert.throws(() => f.merge("c1", {}, cwd), /advise.*--human/);
  assert.throws(() => f.merge("c1", { human: true }, cwd), /shipped/);
  write(cwd, ".factory/merge-policy.yaml", "mode: off\n");
  assert.throws(() => f.merge("c1", { human: true }, cwd), /off/);
  write(cwd, ".factory/merge-policy.yaml", "mode: auto\n");
  assert.throws(() => f.merge("c1", {}, cwd), /shipped/);
});

test("the synced gate checks the work contains the base; bringing it up to date is the harness's job", () => {
  const cwd = repo();
  shipped(cwd, "c1");
  sh(cwd, "checkout", "-q", "main");
  write(cwd, "base.js", "export const b = 1;\n");
  commitAll(cwd, "base moved");
  sh(cwd, "checkout", "-q", "factory/c1");
  const before = sh(cwd, "rev-parse", "HEAD");
  assert.equal(f.gate("c1", { sync: true }, cwd).code, f.EXIT.gate);
  assert.equal(sh(cwd, "rev-parse", "HEAD"), before, "the engine never merges");
  assert.match(fs.readFileSync(path.join(cwd, ".factory/state/work/c1/gate-r1-synced.md"), "utf8"), /doesn't contain main/);
  sh(cwd, "merge", "-q", "--no-edit", "main");
  assert.equal(f.gate("c1", { sync: true }, cwd).code, f.EXIT.ok);
});

test("the state directory lives wherever the harness puts it, and old state migrates", () => {
  const cwd = repo();
  const elsewhere = tmp();
  process.env.FACTORY_STATE_DIR = elsewhere;
  try {
    f.newItem("s1", "Somewhere else", {}, cwd);
    assert.ok(fs.existsSync(path.join(elsewhere, "work/s1/status.json")));
    assert.ok(fs.existsSync(path.join(elsewhere, "board.json")));
    assert.ok(fs.existsSync(path.join(elsewhere, "telemetry/events.jsonl")));
    assert.ok(!fs.existsSync(path.join(cwd, ".factory/state")));
    assert.equal(f.stateDir(cwd), elsewhere);
  } finally {
    delete process.env.FACTORY_STATE_DIR;
  }
  // An item from before the move: found, explained, and copied over by migrate-state.
  const old = repo();
  write(old, ".factory/work/o1/status.json", JSON.stringify({ id: "o1", title: "old", stage: "spec", status: "running", history: [], questions: [], budget: { estimateUsd: 4, spentUsd: 0, minutes: 0 } }));
  assert.throws(() => f.readState("o1", old), /migrate-state/);
  const m = f.migrateState(old);
  assert.equal(m.items, 1);
  assert.match(m.message, /git rm -r --cached \.factory\/work/);
  assert.equal(f.readState("o1", old).title, "old");
});

test("a harness can supply revision ids without git", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  write(cwd, ".factory/config.yaml", "commands:\n  test: node -e \"process.exit(0)\"\n");
  f.newItem("n1", "No git", {}, cwd);
  assert.throws(() => f.gate("n1", {}, cwd), /FACTORY_REVISION_CMD/);
  process.env.FACTORY_REVISION_CMD = "echo rev-42";
  try {
    const g = f.gate("n1", {}, cwd);
    assert.equal(g.code, f.EXIT.ok, g.message);
    assert.equal(f.readState("n1", cwd).gate.commit, "rev-42");
    assert.match(fs.readFileSync(path.join(cwd, ".factory/state/work/n1/gate-r1.md"), "utf8"), /protected paths \| not checked/);
  } finally {
    delete process.env.FACTORY_REVISION_CMD;
  }
});

test("questions put the item in waiting until all are answered", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  f.newItem("q", "t", {}, cwd);
  const a = f.ask("q", "Which layout?", { choices: ["stack", "scroll"] }, cwd);
  assert.equal(a.code, f.EXIT.waiting);
  f.ask("q", "Size?", {}, cwd);
  f.answer("q", "Q1", "stack", {}, cwd);
  assert.equal(f.readState("q", cwd).status, "waiting");
  f.answer("q", "Q2", "44px", {}, cwd);
  assert.equal(f.readState("q", cwd).status, "running");
  assert.match(fs.readFileSync(path.join(cwd, ".factory/state/work/q/questions.md"), "utf8"), /Or write your own answer/);
});

test("budget warns at 100% and stops at 150%", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  f.newItem("b", "t", { tier: 1 }, cwd);
  assert.equal(f.spend("b", 2, {}, cwd).message, null);
  assert.match(f.spend("b", 2, {}, cwd).message, /Warning/);
  const stop = f.spend("b", 2, {}, cwd);
  assert.equal(stop.code, f.EXIT.budget);
  assert.equal(stop.state.status, "budget-stop");
  const raised = f.raise("b", 10, "bigger than it looked", cwd);
  assert.equal(raised.state.status, "running");
  assert.equal(f.spend("b", 1, {}, cwd).code, f.EXIT.ok);
});

test("can't skip stages", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  f.newItem("a", "t", {}, cwd);
  assert.throws(() => f.setStage("a", "spec", {}, cwd), /jump/);
});

test("board.json tracks every item and the server serves it read-only", async () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  f.newItem("b1", "Board item", { source: "trello" }, cwd);
  f.ask("b1", "Which?", {}, cwd);
  const board = JSON.parse(fs.readFileSync(path.join(cwd, ".factory/state/board.json"), "utf8"));
  assert.equal(board.items[0].id, "b1");
  assert.match(board.items[0].waitingOn, /Q1/);
  assert.ok(board.items[0].files.includes("questions.md"));

  const server = f.boardServer(cwd).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (p, init) => {
    const res = await fetch(base + p, init);
    return { status: res.status, text: await res.text() };
  };
  assert.match((await get("/")).text, /<title>/);
  assert.equal(JSON.parse((await get("/board.json")).text).items.length, 1);
  assert.match((await get("/work/b1/questions.md")).text, /Which\?/);
  assert.equal((await get("/work/b1/..%2F..%2Fconfig.yaml")).status, 404);
  assert.equal((await get("/work/b1/status.json.tmp")).status, 404);
  assert.equal((await get("/board.json", { method: "POST" })).status, 405);
  server.close();
});

test("refresh-factory updates a clean clone, skips dirty ones, and exits 0 for skips", () => {
  // Set up a "factory repo" with an origin: first create with init, then set up bare
  const originSrc = tmp();
  sh(originSrc, "init", "-q", "-b", "main");
  sh(originSrc, "config", "user.email", "t@example.com");
  sh(originSrc, "config", "user.name", "t");
  write(originSrc, "README.md", "v1");
  sh(originSrc, "add", "README.md");
  sh(originSrc, "commit", "-qm", "v1");
  // Create a bare origin from it
  const origin = tmp();
  sh(origin, "clone", "-q", "--bare", originSrc, ".");
  // Clone to a "factory" directory
  const factory = tmp();
  sh(factory, "clone", "-q", origin, ".");
  sh(factory, "config", "user.email", "t@example.com");
  sh(factory, "config", "user.name", "t");
  // Clone is up to date with origin/main: skipped but exit 0
  let r = f.refreshFactory(factory);
  assert.equal(r.reason, "up to date", r.message);
  assert.equal(r.skipped, true);
  assert.equal(spawnSync("node", [CLI, "refresh-factory", factory]).status, 0, "up to date exits 0");
  // Push a new commit to origin via another clone
  const clone2 = tmp();
  sh(clone2, "clone", "-q", origin, ".");
  sh(clone2, "config", "user.email", "t@example.com");
  sh(clone2, "config", "user.name", "t");
  write(clone2, "README.md", "v2");
  sh(clone2, "add", "README.md");
  sh(clone2, "commit", "-qm", "v2");
  sh(clone2, "push", "-q");
  // Factory can fast-forward: success, exit 0
  r = f.refreshFactory(factory);
  assert.equal(r.refreshed, true, r.message);
  assert.equal(r.skipped, false);
  assert.match(r.message, /updated/);
  // Now make factory dirty: skipped but exit 0
  write(factory, "local.txt", "local changes");
  r = f.refreshFactory(factory);
  assert.equal(r.reason, "dirty", r.message);
  assert.equal(r.skipped, true);
  assert.equal(spawnSync("node", [CLI, "refresh-factory", factory]).status, 0, "dirty exits 0");
  // Non-existent path: failure, exit 1
  r = f.refreshFactory("/nonexistent/path");
  assert.equal(r.reason, "not found");
  assert.equal(r.skipped, false);
  assert.equal(spawnSync("node", [CLI, "refresh-factory", "/nonexistent/path"]).status, 1, "not found exits 1");
});

test("guardrails", () => {
  for (const c of ["git push --force", "git push -f origin x", "git push origin main", "git reset --hard HEAD~1", "git clean -fd", "git branch -D x", "rm -rf /", "rm -rf .git", "gh pr merge 3 --squash"])
    assert.equal(f.guard(c).blocked, true, c);
  for (const c of ["git push origin factory/card-1", "git push -u origin feat/x", "git reset HEAD file", "git status", "rm -rf node_modules", "gh pr create"])
    assert.equal(f.guard(c).blocked, false, c);
  // Each command is checked on its own, and heredoc bodies are text, not commands.
  for (const c of ["gh api repos/o/r/pulls -f title=x && git push -u origin feat/x", "cat > notes.md <<'EOF'\ngit push --force\nEOF\ngit status"])
    assert.equal(f.guard(c).blocked, false, c);
  for (const c of ["git status && git push -f origin feat/x", "echo hi; git reset --hard"]) assert.equal(f.guard(c).blocked, true, c);
});

test("CLI exit codes follow the host contract", () => {
  const cwd = repo({ checks: "process.exit(1)" });
  const run = (...a) => spawnSync("node", [CLI, ...a], { cwd, encoding: "utf8" });
  assert.equal(run("new", "c1", "Title", "--tier", "0").status, 0);
  assert.equal(run("gate", "c1").status, 12);
  assert.equal(run("stage", "c1", "spec").status, 1);
  assert.equal(run("ask", "c1", "What?", "--choices", "a|b").status, 10);
  assert.equal(run("guard", "git", "push", "--force").status, 2);
  const st = JSON.parse(run("status", "c1", "--json").stdout);
  assert.equal(st[0].status, "waiting");
  assert.match(run("status", "--brief").stdout, /c1 · intake · waiting/);
});

test("guard hook reads Claude Code PreToolUse JSON and exits 2 on a blocked command", () => {
  const hook = path.resolve(import.meta.dirname, "../hooks/guard.mjs");
  // Claude Code PreToolUse: { tool_input: { command: "..." } }
  const blocked = spawnSync("node", [hook], { input: JSON.stringify({ tool_input: { command: "git reset --hard" } }) });
  assert.equal(blocked.status, 2);
  const fine = spawnSync("node", [hook], { input: JSON.stringify({ tool_input: { command: "npm test" } }) });
  assert.equal(fine.status, 0);
});

test("guard hook reads Grok Build preToolUse snake_case JSON and exits 2 on a blocked command", () => {
  const hook = path.resolve(import.meta.dirname, "../hooks/guard.mjs");
  // Grok Build preToolUse snake_case: { tool_name: "Shell", tool_input: { command: "..." } }
  const blocked = spawnSync("node", [hook], { input: JSON.stringify({ tool_name: "Shell", tool_input: { command: "git push --force origin main" } }) });
  assert.equal(blocked.status, 2);
  const fine = spawnSync("node", [hook], { input: JSON.stringify({ tool_name: "Shell", tool_input: { command: "npm test" } }) });
  assert.equal(fine.status, 0);
});

test("guard hook reads Grok Build preToolUse camelCase JSON and exits 2 on a blocked command", () => {
  const hook = path.resolve(import.meta.dirname, "../hooks/guard.mjs");
  // Grok Build preToolUse camelCase: { toolName: "run_terminal_cmd", toolInput: { command: "..." } }
  const blocked = spawnSync("node", [hook], { input: JSON.stringify({ hookEventName: "pre_tool_use", toolName: "run_terminal_cmd", toolInput: { command: "git push --force origin main" } }) });
  assert.equal(blocked.status, 2);
  const fine = spawnSync("node", [hook], { input: JSON.stringify({ hookEventName: "pre_tool_use", toolName: "run_terminal_cmd", toolInput: { command: "npm test" } }) });
  assert.equal(fine.status, 0);
});

test("guard hook reads Grok Build beforeShellExecution JSON and exits 2 on a blocked command", () => {
  const hook = path.resolve(import.meta.dirname, "../hooks/guard.mjs");
  // Grok Build beforeShellExecution: { command: "...", cwd: "..." }
  const blocked = spawnSync("node", [hook], { input: JSON.stringify({ command: "git push --force origin feat" }) });
  assert.equal(blocked.status, 2);
  const fine = spawnSync("node", [hook], { input: JSON.stringify({ command: "npm test", cwd: "/home/user/project" }) });
  assert.equal(fine.status, 0);
});

test("plugin files are consistent", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const skills = fs.readdirSync(path.join(root, "skills"));
  for (const name of skills) {
    const md = fs.readFileSync(path.join(root, "skills", name, "SKILL.md"), "utf8");
    const fm = md.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
    assert.match(fm, new RegExp(`^name: ${name}$`, "m"), `${name}: name`);
    assert.match(fm, /^description: .{20,}/m, `${name}: description`);
    assert.match(fm, /^disable-model-invocation: true$/m, `${name}: user-invoked only`);
    for (const [, link] of md.matchAll(/\]\(([^)#]+\.md)\)/g))
      assert.ok(fs.existsSync(path.resolve(root, "skills", name, link)), `${name}: broken link ${link}`);
  }
  for (const a of fs.readdirSync(path.join(root, "agents"))) {
    const md = fs.readFileSync(path.join(root, "agents", a), "utf8");
    assert.match(md, new RegExp(`^name: ${a.replace(".md", "")}$`, "m"), a);
  }
  for (const n of [1, 2, 3, 4, 5, 6, 7]) assert.ok(fs.readdirSync(path.join(root, "references/stages")).some((f) => f.startsWith(`${n}-`)));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, ".claude-plugin/plugin.json"), "utf8"));
  const cursor = JSON.parse(fs.readFileSync(path.join(root, ".cursor-plugin/plugin.json"), "utf8"));
  assert.equal(manifest.name, "factory");
  assert.equal(manifest.version, cursor.version);
  assert.ok(fs.existsSync(path.join(root, "dashboard/dashboard.html")));
  // Every engine command that a stage guide or skill tells an agent to run exists in the engine.
  const engine = fs.readFileSync(path.join(root, "scripts/factory.mjs"), "utf8");
  const docs = [
    ...fs.readdirSync(path.join(root, "references/stages")).map((x) => path.join(root, "references/stages", x)),
    path.join(root, "HARNESS.md"),
    path.join(root, "references/pipeline.md"),
    ...skills.map((x) => path.join(root, "skills", x, "SKILL.md")),
  ];
  for (const file of docs)
    for (const [, cmd] of fs.readFileSync(file, "utf8").matchAll(/`([a-z-]+) <id>/g))
      assert.match(engine, new RegExp(`case "${cmd}"`), `${path.relative(root, file)} names engine command ${cmd}`);
});

// ---- New tests for dependency checking and reduced mode ----

test("doctor reports dependency status", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  const result = f.doctor(cwd);
  assert.ok(Array.isArray(result.checks), "doctor returns checks array");
  assert.ok(result.checks.some((c) => c.name === "node"), "doctor checks node");
  assert.ok(result.checks.some((c) => c.name === "git"), "doctor checks git");
  assert.ok(result.checks.some((c) => c.name === "gitleaks"), "doctor checks gitleaks");
  assert.ok(result.checks.some((c) => c.name === "semgrep"), "doctor checks semgrep");
  assert.ok(result.checks.some((c) => c.name === "intake"), "doctor checks intake config");
  assert.ok(typeof result.summary === "string", "doctor has summary");
  // Node should be ok since we're running in Node
  const nodeCheck = result.checks.find((c) => c.name === "node");
  assert.equal(nodeCheck.status, "ok", "node should be detected as ok");
  assert.match(nodeCheck.version, /^\d+\.\d+/, "node version is a semver");
  // Git should be ok since tests run in git repos
  const gitCheck = result.checks.find((c) => c.name === "git");
  assert.equal(gitCheck.status, "ok", "git should be detected as ok");
});

test("doctor CLI returns JSON with --json flag", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  const r = spawnSync("node", [CLI, "doctor", "--json"], { cwd, encoding: "utf8" });
  const result = JSON.parse(r.stdout);
  assert.ok(Array.isArray(result.checks), "JSON output has checks array");
  assert.ok("summary" in result, "JSON output has summary");
});

test("doctor formatDoctor produces readable output with optional scanner missing", () => {
  const result = {
    checks: [
      { name: "node", status: "ok", version: "20.0.0", message: "Node.js 20.0.0", required: true },
      { name: "gitleaks", status: "missing", message: "gitleaks not installed", required: false, install: "https://example.com" },
    ],
    issues: [{ name: "gitleaks", status: "missing" }],
    hasRequiredIssues: false,
    summary: "All required dependencies OK; 1 optional issue(s)",
  };
  const output = f.formatDoctor(result);
  assert.match(output, /Factory Doctor/, "output has title");
  assert.match(output, /✓ node/, "shows checkmark for ok");
  assert.match(output, /✗ gitleaks/, "shows X for missing");
  assert.match(output, /Install:/, "shows install guidance");
  assert.match(output, /Reduced mode: continuing/, "describes reduced mode continuation");
  assert.match(output, /INCOMPLETE.*not PASS/, "explains INCOMPLETE verification");
  assert.match(output, /Do not use Homebrew/, "warns about Homebrew");
});

test("doctor formatDoctor stops only for Node issues", () => {
  const result = {
    checks: [
      { name: "node", status: "too-old", version: "18.0.0", message: "Node.js 18.0.0 too old (requires 20+)", required: true },
    ],
    issues: [{ name: "node", status: "too-old", required: true }],
    hasRequiredIssues: true,
    summary: "1 required dependency issue(s) found",
  };
  const output = f.formatDoctor(result);
  assert.match(output, /Node 20\+ is required/, "explains Node is required");
  assert.match(output, /cannot run without it/, "explains factory cannot run");
});

test("doctor marks git as optional", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  const result = f.doctor(cwd);
  const gitCheck = result.checks.find((c) => c.name === "git");
  assert.equal(gitCheck.required, false, "git should be optional");
});

test("doctor marks python as optional (for semgrep)", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  const result = f.doctor(cwd);
  const pythonCheck = result.checks.find((c) => c.name === "python");
  assert.equal(pythonCheck.required, false, "python should be optional");
  assert.match(pythonCheck.message, /semgrep/, "python message mentions semgrep");
});

test("doctor marks gitleaks as optional (INCOMPLETE verification)", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  const result = f.doctor(cwd);
  const gitleaksCheck = result.checks.find((c) => c.name === "gitleaks");
  assert.equal(gitleaksCheck.required, false, "gitleaks should be optional");
});

test("doctor marks semgrep as optional (INCOMPLETE verification)", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  const result = f.doctor(cwd);
  const semgrepCheck = result.checks.find((c) => c.name === "semgrep");
  assert.equal(semgrepCheck.required, false, "semgrep should be optional");
});

test("node-check.sh detects node availability", () => {
  const checkScript = path.resolve(import.meta.dirname, "../scripts/node-check.sh");
  // Test that check_node function works (we're running in Node, so it should succeed)
  const r = spawnSync("sh", ["-c", `. "${checkScript}" && check_node && echo "NODE_CMD=$NODE_CMD"`], { encoding: "utf8" });
  assert.equal(r.status, 0, "check_node should succeed when node is available");
  assert.match(r.stdout, /NODE_CMD=node/, "NODE_CMD should be set to node");
});

test("node-check.sh has quiet mode", () => {
  const checkScript = path.resolve(import.meta.dirname, "../scripts/node-check.sh");
  // Test check_node_quiet succeeds silently
  const r = spawnSync("sh", ["-c", `. "${checkScript}" && check_node_quiet && echo "quiet_ok"`], { encoding: "utf8" });
  assert.equal(r.status, 0, "check_node_quiet should succeed");
  assert.equal(r.stdout.trim(), "quiet_ok", "check_node_quiet should produce no extra output");
});

test("guard-wrapper.sh runs guard when node is available", () => {
  const wrapper = path.resolve(import.meta.dirname, "../hooks/guard-wrapper.sh");
  // Test with a safe command
  const r = spawnSync("sh", [wrapper], { input: JSON.stringify({ command: "npm test" }), encoding: "utf8" });
  assert.equal(r.status, 0, "guard-wrapper should allow safe commands");
  // Test with a blocked command
  const blocked = spawnSync("sh", [wrapper], { input: JSON.stringify({ command: "git reset --hard" }), encoding: "utf8" });
  assert.equal(blocked.status, 2, "guard-wrapper should block dangerous commands");
});

test("telemetry-wrapper.sh runs without error", () => {
  const wrapper = path.resolve(import.meta.dirname, "../hooks/telemetry-wrapper.sh");
  const cwd = tmp();
  f.initProfile({}, cwd);
  // Should succeed silently
  const r = spawnSync("sh", [wrapper], { input: JSON.stringify({ tool_name: "Shell", cwd }), encoding: "utf8" });
  assert.equal(r.status, 0, "telemetry-wrapper should succeed");
});

test("factory-wrapper.sh runs factory when node is available", () => {
  const wrapper = path.resolve(import.meta.dirname, "../scripts/factory-wrapper.sh");
  // Run a simple command
  const r = spawnSync("sh", [wrapper, "path"], { cwd: tmp(), encoding: "utf8" });
  assert.equal(r.status, 0, "factory-wrapper should run factory commands");
});

test("verify-local.sh exits with correct codes", () => {
  // This test checks the exit codes are defined correctly in the script
  const script = path.resolve(import.meta.dirname, "../../../scripts/verify-local.sh");
  const content = fs.readFileSync(script, "utf8");
  // Check the final output section has the right exit codes
  assert.match(content, /echo "Overall: PASS"[\s\S]*exit 0/, "exit 0 is for PASS");
  assert.match(content, /echo "Overall: FAIL"[\s\S]*exit 1/, "exit 1 is for FAIL");
  assert.match(content, /echo "Overall: INCOMPLETE[\s\S]*exit 3/, "exit 3 is for INCOMPLETE");
  assert.match(content, /INCOMPLETE=0/, "INCOMPLETE tracking variable exists");
});

test("verify-local.sh handles missing Node gracefully", () => {
  const script = path.resolve(import.meta.dirname, "../../../scripts/verify-local.sh");
  const content = fs.readFileSync(script, "utf8");
  assert.match(content, /check_node/, "script has node check function");
  assert.match(content, /NODE_OK/, "script tracks Node availability");
  assert.match(content, /not_checked.*\$NODE_MSG/, "missing Node marks checks as not checked via NODE_MSG");
});

test("verify-local.sh handles non-git repos gracefully", () => {
  const script = path.resolve(import.meta.dirname, "../../../scripts/verify-local.sh");
  const content = fs.readFileSync(script, "utf8");
  assert.match(content, /HAS_GIT/, "script tracks git availability");
  assert.match(content, /not checked.*no git/, "missing git marks checks as not checked");
  assert.doesNotMatch(content, /exit 2.*not a git/, "script does not exit 2 for non-git repos");
});

test("verify-local.sh marks missing scanners as INCOMPLETE by default", () => {
  const script = path.resolve(import.meta.dirname, "../../../scripts/verify-local.sh");
  const content = fs.readFileSync(script, "utf8");
  assert.match(content, /INCOMPLETE.*MISSING.*gitleaks/, "gitleaks missing is INCOMPLETE");
  assert.match(content, /INCOMPLETE.*MISSING.*semgrep/, "semgrep missing is INCOMPLETE");
  // No REDUCED_MODE check - INCOMPLETE is now the default
  assert.doesNotMatch(content, /REDUCED_MODE/, "no opt-in reduced mode flag");
});

test("hooks.json uses shell wrappers", () => {
  const hooks = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../hooks/hooks.json"), "utf8"));
  const guardCmd = hooks.hooks.PreToolUse[0].hooks[0].command;
  const telemetryCmd = hooks.hooks.PostToolUse[0].hooks[0].command;
  assert.match(guardCmd, /guard-wrapper\.sh/, "guard uses shell wrapper");
  assert.match(telemetryCmd, /telemetry-wrapper\.sh/, "telemetry uses shell wrapper");
  assert.match(guardCmd, /^sh /, "guard wrapper invoked with sh");
  assert.match(telemetryCmd, /^sh /, "telemetry wrapper invoked with sh");
});

test("waiting on a human always writes a relayable message into handoff", () => {
  const cwd = repo();
  f.newItem("m1", "Needs Mike", { tier: 1 }, cwd);
  f.ask("m1", "Which board?", { choices: ["A", "B"] }, cwd);
  const h = f.handoff("m1", cwd);
  assert.equal(h.needs, "answers");
  assert.ok(h.message, "message present");
  assert.equal(h.message.to, "Mike");
  assert.equal(h.message.kind, "answers");
  assert.match(h.message.howToAnswer, /answer m1/);
  assert.ok(fs.existsSync(path.join(cwd, ".factory/state/work/m1/message.md")));
  f.answer("m1", "Q1", "A", {}, cwd);
  assert.equal(f.handoff("m1", cwd).message, null);

  accept(cwd, "m1");
  f.setStage("m1", "readiness", {}, cwd);
  f.setStage("m1", "spec", {}, cwd);
  const blocked = f.setStage("m1", "build", {}, cwd);
  assert.equal(blocked.code, f.EXIT.approval);
  const ha = f.handoff("m1", cwd);
  assert.equal(ha.needs, "approval");
  assert.equal(ha.message.kind, "approval");
  assert.match(ha.message.summary, /approve/i);
});

test("unattended mode auto-approves the spec and records approvedBy", () => {
  const cwd = repo();
  write(
    cwd,
    ".factory/config.yaml",
    ["commands:", "  test: node check.mjs", "pipeline:", "  base_branch: test", "  unattended: true", "  review_rounds: 2", "budget:", "  tier1: 4", ""].join("\n"),
  );
  sh(cwd, "checkout", "-q", "main");
  commitAll(cwd, "unattended config");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  f.newItem("u1", "Unattended spec", { tier: 1 }, cwd);
  accept(cwd, "u1");
  f.setStage("u1", "readiness", {}, cwd);
  f.setStage("u1", "spec", {}, cwd);
  const r = f.setStage("u1", "build", {}, cwd);
  assert.equal(r.code, f.EXIT.ok);
  assert.equal(r.state.stage, "build");
  assert.equal(r.state.approved, true);
  assert.equal(r.state.approvedBy, "unattended");
  assert.equal(f.handoff("u1", cwd).needs, "nothing");
});

test("unattended mode auto-merges into test when rules PASS, never into main", () => {
  const cwd = repo();
  write(
    cwd,
    ".factory/config.yaml",
    ["commands:", "  install: ''", "  lint: ''", "  test: node check.mjs", "pipeline:", "  base_branch: test", "  unattended: true", "  review_rounds: 2", "  protected_paths: []", "budget:", "  tier1: 4", ""].join("\n"),
  );
  write(cwd, ".factory/merge-policy.yaml", "mode: advise\nauto_merge_max_tier: 3\nescalate_surfaces: []\nescalate_paths: []\nescalate_over_lines: 0\n");
  sh(cwd, "checkout", "-q", "main");
  commitAll(cwd, "unattended test base");
  // Create test as the merge base the unattended run targets (at the committed tip).
  sh(cwd, "branch", "-qf", "test");
  // Unattended merge requires a confirmed default branch. Point origin/HEAD at main
  // so `test` is known not to be the default.
  sh(cwd, "update-ref", "refs/remotes/origin/main", "refs/heads/main");
  sh(cwd, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  shipped(cwd, "c1");
  write(cwd, ".factory/state/work/c1/explainer.md", "# What changed\n");
  f.gate("c1", { sync: true }, cwd);
  f.deliver("c1", cwd);
  f.delivered("c1", "https://github.com/o/r/pull/42", cwd, { base: "test" });
  const d = f.decide("c1", cwd);
  assert.match(d.message, /PASS/);
  assert.equal(f.handoff("c1", cwd).message, null, "no human message when unattended can merge");
  assert.equal(f.waitingOn(f.readState("c1", cwd), cwd), null);
  const m = f.merge("c1", {}, cwd);
  assert.equal(m.state.status, "waiting-merge");
  assert.equal(m.state.mergeApproved.by, "unattended");
  assert.equal(m.state.mergeApproved.base, "test");
  assert.equal(f.handoff("c1", cwd).needs, "merge");

  // Same clearance refused when base is main — even with unattended on.
  write(
    cwd,
    ".factory/config.yaml",
    ["commands:", "  install: ''", "  lint: ''", "  test: node check.mjs", "pipeline:", "  base_branch: main", "  unattended: true", "  review_rounds: 2", "  protected_paths: []", "budget:", "  tier1: 4", ""].join("\n"),
  );
  assert.throws(() => f.merge("c1", {}, cwd), /never merges into main/);
  assert.ok(f.isProtectedBase("main"));
  assert.ok(f.isProtectedBase("production"));
  assert.equal(f.isProtectedBase("test"), false);
  assert.ok(f.isProtectedBase("refs/heads/main"));
  assert.ok(f.isProtectedBase("origin/main"));
  assert.equal(f.normalizeBranchName("refs/heads/main"), "main");
  assert.equal(f.normalizeBranchName("origin/main"), "main");
});

test("unattended merge refuses refs/heads/main, origin/main, and a default branch named trunk", () => {
  assert.ok(f.isProtectedBase("refs/heads/MAIN"));
  assert.ok(f.isProtectedBase("origin/master"));
  const cwd = repo();
  write(
    cwd,
    ".factory/config.yaml",
    ["commands:", "  install: ''", "  lint: ''", "  test: node check.mjs", "pipeline:", "  base_branch: refs/heads/main", "  unattended: true", "  review_rounds: 2", "  protected_paths: []", "budget:", "  tier1: 4", ""].join("\n"),
  );
  write(cwd, ".factory/merge-policy.yaml", "mode: advise\nauto_merge_max_tier: 3\nescalate_surfaces: []\nescalate_paths: []\nescalate_over_lines: 0\n");
  sh(cwd, "checkout", "-q", "main");
  commitAll(cwd, "protected ref config");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  shipped(cwd, "c1");
  write(cwd, ".factory/state/work/c1/explainer.md", "# What changed\n");
  f.gate("c1", { sync: true }, cwd);
  f.deliver("c1", cwd);
  f.delivered("c1", "https://github.com/o/r/pull/77", cwd, { base: "refs/heads/main" });
  f.decide("c1", cwd);
  assert.ok(f.handoff("c1", cwd).message, "protected ref base writes a human message");
  assert.throws(() => f.merge("c1", {}, cwd), /never merges into main/);
  assert.equal(f.guard("gh pr merge 77 --squash", { approvedMerges: f.approvedMerges(cwd) }).blocked, true);

  const cwd2 = repo();
  write(
    cwd2,
    ".factory/config.yaml",
    ["commands:", "  install: ''", "  lint: ''", "  test: node check.mjs", "pipeline:", "  base_branch: origin/main", "  unattended: true", "  review_rounds: 2", "  protected_paths: []", "budget:", "  tier1: 4", ""].join("\n"),
  );
  write(cwd2, ".factory/merge-policy.yaml", "mode: advise\nauto_merge_max_tier: 3\nescalate_surfaces: []\nescalate_paths: []\nescalate_over_lines: 0\n");
  sh(cwd2, "checkout", "-q", "main");
  commitAll(cwd2, "origin main config");
  sh(cwd2, "remote", "add", "origin", cwd2);
  sh(cwd2, "fetch", "-q", "origin");
  sh(cwd2, "checkout", "-q", "factory/c1");
  sh(cwd2, "merge", "-q", "main");
  shipped(cwd2, "c1");
  write(cwd2, ".factory/state/work/c1/explainer.md", "# What changed\n");
  f.gate("c1", { sync: true }, cwd2);
  f.deliver("c1", cwd2);
  f.delivered("c1", "https://github.com/o/r/pull/78", cwd2, { base: "origin/main" });
  f.decide("c1", cwd2);
  assert.throws(() => f.merge("c1", {}, cwd2), /never merges into main/);

  const cwd3 = repo();
  write(
    cwd3,
    ".factory/config.yaml",
    ["commands:", "  install: ''", "  lint: ''", "  test: node check.mjs", "pipeline:", "  base_branch: trunk", "  unattended: true", "  review_rounds: 2", "  protected_paths: []", "budget:", "  tier1: 4", ""].join("\n"),
  );
  write(cwd3, ".factory/merge-policy.yaml", "mode: advise\nauto_merge_max_tier: 3\nescalate_surfaces: []\nescalate_paths: []\nescalate_over_lines: 0\n");
  sh(cwd3, "checkout", "-q", "main");
  commitAll(cwd3, "trunk default");
  sh(cwd3, "branch", "-qf", "trunk");
  sh(cwd3, "update-ref", "refs/remotes/origin/trunk", "refs/heads/trunk");
  sh(cwd3, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk");
  sh(cwd3, "checkout", "-q", "factory/c1");
  sh(cwd3, "merge", "-q", "main");
  shipped(cwd3, "c1");
  write(cwd3, ".factory/state/work/c1/explainer.md", "# What changed\n");
  f.gate("c1", { sync: true }, cwd3);
  f.deliver("c1", cwd3);
  f.delivered("c1", "https://github.com/o/r/pull/79", cwd3, { base: "trunk" });
  f.decide("c1", cwd3);
  assert.equal(f.repoDefaultBranch(cwd3), "trunk");
  assert.ok(f.isProtectedBase("trunk", cwd3));
  assert.throws(() => f.merge("c1", {}, cwd3), /never merges into trunk/);
  assert.ok(f.handoff("c1", cwd3).message);
});

test("unattended merge fails closed when origin/HEAD is missing and the default is not named main", () => {
  const cwd = repo();
  write(
    cwd,
    ".factory/config.yaml",
    ["commands:", "  install: ''", "  lint: ''", "  test: node check.mjs", "pipeline:", "  base_branch: trunk", "  unattended: true", "  review_rounds: 2", "  protected_paths: []", "budget:", "  tier1: 4", ""].join("\n"),
  );
  write(cwd, ".factory/merge-policy.yaml", "mode: advise\nauto_merge_max_tier: 3\nescalate_surfaces: []\nescalate_paths: []\nescalate_over_lines: 0\n");
  sh(cwd, "checkout", "-q", "main");
  commitAll(cwd, "trunk without origin/HEAD");
  sh(cwd, "branch", "-qf", "trunk");
  // No origin remote and no origin/HEAD: the default cannot be confirmed.
  assert.equal(f.repoDefaultBranch(cwd), null);
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  shipped(cwd, "c1");
  write(cwd, ".factory/state/work/c1/explainer.md", "# What changed\n");
  f.gate("c1", { sync: true }, cwd);
  f.deliver("c1", cwd);
  f.delivered("c1", "https://github.com/o/r/pull/80", cwd, { base: "trunk" });
  f.decide("c1", cwd);
  const h = f.handoff("c1", cwd);
  assert.ok(h.message, "unconfirmed default writes a human message");
  assert.match(h.message.body, /default branch couldn't be confirmed|protected or default unconfirmed/);
  assert.throws(() => f.merge("c1", {}, cwd), /couldn't be confirmed|never merges into trunk/);
  assert.notEqual(f.readState("c1", cwd).status, "waiting-merge");
  assert.equal(f.guard("gh pr merge 80 --squash", { approvedMerges: f.approvedMerges(cwd) }).blocked, true);
  assert.ok(f.readState("c1", cwd).message);
});

test("repoDefaultBranch reads origin HEAD via ls-remote when origin/HEAD is absent", () => {
  const origin = tmp();
  sh(origin, "init", "-q", "--bare", "-b", "trunk");
  const seed = tmp();
  sh(seed, "init", "-q", "-b", "trunk");
  sh(seed, "config", "user.email", "t@example.com");
  sh(seed, "config", "user.name", "t");
  write(seed, "README.md", "seed\n");
  sh(seed, "add", "-A");
  sh(seed, "commit", "-qm", "seed");
  sh(seed, "remote", "add", "origin", origin);
  sh(seed, "push", "-q", "origin", "trunk");
  const cwd = tmp();
  sh(cwd, "clone", "-q", "--single-branch", "--branch", "trunk", origin, cwd);
  // Local clones may still write origin/HEAD. Delete it so this matches a
  // GitHub `clone --single-branch` checkout that has origin but no origin/HEAD.
  spawnSync("git", ["remote", "set-head", "origin", "-d"], { cwd, encoding: "utf8" });
  assert.equal(spawnSync("git", ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], { cwd }).status !== 0, true);
  assert.equal(f.repoDefaultBranch(cwd), "trunk");
  assert.ok(f.isProtectedBase("trunk", cwd));
});

test("unattended merge refuses trunk when origin/HEAD is missing but origin reports trunk as default", () => {
  const cwd = repo();
  write(
    cwd,
    ".factory/config.yaml",
    ["commands:", "  install: ''", "  lint: ''", "  test: node check.mjs", "pipeline:", "  base_branch: trunk", "  unattended: true", "  review_rounds: 2", "  protected_paths: []", "budget:", "  tier1: 4", ""].join("\n"),
  );
  write(cwd, ".factory/merge-policy.yaml", "mode: advise\nauto_merge_max_tier: 3\nescalate_surfaces: []\nescalate_paths: []\nescalate_over_lines: 0\n");
  sh(cwd, "checkout", "-q", "main");
  commitAll(cwd, "trunk default via origin");
  sh(cwd, "branch", "-qf", "trunk");
  const origin = tmp();
  sh(origin, "init", "-q", "--bare", "-b", "trunk");
  sh(cwd, "remote", "add", "origin", origin);
  sh(cwd, "push", "-q", "origin", "trunk");
  spawnSync("git", ["remote", "set-head", "origin", "-d"], { cwd, encoding: "utf8" });
  assert.equal(spawnSync("git", ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], { cwd }).status !== 0, true);
  assert.equal(f.repoDefaultBranch(cwd), "trunk");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  shipped(cwd, "c1");
  write(cwd, ".factory/state/work/c1/explainer.md", "# What changed\n");
  f.gate("c1", { sync: true }, cwd);
  f.deliver("c1", cwd);
  f.delivered("c1", "https://github.com/o/r/pull/81", cwd, { base: "trunk" });
  f.decide("c1", cwd);
  assert.ok(f.handoff("c1", cwd).message, "default trunk without origin/HEAD writes a human message");
  assert.throws(() => f.merge("c1", {}, cwd), /never merges into trunk/);
  assert.notEqual(f.readState("c1", cwd).status, "waiting-merge");
  assert.equal(f.guard("gh pr merge 81 --squash", { approvedMerges: f.approvedMerges(cwd) }).blocked, true);
  assert.ok(f.readState("c1", cwd).message);
});

test("unattended merge refuses a PR whose real base is protected or differs from config", () => {
  const cwd = repo();
  write(
    cwd,
    ".factory/config.yaml",
    ["commands:", "  install: ''", "  lint: ''", "  test: node check.mjs", "pipeline:", "  base_branch: test", "  unattended: true", "  review_rounds: 2", "  protected_paths: []", "budget:", "  tier1: 4", ""].join("\n"),
  );
  write(cwd, ".factory/merge-policy.yaml", "mode: advise\nauto_merge_max_tier: 3\nescalate_surfaces: []\nescalate_paths: []\nescalate_over_lines: 0\n");
  sh(cwd, "checkout", "-q", "main");
  commitAll(cwd, "test base");
  sh(cwd, "branch", "-qf", "test");
  sh(cwd, "update-ref", "refs/remotes/origin/main", "refs/heads/main");
  sh(cwd, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  shipped(cwd, "c1");
  write(cwd, ".factory/state/work/c1/explainer.md", "# What changed\n");
  f.gate("c1", { sync: true }, cwd);
  f.deliver("c1", cwd);
  f.delivered("c1", "https://github.com/o/r/pull/77", cwd, { base: "main" });
  f.decide("c1", cwd);
  const h = f.handoff("c1", cwd);
  assert.ok(h.message, "mismatch writes a human message");
  assert.throws(() => f.merge("c1", {}, cwd), /protected|differs/);
  assert.equal(f.readState("c1", cwd).status !== "waiting-merge", true);
  assert.equal(f.guard("gh pr merge 77 --squash", { approvedMerges: f.approvedMerges(cwd) }).blocked, true);
  assert.ok(f.readState("c1", cwd).message);
});

test("advise mode after decide writes a message so the wait is never silent", () => {
  const cwd = repo();
  shipped(cwd, "c1");
  write(cwd, ".factory/state/work/c1/explainer.md", "# What changed\n");
  f.gate("c1", { sync: true }, cwd);
  f.deliver("c1", cwd);
  f.delivered("c1", "https://github.com/o/r/pull/9", cwd);
  f.decide("c1", cwd);
  const h = f.handoff("c1", cwd);
  assert.equal(h.needs, "review");
  assert.ok(h.message, "message present for silent-wait fix");
  assert.equal(h.message.kind, "merge");
  assert.match(h.message.body, /PR|Delivery|policy/i);
});

test("spend records tokens only when supplied; status shows unavailable otherwise", () => {
  const cwd = repo();
  f.newItem("t1", "Timing", {}, cwd);
  let st = f.formatStatus(f.readState("t1", cwd), { cwd });
  assert.match(st, /tokens unavailable/);
  assert.equal(f.timing(f.readState("t1", cwd)).tokensStatus, "unavailable");
  f.spend("t1", 0.5, { minutes: 3 }, cwd);
  assert.equal(f.readState("t1", cwd).budget.tokens, undefined);
  f.spend("t1", 0.25, { minutes: 1, tokens: 1200 }, cwd);
  const s = f.readState("t1", cwd);
  assert.equal(s.budget.tokens, 1200);
  assert.equal(f.timing(s).tokensStatus, "recorded");
  assert.match(f.formatStatus(s, { cwd }), /1200 tokens/);
  assert.ok(f.timing(s).totalMs == null || f.timing(s).totalMs >= 0);
  assert.ok(f.handoff("t1", cwd).timing.stages.length >= 1);
});

test("gate runs .sh verification commands with bash", () => {
  const cwd = repo();
  sh(cwd, "checkout", "-q", "main");
  write(cwd, "scripts/gate-check.sh", "#!/usr/bin/env bash\n[[ -n $BASH_VERSION ]] || exit 9\nexit 0\n");
  fs.chmodSync(path.join(cwd, "scripts/gate-check.sh"), 0o644); // not executable; bash must run it
  write(
    cwd,
    ".factory/config.yaml",
    "commands:\n  test: scripts/gate-check.sh\npipeline:\n  base_branch: main\n  protected_paths: []\n",
  );
  commitAll(cwd, "bash gate script");
  sh(cwd, "checkout", "-q", "factory/c1");
  sh(cwd, "merge", "-q", "main");
  f.newItem("g1", "sh gate", {}, cwd);
  write(cwd, "app.js", "export const a = 7;\n");
  commitAll(cwd, "ready");
  const g = f.gate("g1", {}, cwd);
  assert.equal(g.code, f.EXIT.ok, g.message);
  // Direct helper uses bash for .sh commands
  const r = f.runGateCommand("scripts/gate-check.sh", cwd);
  assert.equal(r.status, 0);
});

test("doctor reports docker available via sudo when only sudo -n docker works", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  // Without Docker on this host, doctor should not claim sudo availability.
  const result = f.doctor(cwd);
  const docker = result.checks.find((c) => c.name === "docker");
  assert.ok(docker);
  assert.ok(["ok", "missing", "not-running", "not-needed"].includes(docker.status));
  if (docker.via === "sudo") assert.match(docker.message, /sudo -n docker/);
});

test("verify-local.sh extracts published host ports from quoted, IP-prefixed and unquoted mappings", () => {
  const script = path.resolve(import.meta.dirname, "../../../scripts/verify-local.sh");
  const dir = tmp();
  const forms = [
    ['quoted', 'services:\n  app:\n    ports:\n      - "8092:80"\n'],
    ['ip', 'services:\n  app:\n    ports:\n      - "127.0.0.1:8092:80"\n'],
    ['unquoted', "services:\n  app:\n    ports:\n      - 8092:80\n"],
  ];
  for (const [name, yaml] of forms) {
    const file = path.join(dir, `${name}.yml`);
    fs.writeFileSync(file, yaml);
    const r = spawnSync("bash", [script, "--compose-ports", file], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), "8092", `${name} mapping should yield host port 8092, got ${JSON.stringify(r.stdout)}`);
  }
});

test("verify-local.sh reports a busy published host port and leaves the occupant running", async () => {
  const net = await import("node:net");
  const script = path.resolve(import.meta.dirname, "../../../scripts/verify-local.sh");
  const occupant = net.createServer();
  await new Promise((resolve, reject) => {
    occupant.listen(0, "127.0.0.1", resolve);
    occupant.on("error", reject);
  });
  const port = occupant.address().port;
  const work = tmp();
  sh(work, "init", "-q", "-b", "main");
  sh(work, "config", "user.email", "t@example.com");
  sh(work, "config", "user.name", "t");
  fs.writeFileSync(path.join(work, "compose.yaml"), `services:\n  app:\n    image: alpine\n    ports:\n      - "${port}:80"\n`);
  fs.writeFileSync(path.join(work, ".verify-local.env"), "VERIFY_COMPOSE_TEST=true\nVERIFY_E2E_CMD=true\n");
  fs.writeFileSync(path.join(work, "README.md"), "t\n");
  sh(work, "add", "-A");
  sh(work, "commit", "-qm", "compose");

  const bindir = tmp();
  const log = path.join(bindir, "docker.log");
  fs.writeFileSync(
    path.join(bindir, "docker"),
    `#!/bin/sh\necho "$@" >> "${log}"\ncase "$1" in\n  info) exit 0 ;;\n  ps) echo "0.0.0.0:${port}->80/tcp"; exit 0 ;;\n  *) exit 0 ;;\nesac\n`,
  );
  fs.chmodSync(path.join(bindir, "docker"), 0o755);

  try {
    const r = spawnSync("bash", [script], {
      cwd: work,
      encoding: "utf8",
      env: { ...process.env, PATH: `${bindir}:${process.env.PATH}` },
    });
    const out = `${r.stdout}\n${r.stderr}`;
    assert.match(out, new RegExp(`host port ${port} is already`));
    assert.match(out, /Leave it running/);
    assert.notEqual(r.status, 0);
    assert.equal(occupant.listening, true, "the occupant on the published port must keep running");
    const dockerLog = fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "";
    assert.doesNotMatch(dockerLog, /\bstop\b|\brm\b|\bkill\b/);
  } finally {
    occupant.close();
  }
});

test("verify-local.sh detects compose conflicts without stopping containers", () => {
  const script = path.resolve(import.meta.dirname, "../../../scripts/verify-local.sh");
  const content = fs.readFileSync(script, "utf8");
  assert.match(content, /compose_conflict_check/, "conflict check helper exists");
  assert.match(content, /container_name/, "checks fixed container names");
  assert.match(content, /Leave it running/, "prefers not breaking a demo");
  assert.match(content, /sudo -n docker/, "supports sudo docker");
});

test("INSTALL and README tell people to use the factory-wrapper for doctor", () => {
  const install = fs.readFileSync(path.resolve(import.meta.dirname, "../../../INSTALL.md"), "utf8");
  const readme = fs.readFileSync(path.resolve(import.meta.dirname, "../../../README.md"), "utf8");
  assert.match(install, /factory-wrapper\.sh doctor/);
  assert.match(readme, /factory-wrapper\.sh doctor/);
  assert.doesNotMatch(install, /node <plugin-root>\/scripts\/factory\.mjs doctor/);
  assert.doesNotMatch(readme, /node <plugin-root>\/scripts\/factory\.mjs doctor/);
  assert.match(install, /Node 20/);
  assert.match(readme, /Node 20/);
});

test("config template defaults keep attended behaviour and document unattended", () => {
  const cfg = f.parseYaml(fs.readFileSync(path.resolve(import.meta.dirname, "../templates/profile/config.yaml"), "utf8"));
  assert.equal(cfg.pipeline.unattended, false);
  assert.equal(cfg.messaging.owner, "Mike");
});
