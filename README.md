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

外のリポジトリが、自分の GitHub Actions 用の IAM ロールを、自分のスタックとして持つための部品。権限は使う側が渡す。リポジトリとオーナーの GitHub の数値の ID (`ownerId`・`repositoryId`) が要る。

```ts
import * as cdk from 'aws-cdk-lib';
import { GitHubActionsRoles, createCdkBootstrapAssumeRoleStatement } from '@nagiyu/infra-common';

const app = new cdk.App();

// dev のアカウント用 (dev と pr のロールができる。prod のアカウントには environment: 'prod' で別に置く)
const devStack = new cdk.Stack(app, 'NagiyuUiGitHubActionsDev');
new GitHubActionsRoles(devStack, 'GitHubActionsRoles', {
  repository: 'nagiyu/nagiyu-ui',
  ownerId: 153594832,
  repositoryId: 1476606890,
  environment: 'dev',
  policyStatements: [createCdkBootstrapAssumeRoleStatement()],
});
```

作られるロールと条件、ID の調べ方、最初の 1 回の手順は [docs/github-actions-roles.md](./docs/github-actions-roles.md) にある。

## 仕様 (docs)

部品ごとの機能と振る舞いの仕様は `docs/` にあり、`https://nagiyu.github.io/nagiyu-infra-common/` で読める。サイトは `docs/` の文書を VitePress (`docs-site/`) で、このリポジトリの GitHub Pages に公開したものである。

- PR では、`.github/workflows/check.yml` の `docs-site` ジョブが、サイトの lint・整形・テスト・型・ビルドを確かめる。文書が `docs/layout.json` の配置に当たらないと、ビルドが落ちる
- `develop` への push で、`.github/workflows/docs-pages-deploy.yml` が公開する
- `docs-site/` は、ルートとは別の npm プロジェクトである。サイトの依存を、配るパッケージの依存と lockfile に混ぜないためである
- 手元で見るときは、`docs-site/` で `npm ci` と `npm run dev` を実行する

## peerDependencies

`aws-cdk-lib` と `constructs` は dependencies ではなく peerDependencies にしている。使う側の CDK アプリと同じ 1 つを共有するためで、二重に入ると、construct の型や `instanceof` が食い違って壊れる。使う側で入れること。

```sh
npm install @nagiyu/infra-common aws-cdk-lib constructs
```

対応する版は `aws-cdk-lib` が `^2.277.0`、`constructs` が `^10.6.0`。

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

- 既定のブランチは `develop`
- 作業ブランチは、配るもの (このパッケージの中身) を変える変更なら、その版の `integration/vX.Y.Z` へ PR で入れる。`integration/vX.Y.Z` が無ければ `develop` から作る。docs など配るものを変えない変更は、`develop` へ PR で入れる
- リリースするときは、版の `integration/vX.Y.Z` の上で `package.json` の `version` を上げ (`npm version X.Y.Z --no-git-tag-version` で `package-lock.json` もそろう)、`integration/vX.Y.Z` から `develop`、`develop` から `master` の順に PR で出す。`release/vX.Y.Z` は使わない
- `master` に入ると、その版が未公開なら npmjs.com へ publish される。公開済みなら何もしない
- 依存には、ほかのパッケージの公開済みの版だけを使う
- 考え方は nagiyu-platform の [ブランチの規約](https://github.com/nagiyu/nagiyu-platform/blob/develop/docs/platform/rules/branching.md) と [リリースの規約](https://github.com/nagiyu/nagiyu-platform/blob/develop/docs/platform/rules/release.md) と同じ

## ライセンス

MIT と Apache-2.0 のどちらかを選んで使える (`MIT OR Apache-2.0`)。

- [MIT License](./MIT_LICENSE)
- [Apache License 2.0](./Apache_LICENSE)
