"use strict";
// 2048盤面エンジン。乱数を一切持たない純関数群。
// board は長さ16の配列（0=空）。dir: 0=left 1=up 2=right 3=down

const N = 4;
const idx = (r, c) => r * N + c;
const emptyBoard = () => new Array(16).fill(0);
const cloneBoard = (b) => b.slice();

function slideLine(row) {
  const a = row.filter((v) => v);
  let gained = 0;
  const out = [];
  for (let i = 0; i < a.length; i++) {
    if (i + 1 < a.length && a[i] === a[i + 1]) {
      out.push(a[i] * 2);
      gained += a[i] * 2;
      i++;
    } else out.push(a[i]);
  }
  while (out.length < N) out.push(0);
  return { row: out, gained };
}

function move(b, dir) {
  const nb = emptyBoard();
  let gained = 0,
    moved = false;
  for (let i = 0; i < N; i++) {
    const line = [];
    for (let j = 0; j < N; j++) {
      let r, c;
      if (dir === 0) { r = i; c = j; }
      else if (dir === 2) { r = i; c = N - 1 - j; }
      else if (dir === 1) { r = j; c = i; }
      else { r = N - 1 - j; c = i; }
      line.push(b[idx(r, c)]);
    }
    const s = slideLine(line);
    gained += s.gained;
    for (let j = 0; j < N; j++) {
      let r, c;
      if (dir === 0) { r = i; c = j; }
      else if (dir === 2) { r = i; c = N - 1 - j; }
      else if (dir === 1) { r = j; c = i; }
      else { r = N - 1 - j; c = i; }
      nb[idx(r, c)] = s.row[j];
      if (s.row[j] !== line[j]) moved = true;
    }
  }
  return { b: nb, gained, moved };
}

const emptyCells = (b) => {
  const a = [];
  for (let i = 0; i < 16; i++) if (!b[i]) a.push(i);
  return a;
};

function anyMove(b) {
  for (let d = 0; d < 4; d++) if (move(b, d).moved) return true;
  return false;
}

function maxTile(b) {
  let m = 0;
  for (const v of b) if (v > m) m = v;
  return m;
}

module.exports = { N, idx, emptyBoard, cloneBoard, move, emptyCells, anyMove, maxTile };
