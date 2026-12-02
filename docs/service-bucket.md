---
sources:
  - src/storage/service-bucket.ts
sources_hash: 6886de786bda36e984c4059cbb27463e8add963fa7d2e9c75278ef560e14db1e
---

# サービスの S3 バケット

サービスが使う S3 バケットを作る `createServiceBucket(scope, id, props)`。セキュリティの設定を固定し、バケットごとに差が出ないようにする。作った `s3.Bucket` を返す。

## 固定する設定

呼び出し側は上書きできない。props の型 (`ServiceBucketProps`) が、`encryption`・`blockPublicAccess`・`enforceSSL` を受け付けない。

| 項目 | 値 |
|---|---|
| 暗号化 | SSE-S3 (`S3_MANAGED`) |
| パブリックアクセス | すべてブロック (`BLOCK_ALL`) |
| HTTPS 以外のアクセス | 拒否 (`enforceSSL`) |

## 呼び出し側が決めるもの

上の 3 つ以外の S3 のバケットのプロパティ (`s3.BucketProps`) は、そのまま渡す。バケット名、ライフサイクルルール、CORS、バージョニング、削除ポリシー、`autoDeleteObjects` などは、バケットごとに決める。

## 理由

- 暗号化・パブリックアクセスのブロック・HTTPS 限定は、バケットごとに指定を書くと、書き忘れや食い違いが出る。固定すれば、どのバケットも同じ水準になる
