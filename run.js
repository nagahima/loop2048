"use strict";
// ループが叩く唯一のコマンド。
//   node run.js params/candidate_01.json --games 200 --out runs/iter01_c01.json
//
// パラメータJSONを読み、対局を回し、ゲート判定とSを出す。
// 標準出力の最後の行は必ず1行サマリ（ループが読みやすいように）。

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { runBatch } = require("./sim");

// --- 起動時に必ず凍結ガードを通す（評価器の改変を検出）---
try {
  execFileSync(process.execPath, [path.join(__dirname, "guard.js")], { stdio: "pipe" });
} catch (e) {
  console.error(e.stdout ? e.stdout.toString() : "");
  console.error(e.stderr ? e.stderr.toString() : "");
  console.error("RESULT gate=BLOCKED reason=frozen_file_modified");
  process.exit(1);
}

const args = process.argv.slice(2);
const paramFile = args[0];
if (!paramFile) {
  console.error("使い方: node run.js <params.json> [--games N] [--epsilon E] [--out file] [--seed S]");
  process.exit(1);
}
const getArg = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : def;
};

const games = Number(getArg("--games", 200));
const epsilon = Number(getArg("--epsilon", 0.1));
const seed = Number(getArg("--seed", 12345));
const outFile = getArg("--out", null);

const cfg = JSON.parse(fs.readFileSync(paramFile, "utf8"));
const label = cfg.__label || path.basename(paramFile, ".json");
delete cfg.__label;
delete cfg.__note;

const t0 = Date.now();
const { aggregate } = runBatch(cfg, epsilon, games, seed);
const secs = ((Date.now() - t0) / 1000).toFixed(1);

console.log(`=== ${label}  games=${games} epsilon=${epsilon} seed=${seed}  (${secs}s) ===`);
console.log(`  平均S           : ${aggregate.meanS.toFixed(4)}  (sd ${aggregate.sdS.toFixed(3)})`);
console.log(`  平均スコア      : ${aggregate.meanScore.toFixed(0)}`);
console.log(`  平均手数        : ${aggregate.meanMoves.toFixed(1)}`);
console.log(`  平均回復回数    : ${aggregate.meanRecoveries.toFixed(2)}`);
console.log(`  平均最大タイル  : ${aggregate.meanMaxTile.toFixed(0)} (最高 ${aggregate.maxTileTop})`);
console.log(`  理不尽死率      : ${(aggregate.unfairDeathRate * 100).toFixed(2)}%`);
console.log(`  予算超過率      : ${(aggregate.budgetOverrunRate * 100).toFixed(2)}%`);
console.log(`  平均KL消費      : ${aggregate.meanKlSpent.toFixed(3)}`);
if (aggregate.chi2) {
  console.log(`  露見検定        : chi2=${aggregate.chi2.x.toFixed(2)} p=${aggregate.chi2.p.toFixed(4)} n=${aggregate.chi2.n}`);
}
console.log(`  ゲート          : ${aggregate.gate.pass ? "PASS" : "FAIL"}`);
if (!aggregate.gate.pass) for (const r of aggregate.gate.reasons) console.log(`      - ${r}`);

const record = {
  label, timestamp: new Date().toISOString(),
  params: cfg, games, epsilon, seed,
  aggregate,
};
if (outFile) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(record, null, 2));
  console.log(`  保存            : ${outFile}`);
}

// ループが機械的に読む1行
console.log(
  `RESULT label=${label} gate=${aggregate.gate.pass ? "PASS" : "FAIL"} ` +
  `S=${aggregate.meanS.toFixed(4)} score=${aggregate.meanScore.toFixed(0)} ` +
  `p=${aggregate.chi2 ? aggregate.chi2.p.toFixed(4) : "NA"} ` +
  `overrun=${aggregate.budgetOverrunRate.toFixed(3)}`
);
