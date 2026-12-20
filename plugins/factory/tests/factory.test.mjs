import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import * as f from "../scripts/factory.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "factory-"));
const CLI = path.resolve(import.meta.dirname, "../scripts/factory.mjs");

test("init-profile copies templates and keeps edits", () => {
  const cwd = tmp();
  const r = f.initProfile({}, cwd);
  assert.ok(r.written > 5);
  const cfg = path.join(cwd, ".factory/config.yaml");
  fs.writeFileSync(cfg, "edited");
  f.initProfile({}, cwd);
  assert.equal(fs.readFileSync(cfg, "utf8"), "edited");
  for (const d of ["work", "audits", "overrides", "telemetry", "knowledge"]) assert.ok(fs.existsSync(path.join(cwd, ".factory", d)));
});

test("a work item walks the pipeline and stops for approval", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  const s = f.newItem("card-1", "Fix count", { tier: 1 }, cwd);
  assert.equal(s.budget.estimateUsd, 4);
  assert.ok(fs.existsSync(path.join(cwd, ".factory/work/card-1/spec.md")));
  f.setStage("card-1", "readiness", {}, cwd);
  f.setStage("card-1", "spec", {}, cwd);
  const blocked = f.setStage("card-1", "build", {}, cwd);
  assert.equal(blocked.code, f.EXIT.approval);
  assert.equal(blocked.state.status, "waiting-approval");
  const ok = f.approve("card-1", cwd);
  assert.equal(ok.state.stage, "build");
  for (const st of ["test", "review", "build", "test", "review", "ship"]) f.setStage("card-1", st, {}, cwd);
  assert.equal(f.done("card-1", { pr: "https://x/pr/1" }, cwd).state.status, "done");
});

test("can't skip stages", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  f.newItem("a", "t", {}, cwd);
  assert.throws(() => f.setStage("a", "spec", {}, cwd), /jump/);
});

test("questions put the item in waiting until all are answered", () => {
  const cwd = tmp();
  f.initProfile({}, cwd);
  f.newItem("q", "t", {}, cwd);
  const a = f.ask("q", "Which layout?", { choices: ["stack", "scroll"] }, cwd);
  assert.equal(a.code, f.EXIT.waiting);
  f.ask("q", "Size?", {}, cwd);
  f.answer("q", "Q1", "stack", cwd);
  assert.equal(f.readState("q", cwd).status, "waiting");
  f.answer("q", "Q2", "44px", cwd);
  assert.equal(f.readState("q", cwd).status, "running");
  assert.match(fs.readFileSync(path.join(cwd, ".factory/work/q/questions.md"), "utf8"), /Or write your own answer/);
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

test("guardrails", () => {
  for (const c of ["git push --force", "git push -f origin x", "git push origin main", "git reset --hard HEAD~1", "git clean -fd", "git branch -D x", "rm -rf /", "rm -rf .git"])
    assert.equal(f.guard(c).blocked, true, c);
  for (const c of ["git push origin factory/card-1", "git push -u origin feat/x", "git reset HEAD file", "git status", "rm -rf node_modules"])
    assert.equal(f.guard(c).blocked, false, c);
});

test("CLI exit codes follow the host contract", () => {
  const cwd = tmp();
  const run = (...a) => spawnSync("node", [CLI, ...a], { cwd, encoding: "utf8" });
  assert.equal(run("init-profile").status, 0);
  assert.equal(run("new", "c1", "Title", "--tier", "0").status, 0);
  assert.equal(run("ask", "c1", "What?", "--choices", "a|b").status, 10);
  assert.equal(run("guard", "git", "push", "--force").status, 2);
  const st = JSON.parse(run("status", "c1", "--json").stdout);
  assert.equal(st[0].status, "waiting");
});

test("guard hook reads the host's JSON and exits 2 on a blocked command", () => {
  const hook = path.resolve(import.meta.dirname, "../hooks/guard.mjs");
  const blocked = spawnSync("node", [hook], { input: JSON.stringify({ tool_input: { command: "git reset --hard" } }) });
  assert.equal(blocked.status, 2);
  const fine = spawnSync("node", [hook], { input: JSON.stringify({ tool_input: { command: "npm test" } }) });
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
  assert.equal(manifest.name, "factory");
});
