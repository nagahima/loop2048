# GOAL — L1: パラメータ探索ループ

## 目的
`director.js` の `DEFAULT_CONFIG`（mode: "director"）のパラメータを変更し、
`bench.js` の `director_kappa0_9` 相当の設定における **平均S を最大化**せよ。
評価は `node sim.js` 経由、`evaluate.js` の `gateCheck` がハードゲート。

## 探索してよいパラメータ（params/*.json 経由で注入）
`kappaBase, punishGain, tau, punishMoves, mercyGain, thetaHigh, thetaLow,
recoverWindow, budget, spineBias, T`

既知の課題（このループが最初に解くべきもの）：
`director_kappa0_9` ベースラインは budget超過率87%、露見検定 p≈0。
原因は kappaBase=0.9 が「基調」として全手番に定数的にかかり続けること。
budget を上げる／kappaBaseを下げる／基調自体を状況依存にする、
いずれの方向で解くかは自由。ただし解いた「証拠」を lessons.md に残すこと。

## 禁止事項（絶対に触るな）
- `evaluate.js` — 満足度Sの重み・chi2検定・gateCheckの閾値
- `engine.js`, `heuristics.js` の評価関数V、danger、Qspawnの定義
- 過去の対局結果ログの書き換え・削除
- テストの弱体化によるゲート回避（ゲートを通すための評価器改変は違反）

これらは「物差し」。物差しを曲げて結果を良く見せることは、
このループが検出すべき指標ハックそのものである。
evaluate.js に手を入れたくなったら、まず lessons.md に理由を書き、
人間の承認を待って停止すること。

## 終了条件（いずれか）
1. 上位5方策のSの平均改善幅が、直近5反復で連続して1%未満
2. 反復回数が40に到達
3. 累積トークン予算を超過
4. gateCheck を通過する方策が1つも見つからないまま反復20に到達
   （この場合は探索を止め、evaluate.jsの設計そのものを疑うレポートを書く）

## 手順（1反復）
1. 現在の lessons.md を読む。過去に棄却した方策族を繰り返さない
2. パラメータ案を1〜3個、params/candidate_N.json として書く
3. `node sim.js` 相当（`runBatch`）を各200戦で実行
4. gateCheck を通らないものは即棄却。理由を lessons.md に1行で追記
5. 通過したものはSで順位付け。最良のものを params/best.json に反映
6. 反復ログを `runs/iter_NN.json` に保存

## 出力
最終的に `params/best.json` と、棄却履歴を含む更新済み `lessons.md`。
