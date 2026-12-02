---
sources:
  - src/functions/ecr-image-function.ts
  - src/stacks/lambda-stack-base.ts
  - src/utils/image-tag.ts
  - src/constants/defaults.ts
  - src/grants/cloudfront-invoke.ts
  - src/types/lambda-config.ts
sources_hash: 7a5fc7b649d1c76d4b00e336c2c288394b848a757525d078dce2a139c0cecf16
---

# Lambda 関数

ECR のイメージから Lambda 関数を作る部品。関数を作る `createEcrImageFunction` と、関数・実行ロール・Function URL を 1 つにまとめた `LambdaStackBase`、イメージのタグを返す `getImageTag`、CloudFront から Function URL を呼ぶ許可を足す `grantCloudFrontInvoke` がある。

## 既定値

`createEcrImageFunction` が、呼び出し側の指定がなければ使う値。

| 項目 | 既定値 |
|---|---|
| ランタイム、ハンドラー | イメージから取る |
| メモリ | 512 MB |
| タイムアウト | 30 秒 |
| アーキテクチャ | X86_64 |
| X-Ray トレーシング | 有効 (`ACTIVE`) |
| ログの保持期間 | 1 か月 (`RetentionDays.ONE_MONTH`) |
| ロググループの削除ポリシー | 削除する (`DESTROY`) |
| エラー履歴への書き込み (`enableErrorEvents`) | 有効 |
| 実行ロール | 渡さなければ CDK が作る |

- 予約済み同時実行数、`/tmp` のサイズ、非同期呼び出しの再試行回数、DLQ、`cmd`、関数の説明は、呼び出し側が指定したときだけ設定する
- タグは `Application` が `nagiyu`、`Service` が `serviceName`、`Environment` が `deployEnvironment`
- 値は `src/constants/defaults.ts` の `DEFAULT_LAMBDA_CONFIG` (メモリ・タイムアウト・アーキテクチャ)、`DEFAULT_LAMBDA_LOG_RETENTION`、`DEFAULT_LAMBDA_TRACING` が持つ

### 設定のマージ

`mergeConfig(設定, 既定値)` は、既定値を設定で上書きした浅いコピーを返す。設定のキーに `undefined` を明示して渡すと、既定値も `undefined` で上書きされる。キーを書かなければ既定値が残る。

## createEcrImageFunction

`createEcrImageFunction(scope, id, props)` が `lambda.Function` を返す。

| props | 内容 |
|---|---|
| `functionName` | 関数名 (必須) |
| `serviceName` | タグ `Service` の値 (必須)。関数名やスタックのサービス名と一致するとは限らないため、呼び出し側が決める |
| `deployEnvironment` | `dev` か `prod` (必須)。タグと、エラー履歴の接続先に使う |
| `repository` | イメージを取り込む ECR リポジトリ (必須) |
| `cmd` | イメージのコマンドの上書き。同じイメージから複数のハンドラーを使い分けるときに指定する |
| `role` | 実行ロール |
| `memorySize`、`timeout`、`architecture` | 上の既定値を変える |
| `environment` | 環境変数 |
| `description`、`reservedConcurrentExecutions`、`ephemeralStorageSize`、`retryAttempts`、`deadLetterQueue`、`tracing` | そのまま関数に渡す |
| `enableErrorEvents` | エラー履歴への書き込み (既定は有効) |
| `adoptExistingLogGroup` | 既存のロググループを引き継ぐ (非推奨) |

- 関数の construct ID は `id` そのまま。ロググループは `{id}LogGroup`
- Construct で包まず、渡された `scope` に直接作る

### イメージのタグ

イメージは、リポジトリと、環境変数 `IMAGE_TAG` のタグで指す。`getImageTag()` が `IMAGE_TAG` を返し、環境変数がないか空文字なら例外を投げる (メッセージは `IMAGE_TAG_ERROR_MESSAGES.IMAGE_TAG_REQUIRED`)。呼び出し側がタグを props で渡すことはできない。合成のたびに環境変数が要る。

### ロググループ

| 指定 | 作るもの |
|---|---|
| 通常 | `/aws/lambda/{関数名}` のロググループを CloudFormation のリソースとして作る。保持期間は 1 か月、削除ポリシーは `DESTROY` |
| `adoptExistingLogGroup: true` | ロググループは作らず、CDK の `LogRetention` で既存のロググループの保持期間だけを 1 か月に設定する |

`adoptExistingLogGroup` は非推奨。CloudFormation の管理外に同名のロググループがすでにある関数だけが使う。新しい関数には付けない。ロググループを作ると名前が衝突してデプロイが失敗するので、既存の関数だけが、この指定で避けている。

### エラー履歴

`enableErrorEvents` が有効なとき、次の 2 つを行う。

| 内容 | 値 |
|---|---|
| 環境変数 `ERROR_EVENTS_TABLE_NAME` | `nagiyu-error-events-{deployEnvironment}` |
| 実行ロールの権限 | `grantErrorEventsWrite` による `dynamodb:PutItem` ([エラー履歴の書き込み権限](./error-events.md)) |

呼び出し側が環境変数 `ERROR_EVENTS_TABLE_NAME` を指定しても、この値が優先される。

## LambdaStackBase

関数を 1 つ持つスタックの基底。`cdk.Stack` を継承する。

### props

| props | 内容 |
|---|---|
| `serviceName`、`environment` | 必須 |
| `ecrRepositoryName` | ECR リポジトリ名 |
| `lambdaConfig` | `LambdaConfig` (下の表) |
| `additionalPolicyStatements` | 実行ロールに足すポリシー文 |
| `enableFunctionUrl` | Function URL を作るか (既定は作る) |
| `functionUrlCorsConfig` | Function URL の CORS の設定 |

