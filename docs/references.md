---
sources:
  - src/utils/ssm.ts
  - src/utils/secrets.ts
sources_hash: 251dd8196a5b1422768fbb224839d46a36afe7afeca43c8adbc1ce431ac7e20c
---

# SSM パラメータ名とシークレット名

スタックをまたいで参照する、SSM パラメータの名前と Secrets Manager のシークレットの名前の定義。`SSM_PARAMETERS` と `SECRET_NAMES` の 2 つで、どちらも `@nagiyu/infra-common` から import する。

名前の文字列は、作るスタックも読むスタックも、この定義から取る。値や中身は持たない。

## SSM パラメータ名 (`SSM_PARAMETERS`)

環境ごとに別のパラメータになるものは関数 `(環境) => 名前` で、環境によらないものは文字列。

### 共有のネットワーク・DNS・証明書

| キー | 名前 |
|---|---|
| `VPC_ID(env)` | `/nagiyu/shared/{env}/vpc/id` |
| `VPC_CIDR(env)` | `/nagiyu/shared/{env}/vpc/cidr` |
| `PUBLIC_SUBNET_IDS(env)` | `/nagiyu/shared/{env}/vpc/public-subnet-ids` |
| `IGW_ID(env)` | `/nagiyu/shared/{env}/vpc/igw-id` |
| `ACM_CERTIFICATE_ARN` | `/nagiyu/shared/acm/certificate-arn` |
| `ACM_DOMAIN_NAME` | `/nagiyu/shared/acm/domain-name` |
| `ROUTE53_HOSTED_ZONE_ID` | `/nagiyu/shared/route53/hosted-zone-id` |
| `ROUTE53_HOSTED_ZONE_NAME` | `/nagiyu/shared/route53/hosted-zone-name` |
| `SHARED_ECS_CLUSTER_NAME(env)` | `/nagiyu/shared/{env}/ecs/cluster-name` |
| `SHARED_ECS_CLUSTER_ARN(env)` | `/nagiyu/shared/{env}/ecs/cluster-arn` |

### root の ALB・ECS クラスター

| キー | 名前 |
|---|---|
| `ALB_DNS_NAME(env)` | `/nagiyu/root/{env}/alb/dns-name` |
| `ALB_ARN(env)` | `/nagiyu/root/{env}/alb/arn` |
| `ALB_TARGET_GROUP_ARN(env)` | `/nagiyu/root/{env}/alb/target-group-arn` |
| `ALB_SECURITY_GROUP_ID(env)` | `/nagiyu/root/{env}/alb/security-group-id` |
| `ECS_CLUSTER_NAME(env)` | `/nagiyu/root/{env}/ecs/cluster-name` |
| `ECS_CLUSTER_ARN(env)` | `/nagiyu/root/{env}/ecs/cluster-arn` |

### LiveTalk

| キー | 名前 |
|---|---|
| `LIVETALK_ECR_REPOSITORY_NAME(env)` | `/nagiyu/livetalk/{env}/ecr/repository-name` |
| `LIVETALK_ECR_REPOSITORY_URI(env)` | `/nagiyu/livetalk/{env}/ecr/repository-uri` |
| `LIVETALK_ALB_DNS_NAME(env)` | `/nagiyu/livetalk/{env}/alb/dns-name` |
| `LIVETALK_ALB_ARN(env)` | `/nagiyu/livetalk/{env}/alb/arn` |
| `LIVETALK_ALB_LISTENER_ARN(env)` | `/nagiyu/livetalk/{env}/alb/listener-arn` |
| `LIVETALK_ALB_SECURITY_GROUP_ID(env)` | `/nagiyu/livetalk/{env}/alb/security-group-id` |
| `LIVETALK_ALB_TARGET_GROUP_ARN(env)` | `/nagiyu/livetalk/{env}/alb/target-group-arn` |
| `LIVETALK_ECS_SERVICE_NAME(env)` | `/nagiyu/livetalk/{env}/ecs/service-name` |
| `LIVETALK_CLOUDFRONT_DISTRIBUTION_ID(env)` | `/nagiyu/livetalk/{env}/cloudfront/distribution-id` |
| `LIVETALK_CLOUDFRONT_DOMAIN_NAME(env)` | `/nagiyu/livetalk/{env}/cloudfront/domain-name` |
| `LIVETALK_CLOUDFRONT_CUSTOM_DOMAIN(env)` | `/nagiyu/livetalk/{env}/cloudfront/custom-domain` |
| `LIVETALK_ASSETS_BUCKET_NAME(env)` | `/nagiyu/livetalk/{env}/assets/bucket-name` |

部品が自分で読むのは、`VPC_ID`・`PUBLIC_SUBNET_IDS` ([共有 VPC の取り込み](./vpc-import.md))、`ACM_CERTIFICATE_ARN` ([CloudFront](./cloudfront.md))、`ROUTE53_HOSTED_ZONE_ID`・`ROUTE53_HOSTED_ZONE_NAME` ([ALIAS レコード](./cloudfront.md#alias-レコード))。ほかは、使う側のスタックが読む。

## シークレット名 (`SECRET_NAMES`)

すべて関数 `(環境) => 名前`。

| キー | 名前 | 中身 |
|---|---|---|
| `AUTH_GOOGLE_OAUTH(env)` | `nagiyu-auth-google-oauth-{env}` | Google OAuth のクライアント情報 |
| `AUTH_NEXTAUTH(env)` | `nagiyu-auth-nextauth-secret-{env}` | NextAuth.js の JWT 署名鍵 |
| `AUTH_STRIPE(env)` | `nagiyu-auth-stripe-{env}` | Stripe の鍵 (`secretKey` と `webhookSecret` を持つ JSON) |
| `LIVETALK_VAPID(env)` | `nagiyu-livetalk-vapid-{env}` | Web Push 用の VAPID 鍵ペア (`publicKey` と `privateKey` を持つ JSON) |
| `LIVETALK_OPENAI_API_KEY(env)` | `/nagiyu/livetalk/{env}/openai/api-key` | OpenAI の API キー |

- 新しいシークレットの名前は `nagiyu-{サービス名}-{用途}-{env}` の形にする
- 作るサービスと別のサービスが読むシークレットは、必ずここに置く
- `LIVETALK_OPENAI_API_KEY` だけがパス形式で、ほかと形がそろっていない。意図して直していない

## 理由

- 名前を 1 か所に置く。作る側と読む側が別々に文字列を持つと、片方だけ変えたときにずれる。ずれた読み取り側は、デプロイやタスクの起動まで気づけない。同じ定数を使えば、変更がコンパイルで見つかる
- シークレット名を変えない。`SECRET_NAMES` の文字列を変えると `AWS::SecretsManager::Secret` の `Name` が変わり、CloudFormation がリソースを置き換える (`UpdateReplacePolicy: Delete`)。新しいシークレットはプレースホルダーの値で作られ、実際の値は引き継がれないので、値を手で入れ直すまでアプリが壊れる。コンテナはプレースホルダーでも起動するので CI は通り、実際の API 呼び出しで初めて失敗する
- 名前の形をそろえるためだけに変えない。得られるのは見た目の一貫性だけで、費用に見合わない
- SSM パラメータ名も、nagiyu の土台や、このパッケージを使う側のスタックとの約束になっている。変えると、書く側と読む側がずれる
