import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { createBodyHashEdgeLambdas } from '../../../src/cloudfront/body-hash-edge-function';

describe('createBodyHashEdgeLambdas', () => {
  it('Lambda@Edge の関数を Node.js 26 の x86_64 で作る', () => {
    const app = new cdk.App();
    const stack = new cdk.Stack(app, 'Test', {
      env: { account: '123456789012', region: 'us-east-1' },
    });

    createBodyHashEdgeLambdas(stack, 'BodyHash');

    Template.fromStack(stack).hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs26.x',
      Architectures: ['x86_64'],
    });
  });
});
