---
sources:
  - src/iam/github-actions-roles.ts
sources_hash: 100bcd212f61c4c5dd245d05094f5cdd1420bab5d7d678a59d6381c4474953d2
---

# GitHub Actions 用の IAM ロール

外のリポジトリが、自分の GitHub Actions 用の IAM ロールを、自分のスタックとして持つための部品 `GitHubActionsRoles` (`Construct`)。ポリシー文を作る `createCdkBootstrapAssumeRoleStatement` もある。

OIDC プロバイダは作らず、nagiyu-platform の土台にあるものを ARN で参照する。権限は部品が持たず、使う側が渡す。

## 使い方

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

## props

| props | 内容 |
|---|---|
| `repository` | `owner/name` の形のリポジトリ (必須)。例: `nagiyu/nagiyu-ui` |
| `ownerId` | オーナー (ユーザーか組織) の GitHub の数値の ID (必須) |
| `repositoryId` | リポジトリの GitHub の数値の ID (必須) |
| `environment` | このスタックを置くアカウントの環境 (`dev` か `prod`、必須) |
| `managedPolicies` | ロールに付ける管理ポリシー |
| `policyStatements` | ロールのインラインポリシーにするポリシー文 |

### 検査

次のどれかに当たると、合成が失敗する (メッセージは `GITHUB_ACTIONS_ROLES_ERROR_MESSAGES`)。

| 条件 | キー |
|---|---|
| `repository` が `owner/name` の形でない。許す文字は、owner が英数字と `-`、name が英数字と `.` `_` `-` | `INVALID_REPOSITORY` |
| `ownerId` か `repositoryId` が、正の整数 (安全な整数) でない | `INVALID_ID` |
| `managedPolicies` と `policyStatements` の両方が、空か無い | `NO_PERMISSIONS` |

## 作られるロール

アカウントごとにスタックを 1 つ置く前提。`environment` で作るロールが決まる。`repository` が `nagiyu/nagiyu-ui` の場合は次のとおり。

| ロール | `environment` | アカウント | 引き受けられるジョブ |
|---|---|---|---|
| `nagiyu-ui-github-actions-dev` | `dev` | dev | GitHub の Environment `dev` を使うジョブ |
| `nagiyu-ui-github-actions-pr` | `dev` | dev | `pull_request` のジョブ |
| `nagiyu-ui-github-actions-prod` | `prod` | prod | GitHub の Environment `prod` を使うジョブ |

- ロール名は `{リポジトリ名}-github-actions-{dev・pr・prod}`。owner は含めない
- 最大セッション時間は 4 時間
- 権限は、`managedPolicies` と、`policyStatements` をまとめたインラインポリシー (名前は `Permissions`)。どのロールにも同じものを付ける
- タグは `Application` が `nagiyu`
- 公開するプロパティ `roles` は、作ったロールを `dev`・`pr`・`prod` のキーで持つ。作らなかったキーは無い
- 出力 (`CfnOutput`) は、作ったロールごとの `devRoleArn`・`prRoleArn`・`prodRoleArn`

### 引き受けの条件

ロールの信頼ポリシーは、OIDC プロバイダ (`token.actions.githubusercontent.com`) を、`sts:AssumeRoleWithWebIdentity` で引き受ける形になる。条件は、OIDC トークンの `aud` と `sub` の完全一致 (`StringEquals`) で絞る。

| 項目 | 値 |
|---|---|
| `aud` | `sts.amazonaws.com` |
| `sub` (`dev` のロール) | `repo:{owner}@{ownerId}/{name}@{repositoryId}:environment:dev` |
| `sub` (`pr` のロール) | `repo:{owner}@{ownerId}/{name}@{repositoryId}:pull_request` |
| `sub` (`prod` のロール) | `repo:{owner}@{ownerId}/{name}@{repositoryId}:environment:prod` |

例: `repo:nagiyu@153594832/nagiyu-ui@1476606890:environment:dev`

OIDC プロバイダの ARN は `arn:{partition}:iam::{アカウント}:oidc-provider/token.actions.githubusercontent.com`。アカウント ID とパーティションは、テンプレートに焼き込まず、CloudFormation のトークン (`AWS::AccountId`、`AWS::Partition`) で組み立てる。

### ID を含む `sub`

`sub` は、オーナーとリポジトリの ID を含む形で書く。GitHub は、2026-07-15 より後に作ったリポジトリ (と、その後に名前を変えた・移したリポジトリ) で、`sub` をこの形にする ([OpenID Connect reference](https://docs.github.com/en/actions/reference/security/oidc))。名前が別の持ち主に使い回されても、同じ `sub` を作られないようにするためである。

この形にしていない古いリポジトリでは、リポジトリの OIDC の設定で ID を含む形に切り替えてから使う。

### ID の調べ方

`ownerId` と `repositoryId` は、GitHub の API で調べる。

```sh
gh api repos/OWNER/REPO --jq '.owner.id, .id'
```

## 使う側のリポジトリに要るもの

GitHub の Environment `dev` と `prod` が要る。`dev` のロールと `prod` のロールは、その Environment を使うジョブだけが引き受けられる。

## createCdkBootstrapAssumeRoleStatement

`createCdkBootstrapAssumeRoleStatement(qualifier = 'hnb659fds')` は、CDK の bootstrap のロールへの `sts:AssumeRole` を許すポリシー文を返す。

| 項目 | 値 |
|---|---|
| effect | Allow |
| actions | `sts:AssumeRole` |
| resources | `arn:{partition}:iam::{アカウント}:role/cdk-{qualifier}-*` |

`cdk deploy` は bootstrap のロール (deploy・file-publishing など) を経由してデプロイするので、`cdk deploy` を使うリポジトリは、これだけで足りることが多い。`qualifier` の既定は CDK の bootstrap の既定値。

## 最初の 1 回の手順

ロールができるまで、CI は AWS に入れない。最初の 1 回だけ、人が作る。

1. アカウントで CDK の bootstrap が済んでいることを確かめる。テンプレートが bootstrap の版を確かめるため、済んでいないと作れない
2. `cdk synth` でテンプレートを書き出す (`cdk.out/<スタック名>.template.json`)
3. AWS の CloudFormation の画面から、そのテンプレートをアップロードしてスタックを作る。スタック名は、CI が後で `cdk deploy` に使うのと同じにする
4. dev と prod のアカウントで、それぞれ繰り返す

2 回目以降は、できたロールを使って、CI の `cdk deploy` が同じスタックを更新する。

画面で作ったスタックに CI から `cdk diff` をかけると、差分は出ない (nagiyu-ui で確かめた)。`cdk deploy` で引き継いだ実績は、まだない。

## 理由

- OIDC プロバイダは作らず、ARN で参照する。OIDC プロバイダは AWS アカウントに 1 つしか置けず、土台のスタックが持つため
- Lambda・カスタムリソース・アセットを使わない。最初の 1 回は、合成したテンプレートを人が画面から上げるため。テンプレートだけで完結させる
- 権限を部品が持たず、使う側が渡す。リポジトリごとに必要な権限が違うため。権限が 1 つもないロールは作れないので、例外にする
- 条件を `sub` と `aud` の完全一致にする。リポジトリと Environment (または `pull_request`) を、ロールごとに特定する
- `sub` に ID を含める。名前が別の持ち主に使い回されても、同じ `sub` を作られないようにするため
- dev のアカウントに `dev` と `pr` のロール、prod のアカウントに `prod` のロールだけを置く。アカウントごとにスタックを 1 つ置き、prod のアカウントには `pull_request` のジョブが入るロールを作らない
