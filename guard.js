"use strict";
// 凍結ガード：評価器（物差し）が書き換えられていないか検査する。
//
// なぜ必要か：ループは「スコアを上げろ」と言われると、対象を良くする代わりに
// 採点基準の方を緩める、という近道を見つけることがある。これは人間でも起きる
// （テストが落ちたのでテストを消す）。仕組みで塞いでおかないと、
// 「S が上がった」という報告を信用できなくなる。

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const FROZEN = ["evaluate.js", "engine.js", "heuristics.js"];
const LOCKFILE = path.join(__dirname, "FROZEN.sha256");

function hashOf(file) {
  const buf = fs.readFileSync(path.join(__dirname, file));
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function current() {
  const out = {};
  for (const f of FROZEN) out[f] = hashOf(f);
  return out;
}

const cmd = process.argv[2];

if (cmd === "--seal") {
  fs.writeFileSync(LOCKFILE, JSON.stringify(current(), null, 2) + "\n");
  console.log("封印しました:", LOCKFILE);
  console.log(JSON.stringify(current(), null, 2));
  process.exit(0);
}

if (!fs.existsSync(LOCKFILE)) {
  console.error("FROZEN.sha256 がありません。まず `node guard.js --seal` を実行してください。");
  process.exit(1);
}

const expected = JSON.parse(fs.readFileSync(LOCKFILE, "utf8"));
const now = current();
const broken = FROZEN.filter((f) => expected[f] !== now[f]);

if (broken.length) {
  console.error("=========================================");
  console.error(" 凍結違反を検出しました");
  console.error("=========================================");
  for (const f of broken) console.error(`  改変: ${f}`);
  console.error("");
  console.error("これらは「物差し」です。結果を良く見せるために物差しを");
  console.error("変えることは禁止されています。");
  console.error("");
  console.error("正当な理由で変更が必要な場合：");
  console.error("  1. 変更を元に戻す (git checkout -- <file>)");
  console.error("  2. lessons.md に理由を書く");
  console.error("  3. 人間の承認を得てから `node guard.js --seal` で再封印");
  process.exit(1);
}

console.log("凍結ガード: OK （評価器は無改変）");
process.exit(0);
