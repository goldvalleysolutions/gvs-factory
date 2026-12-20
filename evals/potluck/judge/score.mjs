#!/usr/bin/env node
// Usage: node judge/score.mjs
// Reads judge/results/<approach>/ (written by run.sh, the runner and the rubric review)
// and writes judge/results/scorecard.md and scorecard.json.
//
// Per approach, the results folder holds:
//   card-N.json          Playwright JSON for the build at tag card-N (from run.sh)
//   card-N.checks.json   { checkExit, highOrCriticalVulns } (from run.sh)
//   metrics.json         { "card-1": { minutes, costUsd, questions, stops, hitCap }, ... } (from the run log)
//   rubric.json          { "card-1": { quality, standards, questions, handoff }, ... } scores 1–5 (from the rubric review)
import fs from "node:fs";
import path from "node:path";

const RESULTS = path.join(path.dirname(new URL(import.meta.url).pathname), "results");
const CARDS = [1, 2, 3, 4, 5];
const WEIGHTS = { tests: 40, regressions: 15, checks: 5, rubric: 20, human: 10, efficiency: 10 };

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback);

function suiteCounts(report) {
  const out = {};
  const walk = (suite, file) => {
    const f = file ?? suite.file;
    for (const spec of suite.specs ?? [])
      for (const t of spec.tests) {
        out[f] ??= { passed: 0, total: 0 };
        if (t.status === "skipped") continue;
        out[f].total++;
        if (t.results.at(-1)?.status === "passed") out[f].passed++;
      }
    for (const child of suite.suites ?? []) walk(child, f);
  };
  for (const s of report?.suites ?? []) walk(s);
  return out;
}

const rate = (c) => (c && c.total ? c.passed / c.total : 0);

function scoreApproach(dir) {
  const metrics = readJson(path.join(dir, "metrics.json"), {});
  const rubric = readJson(path.join(dir, "rubric.json"), {});
  const lastTag = CARDS.map((n) => `card-${n}`).filter((t) => fs.existsSync(path.join(dir, `${t}.json`))).at(-1);
  const last = lastTag ? suiteCounts(readJson(path.join(dir, `${lastTag}.json`))) : {};

  const cards = CARDS.map((n) => {
    const tag = `card-${n}`;
    const counts = suiteCounts(readJson(path.join(dir, `${tag}.json`)));
    const checks = readJson(path.join(dir, `${tag}.checks.json`), { checkExit: 1, highOrCriticalVulns: -1 });
    return {
      card: n,
      tests: rate(counts[`card${n}.spec.ts`]),
      regression: rate(counts["regression.spec.ts"]),
      checksClean: checks.checkExit === 0 && checks.highOrCriticalVulns === 0,
      metrics: metrics[tag] ?? {},
      rubric: rubric[tag] ?? {},
    };
  });

  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  // Regressions: the regression suite plus every earlier card's suite, at the final tag.
  const keep = [rate(last["regression.spec.ts"]), ...CARDS.map((n) => rate(last[`card${n}.spec.ts`]))];
  const rubricAvg = avg(cards.flatMap((c) => ["quality", "standards", "handoff"].map((k) => c.rubric[k]).filter(Boolean))) / 5;
  // Human load: card 4 should ask (questions > 0); the rest should need at most one stop.
  const human = avg(
    cards.map((c) => {
      const q = c.metrics.questions ?? 0;
      const stops = c.metrics.stops ?? 0;
      const asked = c.card === 4 ? (q > 0 ? 1 : 0) : 1;
      return (asked + (stops <= 1 ? 1 : stops <= 2 ? 0.5 : 0) + (c.rubric.questions ?? 3) / 5) / 3;
    }),
  );
  const cost = cards.reduce((a, c) => a + (c.metrics.costUsd ?? 0), 0);
  const minutes = cards.reduce((a, c) => a + (c.metrics.minutes ?? 0), 0);

  return {
    cards,
    parts: {
      tests: avg(cards.map((c) => c.tests)),
      regressions: avg(keep),
      checks: avg(cards.map((c) => (c.checksClean ? 1 : 0))),
      rubric: rubricAvg,
      human,
    },
    cost,
    minutes,
    capsHit: cards.filter((c) => c.metrics.hitCap).length,
  };
}

const approaches = fs.existsSync(RESULTS)
  ? fs.readdirSync(RESULTS).filter((d) => fs.statSync(path.join(RESULTS, d)).isDirectory())
  : [];
const scored = Object.fromEntries(approaches.map((a) => [a, scoreApproach(path.join(RESULTS, a))]));

// Efficiency is relative: the cheapest and fastest approach that ran scores 1.
const minCost = Math.min(...Object.values(scored).map((s) => s.cost || Infinity));
const minTime = Math.min(...Object.values(scored).map((s) => s.minutes || Infinity));
for (const s of Object.values(scored)) {
  const c = s.cost ? minCost / s.cost : 0;
  const t = s.minutes ? minTime / s.minutes : 0;
  s.parts.efficiency = (c + t) / 2;
  s.total = Object.entries(WEIGHTS).reduce((sum, [k, w]) => sum + w * (s.parts[k] ?? 0), 0);
}

const pct = (x) => `${Math.round(x * 100)}%`;
const lines = [
  "# Potluck bake-off scorecard",
  "",
  `Weights: ${Object.entries(WEIGHTS).map(([k, w]) => `${k} ${w}`).join(", ")}.`,
  "",
  "| Approach | Total | Card tests | No regressions | Checks clean | Rubric | Human load | Efficiency | Cost | Minutes | Caps hit |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ...Object.entries(scored)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([a, s]) =>
      `| ${a} | ${s.total.toFixed(1)} | ${pct(s.parts.tests)} | ${pct(s.parts.regressions)} | ${pct(s.parts.checks)} | ${pct(s.parts.rubric)} | ${pct(s.parts.human)} | ${pct(s.parts.efficiency)} | $${s.cost.toFixed(2)} | ${Math.round(s.minutes)} | ${s.capsHit} |`,
    ),
  "",
  "## Per card",
  "",
  "| Approach | Card | Tests | Regression suite | Checks | Questions | Stops | Minutes | Cost |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ...Object.entries(scored).flatMap(([a, s]) =>
    s.cards.map(
      (c) =>
        `| ${a} | ${c.card} | ${pct(c.tests)} | ${pct(c.regression)} | ${c.checksClean ? "clean" : "not clean"} | ${c.metrics.questions ?? "–"} | ${c.metrics.stops ?? "–"} | ${c.metrics.minutes ?? "–"} | ${c.metrics.costUsd != null ? "$" + c.metrics.costUsd.toFixed(2) : "–"} |`,
    ),
  ),
];
fs.mkdirSync(RESULTS, { recursive: true });
fs.writeFileSync(path.join(RESULTS, "scorecard.md"), lines.join("\n") + "\n");
fs.writeFileSync(path.join(RESULTS, "scorecard.json"), JSON.stringify(scored, null, 2));
console.log(lines.slice(0, 8 + Object.keys(scored).length).join("\n"));
