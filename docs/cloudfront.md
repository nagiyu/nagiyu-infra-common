---
sources:
  - src/stacks/cloudfront-stack-base.ts
  - src/cloudfront/alias-record.ts
  - src/cloudfront/body-hash-edge-function.ts
  - src/cloudfront/edge-handlers/body-hash/handler.ts
  - src/cloudfront/function-url-origin.ts
  - src/cloudfront/response-headers-policy.ts
  - src/constants/security-headers.ts
  - src/constants/defaults.ts
  - src/types/cloudfront-config.ts
sources_hash: c20f6f2d441b1e4f40ab5ad3a4fcb7974946a4c060b3b50cf1691a9941d7f466
---

# CloudFront

Lambda の Function URL をオリジンにする CloudFront ディストリビューションの部品。スタックの基底クラス `CloudFrontStackBase` と、それが使う部品 (`createResponseHeadersPolicy`、`createFunctionUrlOrigin`、`createBodyHashEdgeLambdas`、`createCloudFrontAliasRecord`) がある。部品は単独でも使える。

## CloudFrontStackBase

`cdk.Stack` を継承する。スタックは、Lambda@Edge の関数を作るため `us-east-1` に置く。リージョンの検査はしない。

### props

| props | 内容 |
|---|---|
| `serviceName`、`environment` | 必須 |
| `functionUrl` | オリジンにする Function URL の文字列 (必須) |
| `cloudfrontConfig` | `CloudFrontConfig` (下の表) |
| `certificateArn` | ACM 証明書の ARN。なければ SSM の `ACM_CERTIFICATE_ARN` から読む |
| `cachePolicy` | キャッシュポリシー |
| `originRequestPolicy` | オリジンリクエストポリシー |
| `createFunctionAssociations` | default behavior に付ける CloudFront Function の関連付けを、スタックを受け取って返す関数 |

`CloudFrontConfig` の項目。

| 項目 | 内容 | 既定 |
|---|---|---|
| `domainName` | カスタムドメイン名 | `getCloudFrontDomainName(サービス名, 環境)` ([命名](./naming.md)) |
| `logicalId` | ディストリビューションの論理 ID | `Distribution` |
| `enableSecurityHeaders` | セキュリティヘッダーを付ける | `true` |
| `noindex` | `X-Robots-Tag: noindex, nofollow` を付ける | `false` |
| `minimumTlsVersion` | ビューアーの最小 TLS (`'1.2'` か `'1.3'`) | `'1.2'` |
| `enableHttp2`、`enableHttp3` | HTTP のバージョン | どちらも `true` |
| `priceClass` | 価格クラス (`PriceClass_100`、`PriceClass_200`、`PriceClass_All`) | `PriceClass_100` |
| `additionalBehaviors` | 型にはあるが、読まれない | なし |