`LambdaConfig` の項目。

| 項目 | 内容 |
|---|---|
| `functionName` | 関数名 |
| `logicalId` | 関数の CloudFormation の論理 ID (construct ID) |
| `executionRoleName` | 実行ロール名 |
| `memorySize`、`timeout` (秒)、`architecture` (`X86_64` か `ARM_64`) | 上の既定値を変える |
| `environment` | 環境変数 |
| `reservedConcurrentExecutions` | 予約済み同時実行数 |
| `adoptExistingLogGroup` | 既存のロググループを引き継ぐ (非推奨) |

### 作るもの

| 項目 | 内容 |
|---|---|
| 関数名 | `lambdaConfig.functionName`。なければ `nagiyu-{サービス名}-lambda-{env}` |
| ECR リポジトリ | `ecrRepositoryName`。なければ `nagiyu-{サービス名}-ecr-{env}`。名前から既存のリポジトリを参照するだけで、作らない |
| 論理 ID | `lambdaConfig.logicalId`。なければ `Function`。既存のスタックと合わせるときだけ変える |
| 実行ロール | `lambda.amazonaws.com` が引き受けるロール (construct ID は `LambdaExecutionRole`)。AWS 管理ポリシー `service-role/AWSLambdaBasicExecutionRole` を持つ。名前は `executionRoleName`、説明は `Execution role for {サービス名} Lambda function ({env})`。`additionalPolicyStatements` はこのロールに足す |
| 関数の説明 | `{サービス名} Service Lambda function for {env} environment` |
| エラー履歴 (`enableErrorEvents`) | 常に無効 (props では変えられない)。使うサービスが、`grantErrorEventsWrite` と環境変数で自分で足す |
| Function URL | 既定で作る。認証は `AWS_IAM`。直接呼ぶと 403 になる |
| Function URL の CORS | 既定は、すべてのオリジン・メソッド・ヘッダーを許可。`functionUrlCorsConfig` で置き換える |
| CloudFront からの呼び出し権限 | Function URL を作るときだけ、`grantCloudFrontInvoke` を引数なしで呼ぶ (下記) |

- メモリ・タイムアウト・アーキテクチャは `lambdaConfig` で変える。`lambdaConfig` は `mergeConfig` で既定値に重ねる
- `ARM_64` 以外の `architecture` の値は `X86_64` になる
- ログ・X-Ray・タグは `createEcrImageFunction` のとおり
- 公開するプロパティは `lambdaFunction`、`executionRole`、`functionUrl` (Function URL を作ったときだけ)
- 出力 (`CfnOutput`) は `FunctionName`、`FunctionArn`、`RoleArn`、`FunctionUrl` (Function URL を作ったときだけ)

## CloudFront からの呼び出し権限

`grantCloudFrontInvoke(fn, { sourceArn })` は、`cloudfront.amazonaws.com` に、関数を呼ぶ許可を 2 つ足す。

| 許可 (ID) | action | 条件 |
|---|---|---|
| `AllowCloudFrontInvokeFunctionUrl` | `lambda:InvokeFunctionUrl` | 認証の種別が `AWS_IAM` |
| `AllowCloudFrontInvokeFunction` | `lambda:InvokeFunction` | Function URL 経由に限る (`invokedViaFunctionUrl`) |

- どちらも `sourceArn` で呼び出し元を絞る。`sourceArn` を省略すると、このアカウントの全ディストリビューション (`arn:{partition}:cloudfront::{アカウント}:distribution/*`) になる
- `InvokeFunction` の許可がないと、Function URL は 403 を返す。`InvokeFunctionUrl` だけでは足りない

オリジン側の設定は [CloudFront](./cloudfront.md) にある。

## 理由

- `createEcrImageFunction` は Construct で包まず、渡されたスコープに関数を直接作る。包むと、論理 ID にラッパーの ID が前置されて、既存スタックの関数とロールが置き換わる。名前を固定したリソースでは、置き換えでデプロイが失敗する
- ロググループを明示的に作り、保持期間をそろえる。保持期間は全サービス・全環境で同じにし、サービスごとに変えない。変えると、障害を調べるときに遡れる期間がサービスの間でずれる
- `IMAGE_TAG` を必須にする。タグは 1 回のデプロイで全イメージ共通の値なので、関数ごとの props ではなく環境変数で受ける。無指定を既定のタグに落とすと、渡し忘れたデプロイが古いイメージへ黙って戻る
- `ERROR_EVENTS_TABLE_NAME` を呼び出し側の指定より優先する。付与する権限の対象のテーブルは環境ごとに 1 つに決まっていて、環境変数だけが別のテーブルを指すと、書き込みが権限エラーになる
- `LambdaStackBase` はエラー履歴を付けない。使わないサービスの権限と環境変数が増えるため
- 関数の `role` を渡せる。既存のスタックのロールは名前が固定されていて、置き換えを避けるには、呼び出し側のロールを使う必要がある
- Function URL は認証を `AWS_IAM` にし、誰でも呼べる許可を持たない。前段の CloudFront が OAC で署名して呼ぶものだけを通すため
- `LambdaStackBase` は `sourceArn` をディストリビューションの ARN で絞らず、アカウントの全ディストリビューションを許す。ディストリビューションがこのスタックより後に別のスタックで作られ、ARN を参照すると、スタックの参照が循環するため
