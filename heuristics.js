"use strict";
const { N, idx, emptyCells, anyMove, move } = require("./engine");

const L2 = (v) => (v ? Math.log2(v) : 0);

// 盤面評価：単調性・平滑性・空きマス・角固定の加重和
function V(b) {
  let mono = 0, smooth = 0, maxv = 0, maxi = 0;
  for (let i = 0; i < 16; i++) if (b[i] > maxv) { maxv = b[i]; maxi = i; }

  for (let r = 0; r < N; r++) {
    let up = 0, dn = 0;
    for (let c = 0; c < N - 1; c++) {
      const a = L2(b[idx(r, c)]), z = L2(b[idx(r, c + 1)]);
      if (a > z) dn += z - a; else up += a - z;
    }
    mono += Math.max(up, dn);
  }
  for (let c = 0; c < N; c++) {
    let up = 0, dn = 0;
    for (let r = 0; r < N - 1; r++) {
      const a = L2(b[idx(r, c)]), z = L2(b[idx(r + 1, c)]);
      if (a > z) dn += z - a; else up += a - z;
    }
    mono += Math.max(up, dn);
  }
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      if (!b[idx(r, c)]) continue;
      if (c + 1 < N && b[idx(r, c + 1)]) smooth -= Math.abs(L2(b[idx(r, c)]) - L2(b[idx(r, c + 1)]));
      if (r + 1 < N && b[idx(r + 1, c)]) smooth -= Math.abs(L2(b[idx(r, c)]) - L2(b[idx(r + 1, c)]));
    }
  const e = emptyCells(b).length;
  const corner = (maxi === 0 || maxi === 3 || maxi === 12 || maxi === 15) ? L2(maxv) : 0;
  return 4.0 * mono + 0.35 * smooth + 3.2 * Math.log(e + 1) + 1.6 * corner;
}

function playerBest(b, depth) {
  let best = -1e9, bd = -1;
  for (let d = 0; d < 4; d++) {
    const m = move(b, d);
    if (!m.moved) continue;
    const val = depth <= 0 ? V(m.b) : chanceAvg(m.b, depth - 1);
    if (val > best) { best = val; bd = d; }
  }
  if (bd < 0) return { value: -1e9, dir: -1 };
  return { value: best, dir: bd };
}

function chanceAvg(b, depth) {
  const es = emptyCells(b);
  if (!es.length) return anyMove(b) ? V(b) : -1e9;
  const K = Math.min(es.length, 4);
  const step = es.length / K;
  let sum = 0;
  for (let k = 0; k < K; k++) {
    const cell = es[Math.floor(k * step)];
    let s = 0;
    for (const [val, p] of [[2, 0.9], [4, 0.1]]) {
      const nb = b.slice();
      nb[cell] = val;
      s += p * (depth <= 0 ? V(nb) : playerBest(nb, depth - 1).value);
    }
    sum += s;
  }
  return sum / K;
}

// Q(s)：この湧きを食らってもプレイヤーが到達できる最善局面価値
function Qspawn(b, cell, val, depth) {
  const nb = b.slice();
  nb[cell] = val;
  if (!anyMove(nb)) return -1e6;
  return playerBest(nb, depth).value;
}

// 危機度 D ∈ [0,1]
function danger(b) {
  const e = emptyCells(b).length;
  const scarce = 1 - Math.min(e, 8) / 8;
  let maxv = 0, maxi = 0;
  for (let i = 0; i < 16; i++) if (b[i] > maxv) { maxv = b[i]; maxi = i; }
  const cornerLoss = (maxi === 0 || maxi === 3 || maxi === 12 || maxi === 15) ? 0 : 1;
  const ideal = (4 * 3 * L2(maxv || 2)) / 2;
  const monoPart = V(b) - (0.35 * 0 + 3.2 * Math.log(e + 1) + 1.6 * (cornerLoss ? 0 : L2(maxv)));
  const broke = Math.max(0, Math.min(1, 1 - (monoPart / 4.0 + ideal) / (ideal || 1)));
  return Math.max(0, Math.min(1, 0.45 * scarce + 0.35 * broke + 0.2 * cornerLoss));
}

module.exports = { V, playerBest, chanceAvg, Qspawn, danger, L2 };
