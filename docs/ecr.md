---
sources:
  - src/stacks/ecr-stack-base.ts
  - src/types/ecr-config.ts
  - src/constants/defaults.ts
sources_hash: bf3c25baae910dcfe774279faf9e1fbefd44202342d776db26554f9a8a348f79
---

# ECR リポジトリ

サービスの ECR リポジトリを作るスタックの基底 `EcrStackBase`。`cdk.Stack` を継承する。既定値は `src/constants/defaults.ts` の `DEFAULT_ECR_CONFIG` が持つ。

## props

| props | 内容 |
|---|---|
| `serviceName`、`environment` | 必須 |
| `ecrConfig` | `EcrConfig` (下の表) |

| `EcrConfig` の項目 | 内容 | 既定 |
|---|---|---|
| `repositoryName` | リポジトリ名 | `nagiyu-{サービス名}-ecr-{env}` ([命名](./naming.md)) |
| `logicalId` | リポジトリの論理 ID | `Repository` |
| `imageScanOnPush` | プッシュ時にスキャンする | `true` |
| `maxImageCount` | 残すイメージの数 | 10 |
| `imageTagMutability` | `MUTABLE` か `IMMUTABLE` | `MUTABLE` |
| `removalPolicy` | `RETAIN` か `DESTROY` | 環境による (下記) |

設定は `mergeConfig` で既定値に重ねる ([Lambda 関数の「設定のマージ」](./lambda-function.md#設定のマージ))。

## 作るもの

| 項目 | 内容 |
|---|---|
| ライフサイクルルール | 新しいものから `maxImageCount` 個を残す。説明は `Keep last {数} images` |
| タグ | `Application` が `nagiyu`、`Service` がサービス名、`Environment` が環境名 |
| 出力 (`CfnOutput`) | `RepositoryUri`、`RepositoryArn`、`RepositoryName` |

公開するプロパティは `repository`。

### スタックを消したとき

| 指定 | 動作 |
|---|---|
| `removalPolicy` が `RETAIN` | 残す |
| `removalPolicy` が `DESTROY` | 消す。イメージが残っていても、リポジトリごと消す (`emptyOnDelete`) |
| 指定なし | prod は残す (`RETAIN`)、dev は消す (`DESTROY`) |

## 理由

- `logicalId` を変えられる。既存のスタックと互換を保つため、リソースの論理 ID を呼び出し側が合わせる
- `removalPolicy` は、指定がなければ環境から決める。環境ごとの指定を、呼び出し側に書かせない
- `DESTROY` のときは `emptyOnDelete` を付ける。イメージが残ったリポジトリは CloudFormation が消せず、スタックの削除が止まる。`RETAIN` のときは付けない (prod のテンプレートを変えない)
