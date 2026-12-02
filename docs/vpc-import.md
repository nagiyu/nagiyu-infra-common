---
sources:
  - src/utils/vpc.ts
sources_hash: 07019553c7b32a48632fd72421f6a638df98b81a58720acd5e3d60939bced3eb
---

# 共有 VPC の取り込み

共有 VPC を、SSM パラメータから取り込む `importSharedVpc(scope, id, environment)`。VPC を作るのではなく、既にある VPC を参照する。

## 振る舞い

| 項目 | 内容 |
|---|---|
| 読む SSM パラメータ | `VPC_ID(environment)` と `PUBLIC_SUBNET_IDS(environment)` ([参照名](./references.md)) |
| サブネット ID | 値をカンマで分割する |
| VPC の参照 | `ec2.Vpc.fromVpcAttributes`。construct ID は `id`、`scope` に作る |
| アベイラビリティゾーン | `us-east-1a` と `us-east-1b` に固定 |
| パブリックサブネット | 上の 2 つに 1 つずつ。分割した ID を、先頭から 1a、1b の順に割り当てる |

- パラメータの値は `valueForStringParameter` で読む。デプロイ時に解決される
- サブネットの ID はデプロイ時にしか決まらないので、`Fn.select` でインデックスを指定して取り出す
- 環境 (dev か prod) で分岐しない。常に 2 サブネットとして扱う
- プライベートサブネットは持たない

### 戻り値

| 項目 | 内容 |
|---|---|
| `vpc` | 取り込んだ VPC (`ec2.IVpc`) |
| `publicSubnetIds` | `Fn.split` で分割したサブネット ID の一覧 (トークン) |

## 理由

- 環境で分岐せず、常に 2 サブネットとして取り込む。共有 VPC は dev も prod も `us-east-1a` と `us-east-1b` に 1 つずつパブリックサブネットを持つ。環境ごとに AZ の数を変えると、何 AZ を使うかが取り込み側の書き方に散らばる。AZ を絞りたいときは、各リソースに渡すサブネットの側で選ぶ
- 名前の定義は `SSM_PARAMETERS` に 1 つだけあり、VPC を作るスタックと、この関数が同じ定義を使う ([参照名](./references.md))