既定値は `DEFAULT_CLOUDFRONT_CONFIG` が持つ。設定は [Lambda 関数の「設定のマージ」](./lambda-function.md#設定のマージ)と同じ `mergeConfig` で重ねる。

### 既定の設定

| 項目 | 値 |
|---|---|
| オリジン | Function URL のドメイン。`createFunctionUrlOrigin` で作る |
| origin-request の Lambda@Edge | default behavior に付ける。`createBodyHashEdgeLambdas` で作る |
| ビューアーのプロトコル | HTTP は HTTPS へリダイレクト |
| 許可するメソッド | すべて |
| キャッシュするメソッド | GET、HEAD、OPTIONS |
| キャッシュポリシー | `CACHING_DISABLED` |
| オリジンリクエストポリシー | `ALL_VIEWER_EXCEPT_HOST_HEADER` |
| 圧縮 | 有効 |
| IPv6 | 有効 |
| 証明書 | `certificateArn`、なければ SSM から読んだ ARN |
| ドメイン名 | 1 つ (`domainName`) |
| レスポンスヘッダーポリシー | セキュリティヘッダーか noindex が有効なとき付ける |

- ビューアーの最小 TLS は、`'1.3'` なら `TLS_V1_3_2025`、それ以外は `TLS_V1_2_2021`
- HTTP のバージョンは、`enableHttp3` が有効なら HTTP/2 と HTTP/3。そうでなく `enableHttp2` が有効なら HTTP/2。どちらも無効なら HTTP/1.1
- 価格クラスは、上の 3 つのどれでもない値なら `PriceClass_100`
- ディストリビューションのコメントは `{サービス名} Service Distribution ({env})`
- construct ID は、OAC が `FunctionUrlOac`、Lambda@Edge が `BodyHashEdgeFunction`、証明書が `Certificate`、レスポンスヘッダーポリシーが `SecurityHeadersPolicy`、ALIAS レコードが `AliasRecord`
- タグは `Application` が `nagiyu`、`Service` がサービス名、`Environment` が環境名 (ディストリビューションに付ける)
- 公開するプロパティは `distribution` と、`responseHeadersPolicy` (作ったときだけ)
- 出力 (`CfnOutput`) は `DistributionId`、`DistributionDomainName`、`CustomDomainName`

### dev の ALIAS レコード

`environment` が `dev` のときだけ、ディストリビューション向けの ALIAS を作る ([ALIAS レコード](#alias-レコード))。prod では作らない。

| ドメイン名 | レコード |
|---|---|
| `dev.nagiyu.com` そのもの | ゾーン頂点 |
| `dev.nagiyu.com` の配下 (`x.dev.nagiyu.com`) | ゾーンからの相対名 (`x`) |
| それ以外 | 例外 (`CLOUDFRONT_STACK_BASE_ERROR_MESSAGES.INVALID_DEV_DOMAIN_NAME`)。合成が失敗する |

コメントは `{サービス名} (dev) - alias to CloudFront`。

### Lambda 側の許可

`functionUrl` は文字列で受け取るので、CloudFront が Function URL を呼ぶ許可は、このスタックでは足さない。Lambda のスタックで足す ([Lambda 関数](./lambda-function.md#cloudfront-からの呼び出し権限))。

## Function URL のオリジン (OAC)

`createFunctionUrlOrigin(scope, id, { originAccessControlName, functionUrl })` は、OAC を作り、それを付けたオリジンを返す。戻り値は `{ origin, originAccessControl }`。

| 項目 | 値 |
|---|---|
| OAC の名前 | `originAccessControlName`。`CloudFrontStackBase` は `nagiyu-{サービス名}-lambda-oac-{env}` を渡す |
| OAC の種別 | `lambda` |
| 署名 | 常に行う (`always`、`sigv4`) |
| オリジンのプロトコル | HTTPS のみ (443)、オリジンへの TLS は 1.2 |
| オリジンのドメイン | `functionUrl` から、スキームとパスを除いたホスト |

- ドメインは `Fn.split` と `Fn.select` で取り出す。`functionUrl` が CDK のトークンでも解ける
- `FunctionUrlOrigin.withOriginAccessControl` は使わず、`HttpOrigin` を継承した独自のクラスで OAC の ID を差し込む
- オリジンは 1 つ返す。複数の behavior に渡せば、ディストリビューションのオリジンも 1 つにまとまる

## 本文のハッシュ (Lambda@Edge)

OAC で署名した Function URL は、POST / PUT の本文の SHA256 が `x-amz-content-sha256` に無いと要求を受けない。ブラウザの送信 (フォーム、Server Actions、認証のコールバック) はこのヘッダーを付けないため、CloudFront の署名より前に Lambda@Edge が計算して入れる。

### 関数

`createBodyHashEdgeLambdas(scope, id)` は、関数と実行ロールを作り、behavior の `edgeLambdas` に渡す関連付けを 1 つ返す。

| 項目 | 値 |
|---|---|
| ランタイム | Node.js 22 |
| アーキテクチャ | x86_64 |
| メモリ | 128 MB |
| タイムアウト | 5 秒 |
| ハンドラー | `handler.handler` (`edge-handlers/body-hash`) |
| 関連付け | origin-request、`includeBody: true`、`fn.currentVersion` |
| 実行ロール | `lambda.amazonaws.com` と `edgelambda.amazonaws.com` の両方が引き受ける。AWS 管理ポリシー `service-role/AWSLambdaBasicExecutionRole` を持つ。construct ID は `{id}Role` |

- 関数は CloudFront と同じ `us-east-1` のスタックに作る
- 環境変数と ARM64 は、Lambda@Edge が使えないため使わない
- ハンドラーは `src/cloudfront/edge-handlers/body-hash` のディレクトリごと配る。他のモジュールを import せず、Node の標準のモジュールだけを使う
- コードは、ビルドで JS にした `dist/src/cloudfront/edge-handlers/body-hash` から読む。ts-jest で `src` から動かすときは JS がないが、合成の検査には影響しない

### ハンドラーの振る舞い

| 条件 | 扱い |
|---|---|
| 本文が無く、メソッドが POST / PUT / PATCH でもない | `x-amz-content-sha256` を付けない。ビューアーが付けていたら消す |
| 本文がある、またはメソッドが POST / PUT / PATCH | 本文の SHA256 (hex) を `x-amz-content-sha256` に入れる。本文が空でも入れる |
| 上のうち、本文が切り詰められている (`inputTruncated`) | オリジンへ送らず、その場で 413 を返す |

- メソッドは大文字小文字を区別しない。GET や DELETE でも、本文があればハッシュを付ける
- 本文は、`encoding` が `base64` なら base64 として、それ以外は UTF-8 としてバイト列にしてから計算する
- 413 のレスポンスは `status` が `413`、`statusDescription` が `Payload Too Large`、`Content-Type` が `text/plain; charset=utf-8`。本文は `ERROR_MESSAGES.BODY_TOO_LARGE` (「リクエスト本文が大きすぎます。CloudFront 経由で送れる本文は 1MB までです。」)
- 本文が空の GET などは、切り詰めの検査の前に通すので、`inputTruncated` の値によらず 413 にならない

### 上限

Lambda@Edge が受け取れる本文は 1MB までで、超えると切り詰められる。この関数を付けた behavior を通して送れる本文は 1MB までになる。

## レスポンスヘッダーポリシー

`createResponseHeadersPolicy(scope, id, props)` は、レスポンスヘッダーポリシーを作る。

| props | 内容 |
|---|---|
| `responseHeadersPolicyName` | ポリシー名 (必須) |
| `comment` | コメント (必須) |
| `securityHeaders` | セキュリティヘッダーを付けるか (必須) |
| `noindex` | `X-Robots-Tag` を付けるか (必須) |
| `frameOption` | `X-Frame-Options` の値。`DENY` (既定) か `SAMEORIGIN`。`securityHeaders` が `false` のときは使われない |

`securityHeaders` も `noindex` も `false` で呼ぶと、例外を投げる (`RESPONSE_HEADERS_POLICY_ERROR_MESSAGES.NO_HEADERS_ENABLED`)。中身のないポリシーになるため。

| ヘッダー | 値 | 条件 |
|---|---|---|
| Strict-Transport-Security | `max-age=63072000` (2 年)、サブドメインを含む、preload | `securityHeaders` |
| X-Content-Type-Options | `nosniff` | `securityHeaders` |
| X-Frame-Options | `DENY` か `SAMEORIGIN` | `securityHeaders` |
| X-XSS-Protection | 有効、ブロックモード | `securityHeaders` |
| Referrer-Policy | `strict-origin-when-cross-origin` | `securityHeaders` |
| X-Robots-Tag | `noindex, nofollow` | `noindex` |

- どのヘッダーも、オリジンのヘッダーを上書きする (`override: true`)
- 値は `src/constants/security-headers.ts` の定数 (`HSTS_HEADER`、`CONTENT_TYPE_OPTIONS_HEADER`、`FRAME_OPTIONS_HEADER`、`XSS_PROTECTION_HEADER`、`REFERRER_POLICY_HEADER`、まとめた `SECURITY_HEADERS`) から組み立てる
- `PERMISSIONS_POLICY_HEADER` (camera・microphone・geolocation・payment を `none`) は、定義があるが、ポリシーには使われない。`SECURITY_HEADERS` にも入っていない
- `CloudFrontStackBase` は `frameOption` を渡さないので、常に `DENY` になる。`SAMEORIGIN` にするには、`createResponseHeadersPolicy` を直接呼ぶ

### ポリシーを付けるとき

`CloudFrontStackBase` は、`enableSecurityHeaders` か `noindex` のどちらかが有効なとき、`nagiyu-{サービス名}-security-headers-{env}` を作って default behavior に付ける。どちらも無効ならポリシーを作らない。コメントは `Security headers for {サービス名} service ({env})`。

## ALIAS レコード

`createCloudFrontAliasRecord(scope, id, props)` は、共有のホストゾーンに、CloudFront 向けの ALIAS の A レコードを作って返す。

| props | 内容 |
|---|---|
| `distribution` | 向き先のディストリビューション (必須) |
| `comment` | レコードのコメント (必須) |
| `recordName` | ゾーンルートからの相対名。省略するとゾーン頂点 |
| `zoneName` | ホストゾーンの名前。省略すると SSM から読む |

ホストゾーンは、SSM のパラメータから参照する ([参照名](./references.md))。

| SSM パラメータ | 用途 |
|---|---|
| `ROUTE53_HOSTED_ZONE_ID` | ホストゾーンの ID。常に読む |
| `ROUTE53_HOSTED_ZONE_NAME` | ホストゾーンの名前。`zoneName` を渡したときは読まない |

- ホストゾーンの参照は、`{id}HostedZone` の ID で `scope` に作る。同じ scope に複数のレコードを作っても、ID が重ならない
- prod の DNS レコードは、この部品では作らない。`CloudFrontStackBase` も作らない

## 理由

- オリジンリクエストポリシーは `ALL_VIEWER_EXCEPT_HOST_HEADER` にする。`ALL_VIEWER` だと、ビューアーの Host ヘッダー (カスタムドメイン) がオリジンへ転送される。Lambda の Function URL は自身のドメイン以外の Host を受け付けないので、CloudFront 経由では 403 になる
- Function URL のオリジンは、`FunctionUrlOrigin.withOriginAccessControl` を使わず、ドメインの文字列から作る。`withOriginAccessControl` は `IFunctionUrl` を受け取り、CloudFront のスタックの中で Lambda に許可を足す。Lambda が別のスタックにあり、URL が文字列で渡ってくるときは使えない
- 署名は常に行う (`always`)。Function URL の認証が `AWS_IAM` で、署名のない呼び出しは通らないため
- 本文のハッシュを CloudFront の前段の Lambda@Edge で付ける。ブラウザの送信は `x-amz-content-sha256` を付けないので、署名が通らない
- 切り詰められた本文は、その場で 413 にする。切り詰められた本文から正しいハッシュは作れず、署名が通らないまま不明瞭に失敗するため
- ビューアーが付けた `x-amz-content-sha256` は、本文がないとき消す。署名に使われて、不一致になる
- Lambda@Edge の実行ロールは、Lambda と Lambda@Edge の両方に信頼させる必要がある
- Lambda@Edge の関数のタイムアウトを 5 秒にする。origin-request の上限 (30 秒) に対し、ハッシュの計算だけなので短く切る
- Lambda@Edge の関連付けは、バージョン (`fn.currentVersion`) を指す必要がある
- ヘッダーの値を共通定数から組み立て、サービスごとの差が出ないようにする
- `X-Frame-Options` を `SAMEORIGIN` にできる。同じオリジンの iframe で画面を描くサイトは、`DENY` だと自身のフレームを表示できない
- dev の ALIAS は、ゾーンの外のドメイン名なら合成を失敗させる。誤った Route53 のレコードを作らないため
- ホストゾーンの名前を `zoneName` で渡せる。ゾーン名を別の経路で受け取っているスタックのテンプレートに、使わない SSM パラメータを増やさないため
