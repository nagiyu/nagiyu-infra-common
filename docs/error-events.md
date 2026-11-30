---
sources:
  - src/grants/error-events-writer.ts
sources_hash: 1398957ff819cff5ca6212769c27b00e60437e5568efb857dc46ad2078e96be6
---

# エラー履歴の書き込み権限

エラー履歴 (error-events) のテーブルへ書き込む権限を、IAM のロールに足す `grantErrorEventsWrite(scope, grantee, environment)`。テーブルは別のスタックが作る。この部品は権限だけを足し、テーブルは作らない。

## 振る舞い

| 項目 | 内容 |
|---|---|
| 取得するもの | CloudFormation の Export `nagiyu-error-events-table-arn-{environment}` (テーブルの ARN) |
| 許可する操作 | `dynamodb:PutItem` だけ |
| 対象のリソース | その ARN のテーブル。インデックスは含まない |
| 足す先 | `grantee.grantPrincipal` のポリシー (`addToPrincipalPolicy`) |

- `environment` は `'dev'` か `'prod'`
- `grantee` は `iam.IGrantable` (関数や、ロール)
- `scope` は使わない
- Export を `Fn.importValue` で読むので、テーブルのスタックが先にデプロイされている必要がある

## 環境変数とのつながり

`createEcrImageFunction` は、`enableErrorEvents` が有効なとき、この関数を呼び、環境変数 `ERROR_EVENTS_TABLE_NAME` (`nagiyu-error-events-{環境}`) も設定する。詳しくは [Lambda 関数の「エラー履歴」](./lambda-function.md#エラー履歴)にある。`LambdaStackBase` は呼ばない。

## 理由

- 書き込みの権限を、そのテーブルへの `PutItem` だけに絞る。各サービスのロールに足す権限を最小にするため
- テーブルは別のスタックにあるので、ARN は Export から取る
