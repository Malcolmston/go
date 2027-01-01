# zod — parity coverage

- **Upstream oracle:** `zod@4.6.7` (pinned npm release).
- **Go port under test:** `github.com/malcolmston/go/zod` (repository working tree).
- **Reproduce:** follow the [module README](../../zod/README.md), then run `node scripts/sync-inrepo-parity.mjs zod`.

## What is compared

The initial, bounded corpus compares the pinned upstream implementation and the Go port. Reported parity excludes declared deviations; no upstream-wide API coverage is implied.
See [API deviations](../../zod/API-DEVIATIONS.md) for intentional differences and unsupported behavior.

## Measured symbol coverage

| Upstream symbol | Go symbol | Status | Cases |
| --- | --- | --- | --- |
| `schema.safeParse` | `Schema.SafeParse` | match | `string-01`, `string-02`, `string-03`, `string-04`, `string-05`, `string-06`, `string-07`, `number-01`, `number-02`, `number-03`, `number-04`, `number-05`, `number-06`, `number-07`, `bool-01`, `bool-02`, `bool-03`, `bool-04`, `bool-05`, `stringLimits-01`, `stringLimits-02`, `stringLimits-03`, `stringLimits-04`, `stringLimits-05`, `codepoints-01`, `codepoints-02`, `codepoints-03`, `codepoints-04`, `email-01`, `email-02`, `email-03`, `email-04`, `email-05`, `email-06`, `email-07`, `regex-01`, `regex-02`, `regex-03`, `regex-04`, `regex-05`, `normalized-01`, `normalized-02`, `normalized-03`, `normalized-04`, `uppercase-01`, `uppercase-02`, `uppercase-03`, `integer-01`, `integer-02`, `integer-03`, `integer-04`, `integer-05`, `integer-06`, `positive-01`, `positive-02`, `positive-03`, `positive-04`, `bounded-01`, `bounded-02`, `bounded-03`, `bounded-04`, `bounded-05`, `enum-01`, `enum-02`, `enum-03`, `enum-04`, `enum-05`, `literal-01`, `literal-02`, `literal-03`, `literal-04`, `literal-05`, `null-01`, `null-02`, `null-03`, `null-04`, `stringArray-01`, `stringArray-02`, `stringArray-03`, `stringArray-04`, `stringArray-05`, `stringArray-06`, `object-01`, `object-02`, `object-03`, `object-04`, `object-05`, `object-06`, `strict-01`, `strict-02`, `strict-03`, `strict-04`, `loose-01`, `loose-02`, `loose-03`, `optional-01`, `optional-02`, `optional-03`, `nullable-01`, `nullable-02`, `nullable-03`, `nullish-01`, `nullish-02`, `nullish-03`, `defaults-01`, `defaults-02`, `defaults-03`, `defaults-04`, `optionalDefault-01`, `optionalDefault-02`, `optionalDefault-03`, `nested-01`, `nested-02`, `nested-03`, `nested-04`, `union-01`, `union-02`, `union-03`, `union-04`, `union-05`, `partial-01`, `partial-02`, `partial-03`, `partial-04`, `extended-01`, `extended-02`, `extended-03`, `any-01`, `any-02`, `any-03`, `any-04`, `any-05`, `any-06`, `refine-01`, `refine-02`, `refine-03`, `refine-04`, `codepoints-05`, `codepoints-06`, `codepoints-07`, `multipleChecks-01`, `multipleChecks-02`, `multipleChecks-03`, `multipleChecks-04`, `multipleChecks-05`, `multipleChecks-06`, `multipleChecks-07` |
