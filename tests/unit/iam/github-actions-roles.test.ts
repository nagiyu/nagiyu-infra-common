import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Match, Template } from 'aws-cdk-lib/assertions';
import {
  GITHUB_ACTIONS_ROLES_ERROR_MESSAGES,
  GitHubActionsRoles,
  createCdkBootstrapAssumeRoleStatement,
} from '../../../src/iam/github-actions-roles';
import type { Environment } from '../../../src/types/environment';

const REPOSITORY = 'nagiyu/nagiyu-ui';
const IDS = { ownerId: 153594832, repositoryId: 1476606890 };

function createStack(
  environment: Environment,
  props: Partial<ConstructorParameters<typeof GitHubActionsRoles>[2]> = {}
) {
  const app = new cdk.App();
  const stack = new cdk.Stack(app, 'RolesStack');
  const roles = new GitHubActionsRoles(stack, 'Roles', {
    repository: REPOSITORY,
    ...IDS,
    environment,
    policyStatements: [createCdkBootstrapAssumeRoleStatement()],
    ...props,
  });
  return { app, stack, roles, template: Template.fromStack(stack) };
}

const trustCondition = (sub: string) => ({
  StringEquals: {
    'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
    'token.actions.githubusercontent.com:sub': sub,
  },
});

describe('GitHubActionsRoles', () => {
  it('dev では dev と pr の 2 つのロールを作る', () => {
    const { template, roles } = createStack('dev');

    template.resourceCountIs('AWS::IAM::Role', 2);
    expect(Object.keys(roles.roles).sort()).toEqual(['dev', 'pr']);
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'nagiyu-ui-github-actions-dev',
    });
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'nagiyu-ui-github-actions-pr',
    });
  });

  it('prod では prod のロールだけを作る', () => {
    const { template, roles } = createStack('prod');

    template.resourceCountIs('AWS::IAM::Role', 1);
    expect(Object.keys(roles.roles)).toEqual(['prod']);
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'nagiyu-ui-github-actions-prod',
    });
  });

  it('信頼ポリシーは environment / pull_request ごとの sub と aud を StringEquals で絞る', () => {
    const { template } = createStack('dev');

    const expectTrust = (roleName: string, sub: string) =>
      template.hasResourceProperties('AWS::IAM::Role', {
        RoleName: roleName,
        AssumeRolePolicyDocument: {
          Statement: [
            {
              Action: 'sts:AssumeRoleWithWebIdentity',
              Effect: 'Allow',
              Condition: trustCondition(sub),
            },
          ],
        },
      });
    expectTrust(
      'nagiyu-ui-github-actions-dev',
      'repo:nagiyu@153594832/nagiyu-ui@1476606890:environment:dev'
    );
    expectTrust(
      'nagiyu-ui-github-actions-pr',
      'repo:nagiyu@153594832/nagiyu-ui@1476606890:pull_request'
    );

    const prod = createStack('prod').template;
    prod.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          {
            Condition: trustCondition(
              'repo:nagiyu@153594832/nagiyu-ui@1476606890:environment:prod'
            ),
          },
        ],
      },
    });
  });

  it('Principal の ARN はアカウントをトークンのまま持ち、アカウント ID を焼き込まない', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'Fixed', {
      env: { account: '123456789012', region: 'ap-northeast-1' },
    });
    new GitHubActionsRoles(stack, 'Roles', {
      repository: REPOSITORY,
      ...IDS,
      environment: 'dev',
      policyStatements: [createCdkBootstrapAssumeRoleStatement()],
    });
    const template = Template.fromStack(stack);

    const role = Object.values(template.findResources('AWS::IAM::Role'))[0];
    const federated = role.Properties.AssumeRolePolicyDocument.Statement[0].Principal.Federated;
    expect(federated).toEqual({
      'Fn::Join': [
        '',
        [
          'arn:',
          { Ref: 'AWS::Partition' },
          ':iam::',
          { Ref: 'AWS::AccountId' },
          ':oidc-provider/token.actions.githubusercontent.com',
        ],
      ],
    });
    expect(JSON.stringify(template.toJSON())).not.toContain('123456789012');
  });

  it('maxSessionDuration は 4 時間', () => {
    const { template } = createStack('dev');

    template.allResourcesProperties('AWS::IAM::Role', { MaxSessionDuration: 14400 });
  });

  it('管理ポリシーとインラインポリシーが付く', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'S');
    const policy = iam.ManagedPolicy.fromAwsManagedPolicyName('ReadOnlyAccess');
    new GitHubActionsRoles(stack, 'Roles', {
      repository: REPOSITORY,
      ...IDS,
      environment: 'prod',
      managedPolicies: [policy],
      policyStatements: [createCdkBootstrapAssumeRoleStatement()],
    });

    Template.fromStack(stack).hasResourceProperties('AWS::IAM::Role', {
      ManagedPolicyArns: Match.arrayWith([
        {
          'Fn::Join': ['', ['arn:', { Ref: 'AWS::Partition' }, ':iam::aws:policy/ReadOnlyAccess']],
        },
      ]),
      Policies: [
        {
          PolicyName: 'Permissions',
          PolicyDocument: {
            Statement: [{ Action: 'sts:AssumeRole', Effect: 'Allow' }],
          },
        },
      ],
    });
  });

  it('管理ポリシーだけでも作れ、その場合インラインポリシーは付かない', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'S');
    new GitHubActionsRoles(stack, 'Roles', {
      repository: REPOSITORY,
      ...IDS,
      environment: 'prod',
      managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('ReadOnlyAccess')],
    });

    const role = Object.values(Template.fromStack(stack).findResources('AWS::IAM::Role'))[0];
    expect(role.Properties.Policies).toBeUndefined();
    expect(role.Properties.ManagedPolicyArns).toHaveLength(1);
  });

  it('ロールごとに ARN を CfnOutput で出し、Application タグを付ける', () => {
    const { template } = createStack('dev');

    expect(Object.keys(template.toJSON().Outputs)).toHaveLength(2);
    template.hasResourceProperties('AWS::IAM::Role', {
      Tags: [{ Key: 'Application', Value: 'nagiyu' }],
    });
  });

  it.each(['nagiyu-ui', 'nagiyu/', '/nagiyu-ui', 'a/b/c', 'nagiyu/nagiyu ui', ''])(
    'repository が owner/name の形でなければ例外 (%s)',
    (repository) => {
      expect(() => createStack('dev', { repository })).toThrow(
        GITHUB_ACTIONS_ROLES_ERROR_MESSAGES.INVALID_REPOSITORY
      );
    }
  );

  it.each([
    { ownerId: 0, repositoryId: 1 },
    { ownerId: 1, repositoryId: -1 },
    { ownerId: 1.5, repositoryId: 1 },
    { ownerId: 1, repositoryId: Number.NaN },
  ])('ID が正の整数でなければ例外 (%o)', (ids) => {
    expect(() => createStack('dev', ids)).toThrow(GITHUB_ACTIONS_ROLES_ERROR_MESSAGES.INVALID_ID);
  });

  it('権限が空なら例外', () => {
    expect(() => createStack('dev', { policyStatements: undefined })).toThrow(
      GITHUB_ACTIONS_ROLES_ERROR_MESSAGES.NO_PERMISSIONS
    );
    expect(() => createStack('dev', { managedPolicies: [], policyStatements: [] })).toThrow(
      GITHUB_ACTIONS_ROLES_ERROR_MESSAGES.NO_PERMISSIONS
    );
  });

  it('合成したスタックにアセットが無い', () => {
    const { app } = createStack('dev');

    expect(app.synth().getStackByName('RolesStack').assets).toEqual([]);
  });

  it('Lambda とカスタムリソースを含まない', () => {
    const { template } = createStack('dev');

    template.resourceCountIs('AWS::Lambda::Function', 0);
    template.resourceCountIs('AWS::CloudFormation::CustomResource', 0);
  });
});

describe('createCdkBootstrapAssumeRoleStatement', () => {
  const render = (statement: iam.PolicyStatement) => {
    const stack = new cdk.Stack(new cdk.App(), 'S');
    return stack.resolve(statement.toStatementJson());
  };

  it('既定の qualifier の bootstrap ロールへの AssumeRole を許す', () => {
    expect(render(createCdkBootstrapAssumeRoleStatement())).toEqual({
      Action: 'sts:AssumeRole',
      Effect: 'Allow',
      Resource: {
        'Fn::Join': [
          '',
          [
            'arn:',
            { Ref: 'AWS::Partition' },
            ':iam::',
            { Ref: 'AWS::AccountId' },
            ':role/cdk-hnb659fds-*',
          ],
        ],
      },
    });
  });

  it('qualifier を指定できる', () => {
    expect(JSON.stringify(render(createCdkBootstrapAssumeRoleStatement('custom')))).toContain(
      ':role/cdk-custom-*'
    );
  });
});
