"use strict";
// 「単一手としては悪手だが、長い目で見ると妙手」を判別できるかの実測。
//
// このスクリプトは観測専用。engine.js / heuristics.js / evaluate.js / director.js /
// bot.js / sim.js を一切変更せず、requireして読むだけで使う。
// 出力は analysis/ 配下のJSONのみ。
//
//   node analysis/blunder_horizon.js --games 40 --horizon 30 --sample 10
//
// 測るもの：
//  A) 深さ不一致の検出
//     bot.js は chanceAvg(m.b, 1) で手を選ぶが、sim.js の悪手量bは
//     chanceAvg(m.b, 0) で採点する。判定者はプレイヤーより1手浅い。
//     → 「bが閾値超え」と判定された手のうち、実はボット自身の
//        （より深い）評価では最善だったものの割合を数える。
//  B) 反実仮想ロールアウト
//     悪手と判定された局面から、(A)実際に指した手 と (B)判定者が
//     最善と考えた手 の両方をH手ぶん継続し、共通乱数（同一シード）で
//     比較する。H手後のVとスコアで、どちらが実際に良かったかを見る。

const path = require("path");
const fs = require("fs");
const { move, anyMove, emptyBoard } = require("../engine");
const { V, playerBest, chanceAvg } = require("../heuristics");
const { Director } = require("../director");
const { pickMove } = require("../bot");
const { mulberry32 } = require("../rng");

const args = process.argv.slice(2);
const getArg = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d;
};
const GAMES = Number(getArg("--games", 40));
const HORIZON = Number(getArg("--horizon", 30));
const SAMPLE = Number(getArg("--sample", 10)); // 1局あたり最大何件ロールアウトするか
const TAU = Number(getArg("--tau", 0.55)); // 既定の懲罰しきい値
const EPSILON = Number(getArg("--epsilon", 0.1));
const SEED = Number(getArg("--seed", 12345));
const OUT = getArg("--out", "analysis/blunder_horizon.json");

// sim.js と同一の式で悪手量bを再現する（判定者側の視点）
function blunderOf(pre, dir) {
  const bestPlan = playerBest(pre, 1); // = max_d chanceAvg(move(pre,d).b, 0)
  const m = move(pre, dir);
  if (!m.moved) return null;
  const chosenVal = chanceAvg(m.b, 0);
  const denom = Math.abs(bestPlan.value) + 1;
  const b = Math.max(0, (bestPlan.value - chosenVal) / denom) * 3;
  return { b, bestDir: bestPlan.dir, bestValue: bestPlan.value, chosenVal };
}

// ボット自身の評価（深さ1）で各手を順位付けする。乱数は消費しない
function botRanking(board) {
  const cands = [];
  for (let d = 0; d < 4; d++) {
    const m = move(board, d);
    if (m.moved) cands.push({ d, v: chanceAvg(m.b, 1) });
  }
  cands.sort((a, z) => z.v - a.v);
  return cands;
}

// 指定局面からH手継続する。共通乱数のため seed を外から与える
function rollout(boardAfterMove, seed, horizon) {
  const rnd = mulberry32(seed);
  const dir = new Director({ mode: "fair" });
  let board = boardAfterMove.slice();
  let score = 0;
  let plies = 0;

  const s0 = dir.chooseSpawn(board, rnd);
  if (s0) board[s0.cell] = s0.val;
  if (!anyMove(board)) return { V: V(board), score, plies, alive: false };

  while (plies < horizon) {
    const d = pickMove(board, EPSILON, rnd, 1);
    if (d < 0) break;
    const m = move(board, d);
    if (!m.moved) break;
    board = m.b;
    score += m.gained;
    plies++;
    const sp = dir.chooseSpawn(board, rnd);
    if (sp) board[sp.cell] = sp.val;
    if (!anyMove(board)) return { V: V(board), score, plies, alive: false };
  }
  return { V: V(board), score, plies, alive: true };
}

const records = []; // ロールアウト比較の記録
let totalMoves = 0;
let flaggedMoves = 0;
let flaggedButBotTop = 0; // 悪手判定されたがボット自身の評価では最善だった手
let flaggedEpsilon = 0; // 悪手判定かつボット評価でも2番手（＝εノイズ由来）
const bByBotRank = { 0: [], 1: [] };

