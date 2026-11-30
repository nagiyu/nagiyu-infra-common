#!/usr/bin/env bash
# pack した tarball を別のディレクトリに入れ、使う側と同じ形で読めるかを確かめる。
# files や exports、ビルドの書き損じは、リポジトリの中のファイルを直接見ても気づけず、publish してから表に出るため、tarball で見る
set -euo pipefail

repo_dir=$(cd "$(dirname "$0")/.." && pwd)
work_dir=$(mktemp -d)
trap 'rm -rf "$work_dir"' EXIT

# npm pack は prepack でビルドするので、publish と同じ中身になる
tarball=$(cd "$repo_dir" && npm pack --silent --pack-destination "$work_dir" | tail -n 1)

consumer="$work_dir/consumer"
mkdir -p "$consumer"
cd "$consumer"
# package.json に type を書かず、既定の CommonJS の使う側にする。
# aws-cdk-lib と constructs は peerDependencies なので、使う側が入れる
npm init -y >/dev/null
npm install --silent --no-save --no-package-lock "$work_dir/$tarball" aws-cdk-lib@2 constructs@10 typescript@6 @types/node@26

# 主な export が require で読める
cat > check.cjs <<'CJS'
const infra = require('@nagiyu/infra-common');
for (const name of ['getResourceName', 'createBodyHashEdgeLambdas']) {
  if (typeof infra[name] !== 'function') throw new Error(`require: ${name} が読めない`);
}
for (const name of ['CloudFrontStackBase', 'LambdaStackBase', 'EcrStackBase']) {
  if (typeof infra[name] !== 'function') throw new Error(`require: ${name} が読めない`);
}
if (typeof infra.SSM_PARAMETERS !== 'object' || infra.SSM_PARAMETERS === null) {
  throw new Error('require: SSM_PARAMETERS が読めない');
}
CJS
node check.cjs

# 小さな CDK アプリを合成する。
# Lambda@Edge のコードは dist/src/cloudfront/edge-handlers/body-hash を読むので、配り忘れがあるとここで落ちる
cat > synth.cjs <<'CJS'
const cdk = require('aws-cdk-lib');
const { Template } = require('aws-cdk-lib/assertions');
const infra = require('@nagiyu/infra-common');

// コンテナイメージを使うスタックは IMAGE_TAG が無いと合成できない
process.env.IMAGE_TAG = 'check-tag';

const app = new cdk.App();

const edgeStack = new cdk.Stack(app, 'EdgeStack', { env: { account: '123456789012', region: 'us-east-1' } });
const edgeLambdas = infra.createBodyHashEdgeLambdas(edgeStack, 'BodyHash');
if (edgeLambdas.length !== 1) throw new Error('Edge の関連付けが 1 つでない');

const lambdaStack = new infra.LambdaStackBase(app, 'LambdaStack', {
  serviceName: 'tools',
  environment: 'dev',
  ecrRepositoryName: 'nagiyu-tools-ecr-dev',
});
const cloudFrontStack = new infra.CloudFrontStackBase(app, 'CloudFrontStack', {
  serviceName: 'tools',
  environment: 'dev',
  functionUrl: 'https://example.lambda-url.ap-northeast-1.on.aws/',
  certificateArn: 'arn:aws:acm:us-east-1:123456789012:certificate/check',
});

// GitHub Actions 用のロール。配った部品だけでロールが作れ、アセットを持たないことを確かめる
const rolesStack = new cdk.Stack(app, 'RolesStack');
new infra.GitHubActionsRoles(rolesStack, 'GitHubActionsRoles', {
  repository: 'nagiyu/nagiyu-ui',
  ownerId: 153594832,
  repositoryId: 1476606890,
  environment: 'dev',
  policyStatements: [infra.createCdkBootstrapAssumeRoleStatement()],
});

const assembly = app.synth();
if (assembly.getStackByName('RolesStack').assets.length !== 0) {
  throw new Error('RolesStack にアセットがある');
}
Template.fromStack(rolesStack).resourceCountIs('AWS::IAM::Role', 2);
Template.fromStack(edgeStack).resourceCountIs('AWS::Lambda::Function', 1);
Template.fromStack(lambdaStack).resourceCountIs('AWS::Lambda::Function', 1);
Template.fromStack(cloudFrontStack).resourceCountIs('AWS::CloudFront::Distribution', 1);
CJS
node synth.cjs

# 配った型で検査されていることを、間違った型の引数が型エラーになることで見る。型が any に落ちると、ここで気づける
cat > types-check.ts <<'TYPES'
import * as cdk from 'aws-cdk-lib';
import {
  getResourceName,
  createBodyHashEdgeLambdas,
  LambdaStackBase,
  GitHubActionsRoles,
} from '@nagiyu/infra-common';

const app = new cdk.App();
const stack = new cdk.Stack(app, 'TypesStack');
createBodyHashEdgeLambdas(stack, 'BodyHash');
getResourceName('tools', 'lambda', 'dev');
// @ts-expect-error 環境は dev か prod のみで、それ以外は型エラーになる
getResourceName('tools', 'lambda', 'staging');
// @ts-expect-error serviceName は文字列で、数値は型エラーになる
getResourceName(1, 'lambda', 'dev');
// @ts-expect-error 必須の props が足りないと型エラーになる
new LambdaStackBase(app, 'Bad', { serviceName: 'tools' });
// @ts-expect-error GitHubActionsRoles の environment は dev か prod のみで、それ以外は型エラーになる
new GitHubActionsRoles(stack, 'BadRoles', { repository: 'nagiyu/nagiyu-ui', ownerId: 1, repositoryId: 2, environment: 'staging' });
// @ts-expect-error GitHubActionsRoles は ownerId と repositoryId が必須で、無いと型エラーになる
new GitHubActionsRoles(stack, 'NoIds', { repository: 'nagiyu/nagiyu-ui', environment: 'dev' });
TYPES
npx --no-install tsc --noEmit --strict --module nodenext --moduleResolution nodenext --types node types-check.ts

# peerDependencies により、使う側の aws-cdk-lib が 1 つだけになっている (入れ子で二重に入っていない)
nested=$(find node_modules/@nagiyu/infra-common -type d -name aws-cdk-lib -not -path '*/dist/*' 2>/dev/null || true)
if [ -n "$nested" ]; then
  echo "error: infra-common の下に aws-cdk-lib が入れ子で入っている: $nested" >&2
  exit 1
fi
count=$(find node_modules -type d -name aws-cdk-lib -prune | wc -l)
if [ "$count" -ne 1 ]; then
  echo "error: aws-cdk-lib が $count 個ある (1 個のはず)" >&2
  exit 1
fi

echo "ok: @nagiyu/infra-common"
