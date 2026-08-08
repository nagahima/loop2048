"use strict";
const { runBatch } = require("./sim");
const fs = require("fs");

const N_GAMES = Number(process.argv[2] || 200);
const EPSILON = Number(process.argv[3] || 0.10); // 暫定値。実戦ログ較正までのプレースホルダ

const CONFIGS = {
  fair_kappa0: { mode: "fair" },
  director_kappa0_9: { mode: "director" }, // DEFAULT_CONFIGのkappaBase=0.9を使用
  malice_kappa2_5: { mode: "malice" },
};

console.log(`=== ベースライン測定  games=${N_GAMES}  epsilon=${EPSILON} ===\n`);

const results = {};
for (const [name, cfg] of Object.entries(CONFIGS)) {
  const t0 = Date.now();
  const { aggregate } = runBatch(cfg, EPSILON, N_GAMES, hashSeed(name));
  const dt = ((Date.now() - t0) / 1000).toFixed(1);
  results[name] = aggregate;

  console.log(`--- ${name}  (${dt}s) ---`);
  console.log(`  平均スコア      : ${aggregate.meanScore.toFixed(0)}`);
  console.log(`  平均手数        : ${aggregate.meanMoves.toFixed(1)}`);
  console.log(`  平均最大タイル  : ${aggregate.meanMaxTile.toFixed(0)}  (最高到達 ${aggregate.maxTileTop})`);
  console.log(`  平均回復回数    : ${aggregate.meanRecoveries.toFixed(2)}`);
  console.log(`  平均S           : ${aggregate.meanS.toFixed(3)}  (sd ${aggregate.sdS.toFixed(3)})`);
  console.log(`  理不尽死率      : ${(aggregate.unfairDeathRate * 100).toFixed(2)}%`);
  console.log(`  予算超過率      : ${(aggregate.budgetOverrunRate * 100).toFixed(2)}%`);
  console.log(`  平均KL消費      : ${aggregate.meanKlSpent.toFixed(3)}`);
  if (aggregate.chi2) {
    console.log(`  露見検定        : chi2=${aggregate.chi2.x.toFixed(2)}  p=${aggregate.chi2.p.toFixed(4)}  n=${aggregate.chi2.n}`);
  } else {
    console.log(`  露見検定        : n不足`);
  }
  console.log(`  ゲート          : ${aggregate.gate.pass ? "PASS" : "FAIL — " + aggregate.gate.reasons.join(" / ")}`);
  console.log("");
}

const outPath = "/mnt/user-data/outputs/baseline_m0_m1.json";
fs.writeFileSync(
  outPath,
  JSON.stringify({ timestamp: new Date().toISOString(), nGames: N_GAMES, epsilon: EPSILON, results }, null, 2)
);
console.log(`書き出し: ${outPath}`);

function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
