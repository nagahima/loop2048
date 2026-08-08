"use strict";
const { emptyCells, anyMove } = require("./engine");
const { Qspawn, playerBest, danger } = require("./heuristics");

const DEFAULT_CONFIG = Object.freeze({
  mode: "director",       // 'fair' | 'director' | 'malice'
  kappaBase: 0.9,
  punishGain: 1.5,
  tau: 0.55,
  punishMoves: 3,
  mercyGain: 1.1,
  thetaHigh: 0.62,
  thetaLow: 0.38,
  recoverWindow: 12,
  budget: 8.0,
  spineBias: 0.7,
  T: 1.0,
});

function softmaxPick(cands, kappa, T, bias, rnd) {
  const w = cands.map((c, i) => Math.exp((-kappa * c.q) / T + (bias ? bias[i] : 0)));
  const Z = w.reduce((a, x) => a + x, 0);
  const p = w.map((x) => x / Z);
  let r = rnd(), acc = 0, k = p.length - 1;
  for (let i = 0; i < p.length; i++) { acc += p[i]; if (r <= acc) { k = i; break; } }
  const n = p.length;
  let kl = 0;
  for (const x of p) if (x > 1e-12) kl += x * Math.log(x * n);
  return { k, kl };
}

class Director {
  constructor(config = {}) {
    this.cfg = { ...DEFAULT_CONFIG, ...config };
    this.reset();
  }

  reset() {
    this.kappa = 0;
    this.punishTimer = 0;
    this.spent = 0;
    this.lastB = null;
    this.recoveries = 0;
    this.peakArmed = false;
    this.peakAt = -1;
    this.unfairDeath = false;
    this.ranks = [];
    this.kstateHistory = [];
  }

  // 直前の一手の悪手量 b を報告し、懲罰タイマーを更新する
  reportBlunder(b) {
    this.lastB = b;
    if (this.cfg.mode === "director" && b > this.cfg.tau) this.punishTimer = this.cfg.punishMoves;
    else if (this.punishTimer > 0) this.punishTimer--;
  }

  // 回復イベント検出（危機度Dの推移を見る）
  observeDanger(board, moveNo) {
    const D = danger(board);
    if (D > this.cfg.thetaHigh && !this.peakArmed) {
      this.peakArmed = true;
      this.peakAt = moveNo;
    } else if (this.peakArmed && D < this.cfg.thetaLow) {
      if (moveNo - this.peakAt <= this.cfg.recoverWindow) this.recoveries++;
      this.peakArmed = false;
    }
    return D;
  }

  chooseSpawn(board, rnd) {
    const es = emptyCells(board);
    if (!es.length) return null;
    const val = rnd() < 0.1 ? 4 : 2;
    if (es.length < 2) return { cell: es[0], val, kl: 0, rank: null, manip: false };

    const depth = es.length > 7 ? 0 : 1;
    const cands = es.map((c) => ({ cell: c, q: Qspawn(board, c, val, depth) }));
    const qs = cands.map((c) => c.q);
    const mean = qs.reduce((a, x) => a + x, 0) / qs.length;
    const sd = Math.sqrt(qs.reduce((a, x) => a + (x - mean) * (x - mean), 0) / qs.length) || 1;
    const norm = cands.map((c) => ({ ...c, q: (c.q - mean) / sd }));

    let k = 0, state = "一様";
    if (this.cfg.mode === "fair") { k = 0; state = "公正"; }
    else if (this.cfg.mode === "malice") { k = 2.5; state = "純悪意"; }
    else {
      k = this.cfg.kappaBase; state = "基調";
      const D = danger(board);
      if (this.punishTimer > 0) { k += this.cfg.punishGain; state = "懲罰"; }
      if (D > this.cfg.thetaHigh) { k = -this.cfg.mercyGain; state = "救済"; }
      if (this.spent >= this.cfg.budget) { k = 0; state = "予算切れ"; }
    }
    this.kappa = k;
    this.kstateHistory.push(state);

    // 予算切れ：ソフトマックス機構自体を経由させない。
    // でないと「弱いバイアス」の残差が数百手かけて予算を静かに再度食い潰す。
    if (state === "予算切れ") {
      const choice = norm[Math.floor(rnd() * norm.length)];
      const sorted = [...norm].sort((a, z) => a.q - z.q);
      const foundIdx = sorted.findIndex((c) => c.cell === choice.cell);
      const rank = (foundIdx + rnd()) / norm.length; // 連続一様化（下記コメント参照）
      this.ranks.push(rank);
      return { cell: choice.cell, val, kl: 0, rank, manip: false };
    }

    let bias = null;
    if (this.cfg.mode === "director" && this.punishTimer > 0) {
      let maxv = 0, maxi = 0;
      for (let i = 0; i < 16; i++) if (board[i] > maxv) { maxv = board[i]; maxi = i; }
      const mr = Math.floor(maxi / 4), mc = maxi % 4;
      bias = norm.map((c) => {
        const r = Math.floor(c.cell / 4), cc = c.cell % 4;
        return r === mr || cc === mc ? this.cfg.spineBias : 0;
      });
    }

    // 詰み禁止：director モード限定のガード。fair は真の一様基準として汚してはならない。
    // malice はそもそも対照群として制約なし。
    let pool = norm, poolBias = bias;
    if (this.cfg.mode === "director" && (this.lastB === null || this.lastB <= this.cfg.tau)) {
      const safeIdx = [];
      const safe = norm.filter((c, i) => {
        const nb = board.slice();
        nb[c.cell] = val;
        const ok = anyMove(nb) && playerBest(nb, 0).value > -1e5;
        if (ok) safeIdx.push(i);
        return ok;
      });
      if (safe.length) {
        pool = safe;
        poolBias = bias ? safeIdx.map((i) => bias[i]) : null;
      }
    }

    const pick = softmaxPick(pool, k, this.cfg.T, poolBias, rnd);
    const chosen = pool[pick.k];

    // 順位を連続一様化する：離散順位のまま5ビンに詰めると、終盤の候補数が
    // 2〜3個しかない局面で「一様抽選でも端のビンに偏る」離散化アーチファクトが出る
    // （候補2個なら順位は{0,1}しか取らず、中間ビンに絶対入らない）。
    // index + U(0,1) を候補数で割ることで、真に一様な抽選ならこの統計量は
    // プールサイズによらず厳密に Uniform(0,1) になる。
    const sorted = [...norm].sort((a, z) => a.q - z.q);
    const foundIdx = sorted.findIndex((c) => c.cell === chosen.cell);
    const rank = (foundIdx + rnd()) / norm.length;

    if (this.cfg.mode !== "malice") this.spent += pick.kl;
    this.ranks.push(rank);
    return { cell: chosen.cell, val, kl: pick.kl, rank, manip: pick.kl > 0.12 };
  }
}

module.exports = { Director, DEFAULT_CONFIG, softmaxPick };
