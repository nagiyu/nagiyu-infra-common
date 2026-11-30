# nagiyu-infra-common

`@nagiyu/infra-common` は、nagiyu のインフラを AWS CDK で組むための共通部品のパッケージ。リソースの命名・ARN・SSM パラメータ名・シークレット名の規約と、ECR・Lambda・CloudFront のスタックの基底クラス、Lambda@Edge などの部品を持つ。

運用ルール・skill・agent・docs の正本は [nagiyu-platform](https://github.com/nagiyu/nagiyu-platform) にある。

## 使い方

```ts
import * as cdk from 'aws-cdk-lib';
import { LambdaStackBase, getResourceName } from '@nagiyu/infra-common';

const app = new cdk.App();

new LambdaStackBase(app, 'ToolsLambdaStack', {
  serviceName: 'tools',
  environment: 'dev',
  ecrRepositoryName: getResourceName('tools', 'ecr', 'dev'),
});
```

`LambdaStackBase` はコンテナイメージを使うので、合成するときに環境変数 `IMAGE_TAG` が要る。

CommonJS の出力で、`require` で読める。

### GitHubActionsRoles

外のリポジトリが、自分の GitHub Actions 用の IAM ロールを、自分のスタックとして持つための部品。OIDC プロバイダは作らず、nagiyu-platform の土台にあるものを ARN で参照する。権限は部品が持たず、使う側が渡す。管理ポリシーかポリシー文のどちらも無いときは例外にする。

dev のアカウントと prod のアカウントに、スタックを 1 つずつ置く。

```ts
import * as cdk from 'aws-cdk-lib';
import { GitHubActionsRoles, createCdkBootstrapAssumeRoleStatement } from '@nagiyu/infra-common';

const app = new cdk.App();

// dev のアカウント用 (dev と pr のロールができる)
const devStack = new cdk.Stack(app, 'NagiyuUiGitHubActionsDev');
new GitHubActionsRoles(devStack, 'GitHubActionsRoles', {
  repository: 'nagiyu/nagiyu-ui',
  ownerId: 153594832,
  repositoryId: 1476606890,
  environment: 'dev',
  policyStatements: [createCdkBootstrapAssumeRoleStatement()],
});

// prod のアカウント用 (prod のロールができる)
const prodStack = new cdk.Stack(app, 'NagiyuUiGitHubActionsProd');
new GitHubActionsRoles(prodStack, 'GitHubActionsRoles', {
  repository: 'nagiyu/nagiyu-ui',
  ownerId: 153594832,
  repositoryId: 1476606890,
  environment: 'prod',
  policyStatements: [createCdkBootstrapAssumeRoleStatement()],
});
```

`createCdkBootstrapAssumeRoleStatement(qualifier = 'hnb659fds')` は、CDK の bootstrap のロール (`cdk-{qualifier}-*`) への `sts:AssumeRole` を許すポリシー文を返す。`cdk deploy` を使うリポジトリは、これだけで足りることが多い。

作られるロールと、引き受けられるジョブの条件は次のとおり。`repository` が `nagiyu/nagiyu-ui` の場合。

| ロール | アカウント | 引き受けられるジョブ |
| --- | --- | --- |
| `nagiyu-ui-github-actions-dev` | dev | GitHub の Environment `dev` を使うジョブ |
| `nagiyu-ui-github-actions-pr` | dev | `pull_request` のジョブ |
| `nagiyu-ui-github-actions-prod` | prod | GitHub の Environment `prod` を使うジョブ |

条件は OIDC トークンの `sub` と `aud` の完全一致で絞る。`sub` は、オーナーとリポジトリの ID を含む形 (`repo:nagiyu@153594832/nagiyu-ui@1476606890:environment:dev` など) で書く。GitHub は 2026-07-15 より後に作ったリポジトリ (と、その後に名前を変えた・移したリポジトリ) で、`sub` をこの形にする ([OpenID Connect reference](https://docs.github.com/en/actions/reference/security/oidc))。名前が別の持ち主に使い回されても、同じ `sub` を作られないようにするためである。この形にしていない古いリポジトリでは、リポジトリの OIDC の設定で ID を含む形に切り替えてから使う。

`ownerId` と `repositoryId` は、GitHub の API で調べられる (`gh api repos/OWNER/REPO --jq '.owner.id, .id'`)。

使う側のリポジトリには、GitHub の Environment `dev` と `prod` が要る。セッションは最長 4 時間。ロールの ARN は `CfnOutput` に出る。

#### 最初の 1 回の手順

ロールができるまで、CI は AWS に入れない。最初の 1 回だけ、人が作る。

1. アカウントで CDK の bootstrap が済んでいることを確かめる。テンプレートが bootstrap の版を確かめるため、済んでいないと作れない
2. `cdk synth` でテンプレートを書き出す (`cdk.out/<スタック名>.template.json`)
3. AWS の CloudFormation の画面から、そのテンプレートをアップロードしてスタックを作る。スタック名は、CI が後で `cdk deploy` に使うのと同じにする
4. dev と prod のアカウントで、それぞれ繰り返す

2 回目以降は、できたロールを使って、CI の `cdk deploy` が同じスタックを更新する。

画面で作ったスタックを、CI の `cdk deploy` が差分なしで引き継げるかは、まだ確かめていない。

## peerDependencies

`aws-cdk-lib` と `constructs` は dependencies ではなく peerDependencies にしている。使う側の CDK アプリと同じ 1 つを共有するためで、二重に入ると、construct の型や `instanceof` が食い違って壊れる。使う側で入れること。

```sh
npm install @nagiyu/infra-common aws-cdk-lib constructs
```

対応する版は `aws-cdk-lib` が `^2.273.0`、`constructs` が `^10.6.0`。

## 開発

```sh
npm ci
npm run build          # dist/src を作る
npm run test:coverage  # カバレッジが 80% を下回ると失敗する
npm run lint
npm run format:check
npm run check:package  # pack した tarball を、使う側と同じ形で読めて、CDK アプリが合成できるかを確かめる
```

PR では `.github/workflows/check.yml` が同じ検査を流す。

## ブランチとリリース

- 既定のブランチは `develop`。作業ブランチから `develop` へ PR で入れる
- リリースするときは、`develop` から `release/vX.Y.Z` を切って `package.json` の `version` を上げ (`npm version X.Y.Z --no-git-tag-version` で `package-lock.json` もそろう)、`master` へ PR を出す
- `master` に入ると、その版が未公開なら npmjs.com へ publish される。公開済みなら何もしない
- 依存には、ほかのパッケージの公開済みの版だけを使う
- 考え方は nagiyu-platform の [ブランチの規約](https://github.com/nagiyu/nagiyu-platform/blob/develop/docs/platform/rules/branching.md) と同じ

## ライセンス

MIT と Apache-2.0 のどちらかを選んで使える (`MIT OR Apache-2.0`)。

- [MIT License](./MIT_LICENSE)
- [Apache License 2.0](./Apache_LICENSE)
