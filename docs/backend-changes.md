# バックエンド（Apps Script）に必要な変更

フロントエンド（`index.html`）は、以下の項目とアクションを前提に動作します。Apps Script 側に反映するまで、次の機能は保存・表示されません。

## 1. 週報（saveMyReport / getMyReport / listWeeklyReports）

週報に次の文字列項目を追加し、保存・返却してください。

| 項目 | 内容 |
| --- | --- |
| `next_goal` | 翌週の目標 |
| `decision_needed` | 要判断事項（管理者に決めてほしいこと） |
| `review_result` | 前週の目標の結果 |
| `review_reason` | 未達の理由（未達の場合） |
| `review_improvement` | 改善策 |
| `review_learning` | 学び |

- `saveMyReport` は上の項目を受け取り、保存してください。
- `getMyReport` は `{ report: {...} }` の形で、上の項目を含めて返してください。週報がない場合は `report: null` を返してください。
- `listWeeklyReports` の各行の `report` にも上の項目を含めてください。

## 2. 管理者の回答（新規: saveAdminReply）

N1だけが呼べるアクションです。

リクエスト（`payload`）:

```json
{
  "action": "saveAdminReply",
  "token": "...",
  "user_id": "inoue",
  "week_start": "2026-12-14",
  "reply": "回答本文",
  "promise": "次回までの約束"
}
```

- 権限がN1でない場合は `forbidden` を返してください。
- 同じ `user_id` と `week_start` の回答は上書きしてください。
- 成功時は `{ ok: true, data: { user_id, week_start, reply, promise } }` を返してください。

## 3. listWeeklyReports の追加項目

各行に次の2つを追加してください。

| 項目 | 内容 |
| --- | --- |
| `reply` | その週の回答。`{ text, promise }`。回答がなければ `null` |
| `last_promise` | 対象週より前で、最も新しい回答の `promise`。なければ `null` |

`last_promise` は、同じ `user_id` の過去の回答から、`week_start` が対象週より前で最新のものを使ってください。

## 4. パスワードの最小文字数（4文字に変更）

`login` 系・`createUser`・`resetPassword` などでパスワードを検証している箇所の最小長を **8文字 → 4文字** に変更してください。

- 不足時のエラーコード `password_too_short` は変更なし（フロントの表示は「4文字以上」に更新済み）。
- 既存アカウントのパスワードは変更されません。

## 5. 職種（アカウントの job_types）

アカウントに職種（複数選択）を保存してください。選択肢は次の8つです。

広報 / 人事 / シフト / 店舗運営設計 / 店舗運営管理 / 技術管理 / 社内活動 / 総務・経理

- `createUser` と `updateUser` は `job_types`（文字列の配列、例: `["広報","人事"]`）を受け取り、保存してください。未指定・空配列は「職種なし」として扱ってください。
- `listUsers` の各行に `job_types`（配列）を含めてください。職種が未設定の既存アカウントは `[]` を返してください。
- 権限の判定には使いません（表示・記録用）。

## 6. アカウント削除（deleteUser：未実装）

アカウント管理の「削除」ボタンは `deleteUser` を呼びますが、現在の Apps Script には処理がなく、`unknown_action` エラーになります。`deleteUser` を追加してください。

リクエスト（`payload`）:

```json
{
  "action": "deleteUser",
  "token": "...",
  "user_id": "test"
}
```

- 権限がN1でない場合は `forbidden` を返してください。
- 自分自身（ログイン中のユーザー）は削除できないようにし、`cannot_delete_self` を返してください。
- 成功時は `{ ok: true, data: { user_id } }` を返してください。
- 削除方法は「行を消す」か「`is_active` を false にして無効化する」のどちらかです。過去の週報・回答を残すため、無効化を推奨します。

## 7. 既存の項目

`plan` には、来週7日分の予定を JSON 配列（月〜日、7要素）の文字列として保存しています。この形式は変わりません。

## 8. 店舗登録（listStores / saveStores：新規）

**対応状況**：`gas/コード.js` に実装済みです。反映するには、次の2つを行ってください。
1. Apps Script で「デプロイ → デプロイを管理 → 新バージョン」を作成して公開する（これで `deleteUser` の `unknown_action` も解消します）。
2. Apps Script エディタで `setup` 関数を一度実行する（`stores` シートが作られます）。

各店舗の店長名・管理者名を保存します。店舗名称は画面側で固定です（18店舗）。

- `listStores`：全店舗の `{ store_name, manager_name, admin_name }` の配列を返してください（未登録の店舗は空文字）。
- `manager_name`（店長名）と `admin_name`（店舗管理者）には、アカウントの `user_id` を保存します（画面はアカウントからのプルダウンで選択します）。
- `saveStores`：リクエストは `{ stores: [ { store_name, manager_name, admin_name }, ... ] }`。N1 以外は `forbidden` を返してください。受け取った内容で上書き保存してください。
- 成功時は `{ ok: true, data: { saved: 件数 } }` を返してください。

