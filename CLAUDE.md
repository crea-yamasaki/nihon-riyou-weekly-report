# 作業ルール

このリポジトリ（日本理容の週報ページ）で作業するときは、次の手順を必ず守ってください。

## 編集を始める前
1. `git fetch origin` で最新を取得する
2. 作業ブランチ `claude/zealous-johnson-95gg1u` を `origin/main` に揃える（未合流の作業がないことを確認してから）
3. 取り込めなかった場合（競合や差分があるなど）は、編集せずに状況をユーザーに報告する

## 編集が終わったら
1. 変更内容をユーザーに見せる
2. `git add` → `git commit` → `git push -u origin claude/zealous-johnson-95gg1u` で作業ブランチに反映する
3. プルリクエストを作成し、そのまま `main` に合流する（公開URLは `main` から更新される）
4. コミットメッセージの末尾に次の行を入れる

   Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>

## 別のパソコンで作業する場合
- 開く前に `git pull` を実行して最新の `main` を取り込む

## 注意
- 作業前に最新を取り込まずに `index.html` を編集しないこと（古い版への上書きを防ぐため）
- 変更は依頼された箇所だけにとどめ、ほかの文言や構成は勝手に変えないこと
