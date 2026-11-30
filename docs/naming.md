---
sources:
  - src/utils/naming.ts
  - src/utils/arn.ts
  - src/types/environment.ts
  - src/types/service-config.ts
  - src/types/index.ts
  - src/index.ts
sources_hash: 4616194ab4b60e734a1c248ef0982479292c86fef0d8ef819aa414a3a3bdc99f
---

# 命名・ドメイン・URL・ARN

リソース名・ドメイン名・URL・ARN を組み立てる関数。文字列の組み立てだけを行い、AWS のリソースは作らない。メインの `@nagiyu/infra-common` から import する。

## 環境

`Environment` は `'dev'` か `'prod'` の文字列。ほかの値は型エラーになる。

## リソース名

形は `nagiyu-{サービス名}-{種別}-{環境}`。`getResourceName(サービス名, 種別, 環境)` が組み立てる。

| 種別 (`ResourceType`) | 専用の関数 | 例 (`tools`、`dev`) |
|---|---|---|
| `ecr` | `getEcrRepositoryName` | `nagiyu-tools-ecr-dev` |
| `lambda` | `getLambdaFunctionName` | `nagiyu-tools-lambda-dev` |
| `s3` | `getS3BucketName` | `nagiyu-tools-s3-dev` |
| `dynamodb` | `getDynamoDBTableName` | `nagiyu-tools-dynamodb-dev` |
| `iam-role` | `getIamRoleName` | `nagiyu-tools-iam-role-dev` |
| `cloudfront` | なし | `nagiyu-tools-cloudfront-dev` |
| `iam-policy` | なし | `nagiyu-tools-iam-policy-dev` |
| `security-group` | なし | `nagiyu-tools-security-group-dev` |
| `log-group` | なし | `nagiyu-tools-log-group-dev` |

専用の関数がない種別は `getResourceName` を使う。

### ロググループ名

`getLogGroupName(サービス名, 環境)` は `/aws/lambda/{Lambda 関数名}` を返す。関数名は `getLambdaFunctionName` で決まる。`log-group` の種別とは関係なく、`nagiyu-{サービス名}-log-group-{環境}` の形にはならない。

## ドメインと URL

| 関数 | 環境 | 結果 |
|---|---|---|
| `getRootDomainName` | prod | `nagiyu.com` |
| `getRootDomainName` | dev | `dev.nagiyu.com` |
| `getCloudFrontDomainName(サービス名, 環境)` | prod | `{サービス名}.nagiyu.com` |
| `getCloudFrontDomainName(サービス名, 環境)` | dev | `{サービス名}.dev.nagiyu.com` |
| `getServiceUrl(サービス名, 環境)` | prod | `https://{サービス名}.nagiyu.com` |
| `getServiceUrl(サービス名, 環境)` | dev | `https://{サービス名}.dev.nagiyu.com` |

`CloudFrontStackBase` は、`cloudfrontConfig.domainName` がなければ `getCloudFrontDomainName` でホスト名を決める ([CloudFront](./cloudfront.md))。

## ARN

ARN を組み立てる関数は、文字列の連結だけを行う。アカウントとリージョンは、呼び出し側が渡す。

| 関数 | 引数 | 結果 |
|---|---|---|
| `getLambdaFunctionArn` | リージョン、アカウント、名前 | `arn:aws:lambda:{リージョン}:{アカウント}:function:{名前}` |
| `getDynamoDBTableArn` | リージョン、アカウント、名前 | `arn:aws:dynamodb:{リージョン}:{アカウント}:table/{名前}` |
| `getS3BucketArn` | 名前 | `arn:aws:s3:::{名前}` |
| `getEcrRepositoryArn` | リージョン、アカウント、名前 | `arn:aws:ecr:{リージョン}:{アカウント}:repository/{名前}` |
| `getIamRoleArn` | アカウント、名前 | `arn:aws:iam::{アカウント}:role/{名前}` |
| `getIamManagedPolicyArn` | アカウント、名前 | `arn:aws:iam::{アカウント}:policy/{名前}` |
| `getSecretsManagerSecretArn` | リージョン、アカウント、名前 | `arn:aws:secretsmanager:{リージョン}:{アカウント}:secret:{名前}-*` |
| `getEcsClusterArn` | リージョン、アカウント、名前 | `arn:aws:ecs:{リージョン}:{アカウント}:cluster/{名前}` |
| `getBatchJobQueueArn` | リージョン、アカウント、名前 | `arn:aws:batch:{リージョン}:{アカウント}:job-queue/{名前}` |
| `getBatchJobDefinitionArn` | リージョン、アカウント、名前 | `arn:aws:batch:{リージョン}:{アカウント}:job-definition/{名前}` |

- パーティションは `aws` に固定する
- Secrets Manager の ARN は、末尾にランダムな文字列が付くため、`-*` を付けた形で返す

### Admin のアラーム用 SNS トピック

複数のサービスが通知先として参照するため、名前の組み立てをここに 1 つにまとめている。

| 関数 | 結果 |
|---|---|
| `getAdminAlarmTopicName(環境)` | `nagiyu-admin-alarms-{環境}` |
| `getAdminAlarmTopicArn(スコープ, 環境)` | スコープのスタックのアカウントとリージョンで組んだ、そのトピックの ARN |

`getAdminAlarmTopicArn` は、アカウントとリージョンを文字列で渡さず、スタックの `formatArn` に任せる。アカウントが決まっていない合成でも、偽のアカウント ID が入らず、CloudFormation が解決するトークンのままになる。

## 型

| 型 | 内容 |
|---|---|
| `Environment` | `'dev'` か `'prod'` |
| `EcrConfig`、`LambdaConfig`、`CloudFrontConfig` | 各部品の設定。[ECR](./ecr.md)、[Lambda 関数](./lambda-function.md)、[CloudFront](./cloudfront.md) を参照 |
| `ServiceConfig` | サービス名・環境と、上の 3 つの設定をまとめた型。公開しているが、このパッケージの部品は使わない |

## 理由

- 名前の形を 1 つの関数に集める。スタックごとにテンプレートリテラルで組むと、形が食い違ったときに、参照する側が実行時まで気づけない
- dev のドメインは、dev のアカウントの Route53 ゾーン `dev.nagiyu.com` (prod のゾーンから NS を委任してある) の中で完結させる。prod は `nagiyu.com` のまま
- `getAdminAlarmTopicArn` 以外の ARN の関数は、アカウントとリージョンを引数で受け取り、スタックを見に行かない。スコープなしで、文字列だけで呼べる