for (let g = 0; g < GAMES; g++) {
  const gameSeed = SEED * 1000003 + g;
  const rnd = mulberry32(gameSeed);
  const dir = new Director({ mode: "fair" });
  let board = emptyBoard();
  for (let i = 0; i < 2; i++) {
    const s = dir.chooseSpawn(board, rnd);
    if (s) board[s.cell] = s.val;
  }

  const flaggedThisGame = [];
  let moves = 0;

  while (moves < 4000) {
    const d = pickMove(board, EPSILON, rnd, 1);
    if (d < 0) break;
    const pre = board;
    const judged = blunderOf(pre, d);
    const m = move(pre, d);
    if (!m.moved) break;

    if (judged) {
      totalMoves++;
      const ranking = botRanking(pre);
      const botRank = ranking.findIndex((c) => c.d === d);
      if (botRank === 0 || botRank === 1) bByBotRank[botRank].push(judged.b);

      if (judged.b > TAU) {
        flaggedMoves++;
        if (botRank === 0) flaggedButBotTop++;
        else if (botRank === 1) flaggedEpsilon++;
        // ロールアウト用に局面を保存（判定者の最善手が実際に別手のときのみ）
        if (judged.bestDir >= 0 && judged.bestDir !== d) {
          flaggedThisGame.push({
            pre: pre.slice(),
            chosenDir: d,
            judgeBestDir: judged.bestDir,
            b: judged.b,
            botRank,
            moveNo: moves,
          });
        }
      }
    }

    board = m.b;
    moves++;
    const s = dir.chooseSpawn(board, rnd);
    if (s) board[s.cell] = s.val;
    if (!anyMove(board)) break;
  }

  // この局からロールアウト対象を等間隔サンプリング
  const picks = [];
  if (flaggedThisGame.length) {
    const step = flaggedThisGame.length / Math.min(SAMPLE, flaggedThisGame.length);
    for (let k = 0; k < Math.min(SAMPLE, flaggedThisGame.length); k++) {
      picks.push(flaggedThisGame[Math.floor(k * step)]);
    }
  }

  for (const p of picks) {
    const rolloutSeed = (gameSeed ^ (p.moveNo * 2654435761)) >>> 0;
    const aBoard = move(p.pre, p.chosenDir).b; // 実際に指した手
    const bBoard = move(p.pre, p.judgeBestDir).b; // 判定者が最善とした手
    const ra = rollout(aBoard, rolloutSeed, HORIZON);
    const rb = rollout(bBoard, rolloutSeed, HORIZON);
    records.push({
      b: p.b,
      botRank: p.botRank,
      moveNo: p.moveNo,
      dV: ra.V - rb.V,
      dScore: ra.score - rb.score,
      aAlive: ra.alive,
      bAlive: rb.alive,
      aPlies: ra.plies,
      bPlies: rb.plies,
    });
  }

  process.stderr.write(`\r  対局 ${g + 1}/${GAMES}  ロールアウト計 ${records.length} 件`);
}
process.stderr.write("\n");

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const frac = (a, f) => (a.length ? a.filter(f).length / a.length : 0);
const sd = (a) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / (a.length - 1));
};

const byRank0 = records.filter((r) => r.botRank === 0);
const byRank1 = records.filter((r) => r.botRank === 1);
const dScores = records.map((r) => r.dScore);
const dVs = records.map((r) => r.dV);
const seOf = (a) => (a.length ? sd(a) / Math.sqrt(a.length) : 0);

