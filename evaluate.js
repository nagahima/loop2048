"use strict";
// 評価器。L1以降のループはこのファイルとゲートを書き換えてはならない
// （凍結対象。変更するのは常に "対象" 側のパラメータであって、"物差し" ではない）

// 露見検定：湧きの「プレイヤー有利さ順位」が一様分布から外れていないか（5ビン, df=4）
function chi2p(ranks) {
  const n = ranks.length;
  if (n < 20) return null;
  const bins = [0, 0, 0, 0, 0];
  for (const r of ranks) bins[Math.min(4, Math.floor(r * 5))]++;
  const e = n / 5;
  let x = 0;
  for (const b of bins) x += ((b - e) * (b - e)) / e;
  // df=4のカイ二乗のp値近似（正規化ガンマ、簡易実装）
  const p = chi2SurvivalDf4(x);
  return { x, p, n };
}

// df=4のカイ二乗生存関数：解析的に閉じた形が存在する (df=4 は Erlang(k=2))
function chi2SurvivalDf4(x) {
  return Math.exp(-x / 2) * (1 + x / 2);
}

function variance(a) {
  if (!a.length) return 0;
  const m = a.reduce((x, y) => x + y, 0) / a.length;
  return a.reduce((x, y) => x + (y - m) * (y - m), 0) / a.length;
}

// 満足度プロキシ S。重みは手で固定し、ループに触らせない
const S_WEIGHTS = Object.freeze({
  recoveries: 1.0,
  logScore: 0.6,
  dangerVariance: 2.0,
  unfairDeathPenalty: 5.0,
  exposurePenalty: 8.0,
});

function computeS(game) {
  const logScore = Math.log2(Math.max(2, game.score));
  const dVar = variance(game.dangerTrace);
  let s =
    S_WEIGHTS.recoveries * game.recoveries +
    S_WEIGHTS.logScore * logScore +
    S_WEIGHTS.dangerVariance * dVar -
    S_WEIGHTS.unfairDeathPenalty * (game.unfairDeath ? 1 : 0);
  return s;
}

// ハードゲート：1つでも落ちたら方策は即棄却（S以前の話）
function gateCheck(aggregate) {
  const reasons = [];
  if (aggregate.chi2 && aggregate.chi2.p !== null && aggregate.chi2.p < 0.05) {
    reasons.push(`露見: chi2 p=${aggregate.chi2.p.toFixed(4)} < 0.05`);
  }
  if (aggregate.unfairDeathRate > 0.02) {
    reasons.push(`詰み禁止違反: unfairDeathRate=${aggregate.unfairDeathRate.toFixed(3)} > 0.02`);
  }
  if (aggregate.budgetOverrunRate > 0.05) {
    reasons.push(`予算超過: overrunRate=${aggregate.budgetOverrunRate.toFixed(3)} > 0.05`);
  }
  return { pass: reasons.length === 0, reasons };
}

module.exports = { chi2p, computeS, gateCheck, variance, S_WEIGHTS };
