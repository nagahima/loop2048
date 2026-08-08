"use strict";
const { move } = require("./engine");
const { chanceAvg } = require("./heuristics");

// epsilon: 確率epsilonで2番目に良い手を選ぶ（悪手率の較正ノブ）
function pickMove(board, epsilon, rnd, depth = 1) {
  const cands = [];
  for (let d = 0; d < 4; d++) {
    const m = move(board, d);
    if (m.moved) cands.push({ d, v: chanceAvg(m.b, depth) });
  }
  if (!cands.length) return -1;
  cands.sort((a, z) => z.v - a.v);
  const pick = rnd() < epsilon && cands.length > 1 ? cands[1] : cands[0];
  return pick.d;
}

module.exports = { pickMove };
