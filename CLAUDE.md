# CLAUDE.md

## 運用ルール

運用ルール・skill・agent・docs は [nagiyu-platform](https://github.com/nagiyu/nagiyu-platform) にある。
このリポジトリだけでセッションが始まったら、nagiyu-platform を add_repo で足して、その CLAUDE.md を読むこと。

## このリポジトリ固有のこと

- `@nagiyu/infra-common` を出す。中身は nagiyu-platform の `infra/common` から移したもの
- SSM パラメータ名・シークレット名・リソースの命名などの値は、nagiyu の土台との約束になっている。ここで変えると、土台や、このパッケージを使う側とずれる
- Lambda@Edge のコードは `src/cloudfront/edge-handlers/body-hash` から `dist/src` に出して配る。`files` や出力先を変えたら `npm run check:package` で確かめる
- `docs/` の文書は frontmatter の `sources` に出典を持つが、nagiyu-platform のような `sources_hash` の検査はない。`sources` に含まれるコードを変えたら、文書の本文が今のコードと合っているかを自分で確かめる