店舗名称（18店舗）：GRAN甲子園店、GRAN廣田店、GRAN六甲店、日本理容 三宮店、日本理容 御影店、日本理容 兵庫店、日本理容 柳原店、日本理容 武庫川店、日本理容 甲南店、日本理容 王子公園店、日本理容 玉出本店、日本理容 加賀屋店、日本理容 蒲生店、日本理容 十三本町店、琉球理容 那覇本店、琉球理容 那覇古島店、琉球理容 那覇開南店、琉球理容 宜野湾店

## 9. アカウントごとの表示メニュー（menus）

アカウント管理の一覧でチェックしたメニューだけを、ログイン直後に表示します。

- `users` シートの末尾に `menus` 列を追加します（`setup` を再実行すると列が作られます）。
- `createUser` と `updateUser` は `menus`（配列）を受け取り、保存してください。値は `weekly,weekly_input,eval,accounts,items,stores` のうち（`weekly`＝週報の確認、`weekly_input`＝週報の記入）選ばれたものを `,` で区切って保存します。全部外された場合は `none` を保存してください。
- `listUsers` と `me` の結果には `menus`（配列）を含めてください。`menus` が空の既存アカウントは、権限ごとの初期値（管理者は全部、それ以外は `weekly_input`）を返します。
- 注意：現在の仕組みは「画面に表示するかどうか」だけです。メニューを外したアカウントが直接 API を呼ぶことを防ぐ制限は、まだ入っていません。

## 10. 店長の担当店舗（store_name）

- `users` シートの末尾に `store_name` 列を追加します（見出しは自動で作成されます）。
- `createUser` と `updateUser` は `store_name`（店舗名称の文字列）を受け取り、保存してください。
- `listUsers` と `me` の結果には `store_name` を含めてください（未設定は空文字）。
- 店舗登録の「店長名」は、店長（N3）のアカウントのうち担当店舗がその店舗のものを自動で表示します。保存は不要です。

## 11. 評価を記入（N1がN2の従業員を評価）

- メニューに `eval_input`（評価を記入）を追加しました。アカウント管理のメニューチェックで表示を切り替えます。
- 新しい操作（N1だけが呼べます）
  - `getStaffEval`：`target_user_id`（N2の従業員）の評価を返します。`scores`（項目ID→1〜4）、`crit_selected`（表示する定量項目のID）、`total`、`updated_at` を含みます。
  - `saveStaffEval`：`target_user_id`、`scores`、`crit_selected` を受け取り、評価者（ログイン中の管理者）ごとに保存します。値は1〜4の整数のみ、空は未選択として扱います。合計 `total` はサーバー側で計算します。
- 評価対象者の範囲：N1は有効なN2全員、N3（店長）は自分の担当店舗（`store_name`）の店舗管理者（`stores` の `admin_name`）だけです。
- 新しい操作 `listEvalTargets` を追加しました（N1・N3が呼べます）。`getStaffEval` と `saveStaffEval` も N3 が対象者の範囲内で使えます。
- 画面では、定量評価は対象者の職種（`job_types`）に対応する部門の項目だけを表示します（広報→広報・求人、社内活動→社内活動・イベント・サークル、総務→総務・経理）。
- 保存先は `staff_evals` シートです（`target_user_id`, `evaluator_id`, `scores`, `total`, `updated_at`）。シートが無ければ自動で作成されるため、`setup` の再実行は不要です。
- 合計点は現時点では単純合計です（定性・定量の全項目を加算、満点は項目数×4）。配点の重みや「試行中は合計に含めない項目」の扱いは未実装です。

## 12. 評価の確認（N1）

- 新しい操作 `listEvalResults`（N1だけが呼べます）：有効なN2ごとに、評価者の区分の平均と総合点を返します。
  - 評価者の区分：代表＝N1（40％）、他の幹部＝他のN2（20％）、店長・現場＝そのN2が管理する店舗の店長N3（40％）。
  - 各評価者の点は、その人が付けた項目の平均（1〜4）。区分ごとにその平均を取り、重みで合算します。
  - 区分に評価者がいない場合は、その区分を外して残りの重みで計算します（「未評価の区分を除いて計算」と表示）。
  - 100点換算は総合点÷4×100です。
  - 計算の根拠として、評価者ごとの区分・評価項目数・平均点（`details`）を返します。

## 13. 評価期間（半期）

- 評価は「2026下期」「2027上期」のように半期ごとに行います。期間は `eval_periods` シートで管理します（`period`, `status`（進行中／終了）, `started_at`, `ended_at`）。
- 進行中の期間は1つだけです。「次の評価期間を開始」で、直前の期間の次の半期が作られます（最初は今日の日付で、7月以降は下期）。
- `staff_evals` に `period` 列を追加しました。保存・読込・集計は進行中（または指定した）期間で行います。期間の無い旧データは対象外です。
- 「評価期間の終了」は、全員の評価（代表・他のN2・店長）がそろった場合だけ行えます。終了すると、評価の確認の「過去の評価を確認」で見られます。
- 新しい操作（N1だけ）：`getEvalOverview`（期間の状態・進捗・終了した期間一覧）、`startEvalPeriod`、`endEvalPeriod`、`seedRandomEvals`（テスト用：現在の期間の全員分をランダムな点数で入れる）。
- 全員（N1・N3）：`getEvalPeriod`（進行中の期間名）。
