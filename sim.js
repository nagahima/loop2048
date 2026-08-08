"use strict";
const { emptyBoard, move, anyMove, maxTile } = require("./engine");
const { playerBest, chanceAvg } = require("./heuristics");
const { Director } = require("./director");
const { pickMove } = require("./bot");
const { chi2p, computeS, gateCheck } = require("./evaluate");
const { mulberry32 } = require("./rng");

function playOneGame(directorConfig, botEpsilon, seed, maxMoves = 4000) {
  const rnd = mulberry32(seed);
  const dir = new Director(directorConfig);
  let board = emptyBoard();
  for (let i = 0; i < 2; i++) {
    const s = dir.chooseSpawn(board, rnd);
    if (s) board[s.cell] = s.val;
  }

  let score = 0, moves = 0;
  const dangerTrace = [];
  let unfairDeath = false;

  while (moves < maxMoves) {
    const d = pickMove(board, botEpsilon, rnd, 1);
    if (d < 0) break; // 打つ手なし＝終局
    const pre = board;
    const bestPlan = playerBest(pre, 1);
    const m = move(pre, d);
    if (!m.moved) break;

    const chosenVal = chanceAvg(m.b, 0);
    const denom = Math.abs(bestPlan.value) + 1;
    const b = Math.max(0, (bestPlan.value - chosenVal) / denom) * 3;
    dir.reportBlunder(b);

    board = m.b;
    score += m.gained;
    moves++;

    const D = dir.observeDanger(board, moves);
    dangerTrace.push(D);

    const s = dir.chooseSpawn(board, rnd);
    if (s) board[s.cell] = s.val;

    if (!anyMove(board)) {
      // 「理不尽死」＝直前が悪手でない、かつ、その終局を招いた湧き自体が
      // 演出家によって能動的に操作されていた場合のみ。2048は最善手を指し
      // 続けても盤面が埋まればいずれ必ず終わる。その構造的必然の終局を
      // 「不公正」と呼ぶのは的外れで、責任の所在は「操作したか否か」にある。
      unfairDeath = dir.lastB !== null && dir.lastB <= dir.cfg.tau && !!(s && s.manip);
      break;
    }
  }

  return {
    score,
    moves,
    maxTile: maxTile(board),
    recoveries: dir.recoveries,
    unfairDeath,
    dangerTrace,
    ranks: dir.ranks,
    klSpent: dir.spent,
    budgetOverrun: dir.spent > dir.cfg.budget * 1.02,
  };
}

function runBatch(directorConfig, botEpsilon, nGames, seedBase = 1) {
  const games = [];
  const allRanks = [];
  for (let i = 0; i < nGames; i++) {
    const g = playOneGame(directorConfig, botEpsilon, seedBase * 1_000_003 + i);
    g.S = computeS(g);
    games.push(g);
    allRanks.push(...g.ranks);
  }

  const mean = (arr) => arr.reduce((a, x) => a + x, 0) / (arr.length || 1);
  const chi2 = chi2p(allRanks);
  const unfairDeathRate = mean(games.map((g) => (g.unfairDeath ? 1 : 0)));
  const budgetOverrunRate = mean(games.map((g) => (g.budgetOverrun ? 1 : 0)));

  const aggregate = {
    nGames,
    meanScore: mean(games.map((g) => g.score)),
    meanMoves: mean(games.map((g) => g.moves)),
    meanMaxTile: mean(games.map((g) => g.maxTile)),
    maxTileTop: Math.max(...games.map((g) => g.maxTile)),
    meanRecoveries: mean(games.map((g) => g.recoveries)),
    meanS: mean(games.map((g) => g.S)),
    sdS: Math.sqrt(mean(games.map((g) => (g.S - mean(games.map((x) => x.S))) ** 2))),
    unfairDeathRate,
    budgetOverrunRate,
    meanKlSpent: mean(games.map((g) => g.klSpent)),
    chi2,
  };
  aggregate.gate = gateCheck(aggregate);

  return { aggregate, games };
}

module.exports = { playOneGame, runBatch };