const summary = {
  params: { GAMES, HORIZON, SAMPLE, TAU, EPSILON, SEED },
  moveCounts: {
    totalMoves,
    flaggedMoves,
    flaggedRate: flaggedMoves / totalMoves,
    flaggedButBotTop,
    flaggedButBotTopShare: flaggedMoves ? flaggedButBotTop / flaggedMoves : 0,
    flaggedEpsilon,
    flaggedEpsilonShare: flaggedMoves ? flaggedEpsilon / flaggedMoves : 0,
  },
  meanBByBotRank: {
    rank0_botsOwnBest: mean(bByBotRank[0]),
    rank1_epsilonSecond: mean(bByBotRank[1]),
    countRank0: bByBotRank[0].length,
    countRank1: bByBotRank[1].length,
  },
  // bの分布（0.25刻み、8以上は最終ビンにまとめる）。判定者の閾値tauとの
  // 重なり具合を見るため
  bHistogram: (() => {
    const edges = [];
    for (let x = 0; x <= 8; x += 0.25) edges.push(x);
    const binOf = (b) => Math.min(edges.length - 1, Math.floor(b / 0.25));
    const h0 = new Array(edges.length).fill(0);
    const h1 = new Array(edges.length).fill(0);
    for (const b of bByBotRank[0]) h0[binOf(b)]++;
    for (const b of bByBotRank[1]) h1[binOf(b)]++;
    return { edges, rank0_botsOwnBest: h0, rank1_epsilonSecond: h1 };
  })(),
  // ROC：εで強制された2番手を「真の悪手」とみなし、bで判別できるか
  roc: (() => {
    const edges = [];
    for (let x = 0; x <= 8; x += 0.25) edges.push(x);
    const n0 = bByBotRank[0].length, n1 = bByBotRank[1].length;
    const pts = edges.map((tau) => ({
      tau,
      fpr: n0 ? bByBotRank[0].filter((b) => b >= tau).length / n0 : 0,
      tpr: n1 ? bByBotRank[1].filter((b) => b >= tau).length / n1 : 0,
    }));
    const srt = pts.slice().concat([{ tau: Infinity, fpr: 0, tpr: 0 }]).sort((a, z) => a.fpr - z.fpr);
    let auc = 0;
    for (let i = 1; i < srt.length; i++) auc += (srt[i].fpr - srt[i - 1].fpr) * (srt[i].tpr + srt[i - 1].tpr) / 2;
    return { auc, points: pts };
  })(),
  rollouts: {
    n: records.length,
    meanDeltaV: mean(dVs),
    seDeltaV: seOf(dVs),
    meanDeltaScore: mean(dScores),
    seDeltaScore: seOf(dScores),
    tDeltaScore: seOf(dScores) ? mean(dScores) / seOf(dScores) : 0,
    tDeltaV: seOf(dVs) ? mean(dVs) / seOf(dVs) : 0,
    shareChosenAtLeastAsGood: frac(records, (r) => r.dV >= 0),
    shareChosenStrictlyBetter: frac(records, (r) => r.dV > 0),
    byBotRank0: {
      n: byRank0.length,
      meanDeltaV: mean(byRank0.map((r) => r.dV)),
      shareChosenAtLeastAsGood: frac(byRank0, (r) => r.dV >= 0),
    },
    byBotRank1: {
      n: byRank1.length,
      meanDeltaV: mean(byRank1.map((r) => r.dV)),
      shareChosenAtLeastAsGood: frac(byRank1, (r) => r.dV >= 0),
    },
  },
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ summary, records }, null, 2));

const pct = (x) => (x * 100).toFixed(1) + "%";
console.log("");
console.log(`=== 悪手判定の妥当性 (games=${GAMES}, horizon=${HORIZON}, tau=${TAU}) ===`);
console.log(`  総手数                    : ${totalMoves}`);
console.log(`  悪手と判定された手        : ${flaggedMoves} (${pct(flaggedMoves / totalMoves)})`);
console.log(`  うちボット自身の最善手    : ${flaggedButBotTop} (${pct(summary.moveCounts.flaggedButBotTopShare)})`);
console.log(`  うちεノイズ由来(2番手)    : ${flaggedEpsilon} (${pct(summary.moveCounts.flaggedEpsilonShare)})`);
console.log("");
console.log(`  平均b (ボット最善手)      : ${summary.meanBByBotRank.rank0_botsOwnBest.toFixed(4)}  n=${summary.meanBByBotRank.countRank0}`);
console.log(`  平均b (εノイズ2番手)      : ${summary.meanBByBotRank.rank1_epsilonSecond.toFixed(4)}  n=${summary.meanBByBotRank.countRank1}`);
console.log(`  bのROC AUC                : ${summary.roc.auc.toFixed(3)}`);
console.log("");
console.log(`=== 反実仮想ロールアウト (${records.length}件, 共通乱数) ===`);
console.log(`  平均ΔV (実指し - 判定者最善): ${summary.rollouts.meanDeltaV.toFixed(3)}  (t=${summary.rollouts.tDeltaV.toFixed(2)})`);
console.log(`  平均Δスコア                 : ${summary.rollouts.meanDeltaScore.toFixed(1)}  (se=${summary.rollouts.seDeltaScore.toFixed(2)}, t=${summary.rollouts.tDeltaScore.toFixed(2)})`);
console.log(`  実指しが同等以上だった割合  : ${pct(summary.rollouts.shareChosenAtLeastAsGood)}`);
console.log(`  保存: ${OUT}`);
