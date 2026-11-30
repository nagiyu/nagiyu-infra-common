import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import type { Environment } from '../types/environment';

/**
 * GitHubActionsRoles のエラーメッセージ
 */
export const GITHUB_ACTIONS_ROLES_ERROR_MESSAGES = {
  INVALID_REPOSITORY: 'repository は owner/name の形で指定してください (例: nagiyu/nagiyu-ui)',
  INVALID_ID: 'ownerId と repositoryId は GitHub の数値の ID (正の整数) で指定してください',
  NO_PERMISSIONS:
    'managedPolicies か policyStatements のどちらかに 1 つ以上の権限を指定してください (権限の無いロールは作れません)',
} as const;

/** GitHub Actions OIDC のトークン発行者ホスト名 */
const GITHUB_OIDC_ISSUER_HOST = 'token.actions.githubusercontent.com';

/** AWS STS を呼び出す OIDC クライアント (オーディエンス) */
const STS_AUDIENCE = 'sts.amazonaws.com';

/** CDK の bootstrap の既定の qualifier */
const DEFAULT_CDK_QUALIFIER = 'hnb659fds';

/** owner/name の形 (GitHub が許す文字だけ) */
const REPOSITORY_PATTERN = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

/**
 * 作られるロールの種類
 */
export type GitHubActionsRoleKind = 'dev' | 'prod' | 'pr';

/**
 * GitHubActionsRoles のプロパティ
 */
export interface GitHubActionsRolesProps {
  /**
   * GitHub のリポジトリ (owner/name の形、例: nagiyu/nagiyu-ui)
   */
  repository: string;

  /**
   * オーナー (ユーザーか組織) の GitHub の数値の ID
   *
   * OIDC トークンの `sub` は、リポジトリによってはオーナーとリポジトリの ID を含む
   * (`repo:OWNER@OWNER-ID/REPO@REPO-ID:...`)。名前が別の持ち主に使い回されても同じ `sub` を
   * 作られないようにする GitHub の仕組みで、新しく作るリポジトリはこの形になるため、ID で条件を絞る。
   */
  ownerId: number;

  /**
   * リポジトリの GitHub の数値の ID
   */
  repositoryId: number;

  /**
   * このスタックを置くアカウントの環境
   *
   * dev のアカウントは dev と pr のロール、prod のアカウントは prod のロールだけを作る。
   * アカウントごとにスタックを 1 つ置く前提。
   */
  environment: Environment;

  /**
   * ロールに付ける管理ポリシー
   */
  managedPolicies?: iam.IManagedPolicy[];

  /**
   * ロールのインラインポリシーにするポリシー文
   */
  policyStatements?: iam.PolicyStatement[];
}

/**
 * 外のリポジトリの GitHub Actions が AWS に入るための IAM ロールを作る。
 *
 * OIDC プロバイダは AWS アカウントに 1 つしか置けず、土台のスタックが持つため作らず、ARN で参照する。
 * 最初の 1 回は合成したテンプレートを人が画面から上げるので、Lambda・カスタムリソース・アセットは使わない。
 */
export class GitHubActionsRoles extends Construct {
  /**
   * 作ったロール (dev のアカウントは dev と pr、prod のアカウントは prod)
   */
  public readonly roles: Partial<Record<GitHubActionsRoleKind, iam.Role>> = {};

  constructor(scope: Construct, id: string, props: GitHubActionsRolesProps) {
    super(scope, id);

    const {
      repository,
      ownerId,
      repositoryId,
      environment,
      managedPolicies = [],
      policyStatements = [],
    } = props;

    if (!REPOSITORY_PATTERN.test(repository)) {
      throw new Error(GITHUB_ACTIONS_ROLES_ERROR_MESSAGES.INVALID_REPOSITORY);
    }
    if (!isGitHubId(ownerId) || !isGitHubId(repositoryId)) {
      throw new Error(GITHUB_ACTIONS_ROLES_ERROR_MESSAGES.INVALID_ID);
    }
    if (managedPolicies.length === 0 && policyStatements.length === 0) {
      throw new Error(GITHUB_ACTIONS_ROLES_ERROR_MESSAGES.NO_PERMISSIONS);
    }

    const [ownerName, repositoryName] = repository.split('/');
    const subject = `repo:${ownerName}@${ownerId}/${repositoryName}@${repositoryId}`;

    // アカウント ID をテンプレートに焼き込まないよう、トークンのまま組み立てる。
    const oidcProviderArn = cdk.Stack.of(this).formatArn({
      service: 'iam',
      region: '',
      account: cdk.Aws.ACCOUNT_ID,
      partition: cdk.Aws.PARTITION,
      resource: 'oidc-provider',
      resourceName: GITHUB_OIDC_ISSUER_HOST,
    });

    const definitions: { kind: GitHubActionsRoleKind; sub: string }[] =
      environment === 'dev'
        ? [
            { kind: 'dev', sub: `${subject}:environment:dev` },
            { kind: 'pr', sub: `${subject}:pull_request` },
          ]
        : [{ kind: 'prod', sub: `${subject}:environment:prod` }];

    for (const { kind, sub } of definitions) {
      const role = new iam.Role(this, `${kind}Role`, {
        roleName: `${repositoryName}-github-actions-${kind}`,
        maxSessionDuration: cdk.Duration.hours(4),
        managedPolicies: managedPolicies.length > 0 ? managedPolicies : undefined,
        inlinePolicies:
          policyStatements.length > 0
            ? { Permissions: new iam.PolicyDocument({ statements: policyStatements }) }
            : undefined,
        assumedBy: new iam.FederatedPrincipal(
          oidcProviderArn,
          {
            StringEquals: {
              [`${GITHUB_OIDC_ISSUER_HOST}:aud`]: STS_AUDIENCE,
              [`${GITHUB_OIDC_ISSUER_HOST}:sub`]: sub,
            },
          },
          'sts:AssumeRoleWithWebIdentity'
        ),
      });
      cdk.Tags.of(role).add('Application', 'nagiyu');

      this.roles[kind] = role;

      new cdk.CfnOutput(this, `${kind}RoleArn`, {
        value: role.roleArn,
        description: `GitHub Actions (${sub}) 向けロールの ARN`,
      });
    }
  }
}

function isGitHubId(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

/**
 * CDK の bootstrap のロールを AssumeRole できるポリシー文を返す。
 *
 * `cdk deploy` は bootstrap のロール (deploy・file-publishing など) を経由してデプロイするため、
 * これだけでデプロイできるリポジトリが多い。
 *
 * @param qualifier - bootstrap の qualifier
 * @returns `cdk-{qualifier}-*` のロールへの sts:AssumeRole を許すポリシー文
 */
export function createCdkBootstrapAssumeRoleStatement(
  qualifier: string = DEFAULT_CDK_QUALIFIER
): iam.PolicyStatement {
  return new iam.PolicyStatement({
    effect: iam.Effect.ALLOW,
    actions: ['sts:AssumeRole'],
    resources: [`arn:${cdk.Aws.PARTITION}:iam::${cdk.Aws.ACCOUNT_ID}:role/cdk-${qualifier}-*`],
  });
}
