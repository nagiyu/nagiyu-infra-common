# CLAUDE.md

## 運用ルール

運用ルール・skill・agent・docs は [nagiyu-platform](https://github.com/nagiyu/nagiyu-platform) にある。
このリポジトリだけでセッションが始まったら、nagiyu-platform を add_repo で足して、その CLAUDE.md を読むこと。

## このリポジトリ固有のこと

- `@nagiyu/infra-common` を出す。中身は nagiyu-platform の `infra/common` から移したもの
- SSM パラメータ名・シークレット名・リソースの命名などの値は、nagiyu の土台との約束になっている。ここで変えると、土台や、このパッケージを使う側とずれる
- Lambda@Edge のコードは `src/cloudfront/edge-handlers/body-hash` から `dist/src` に出して配る。`files` や出力先を変えたら `npm run check:package` で確かめる
- `docs/` の文書は frontmatter の `sources` に出典を持ち、`sources_hash` で出典のコードに追従しているかを PR で検査する (`.github/workflows/docs-sources.yml`)。出典のコードを変えたら、文書の本文が今のコードと合っているかを確かめ、push の前に手元でハッシュを計算して `sources_hash` に書く。計算の仕方は nagiyu-workflows の README の「sources_hash の更新」にある。PR のコメントに出る値は、検査が落ちたときの確かめに使うもので、写すために push しない
