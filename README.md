# kuroko-loop

ブラウザ版（kuroko-2048.html）の演出家ロジックを、ヘッドレスで
何百戦も回せる純関数モジュールに切り出したもの。L1以降のパラメータ探索
ループはこの上で動かす。

## 構成

```
engine.js      盤面の純関数（move/emptyCells/anyMove）。乱数を持たない
heuristics.js  評価V・expectimax・危機度D。director/botが共有
rng.js         mulberry32（シード固定PRNG。全対局は再現可能）
director.js    Director クラス。パラメータ外部注入、状態はインスタンス毎
bot.js         代理プレイヤー（expectimax深さ1 + ε雑音）
evaluate.js    露見検定・満足度S・ハードゲート。【凍結対象】
sim.js         1局プレイ／Nバッチ実行
bench.js       fair/director/malice を各N戦で比較する表を出す
GOAL.md        L1ループへの指示書（目的・禁止事項・終了条件）
lessons.md     反復ログ。L0で見つけた3つのバグの記録から開始
```

## 実行

```bash
node bench.js 200 0.10   # games=200, epsilon=0.10
npm run bench             # 同上
```

出力は `/mnt/user-data/outputs/baseline_m0_m1.json` に保存される。

## 較正について

`bot.js` の `epsilon` は今は暫定値（0.10）。ベストスコア15万点・8192到達
という実力から見て、実戦ログ（手動プレイの悪手率分布）が取れ次第、
この値をログの分布に合わせて再校正すること。人間の対局ログは学習データ
ではなく、この epsilon と満足度Sの重み（`evaluate.js` の `S_WEIGHTS`）を
検証するための較正データとして使う。

## evaluate.js を凍結する理由

L1ループが自由に触れる範囲は director.js のパラメータだけで、
evaluate.js（物差し）には触れない。物差しを曲げて結果を良く見せる
ことは、このループが検出すべき指標ハックそのものだから。
