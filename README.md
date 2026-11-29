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

## 作った直後にやること

<!-- やり終えたら、この節は消す -->

### npmjs.com の設定

publish は `.github/workflows/publish.yml` から nagiyu/nagiyu-workflows の `npm-publish.yml` を呼んで行う。ふだんはトークンを使わず、trusted publishing (OIDC) で出す。まだ無いパッケージには Trusted Publisher を登録できないので、初回だけトークンで出す。

1. 初回の publish だけ、npmjs.com で publish できる一時的なトークン (granular access token。期限は短くする) を作ってリポジトリの secret `NPM_TOKEN` に置き、`master` に入れて CI で出す。`publish.yml` は書き換えなくてよい (secret があればトークンで、無ければ OIDC で出る)
2. npmjs.com のパッケージの Settings → Trusted Publisher に、GitHub Actions として次を登録する
   - Organization or user: `nagiyu`
   - Repository: このリポジトリの名前
   - Workflow filename: `publish.yml` (登録に使うので、ファイル名を変えない)
   - allowed actions に `npm publish` を付ける。付けないと publish が 403 になる
3. トークンを npmjs.com で消し、リポジトリの secret `NPM_TOKEN` も消す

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
