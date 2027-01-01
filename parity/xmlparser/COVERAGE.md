# xmlparser — parity coverage

- **Upstream oracle:** `fast-xml-parser@5.12.2` (pinned npm release).
- **Go port under test:** `github.com/malcolmston/go/xmlparser` (repository working tree).
- **Reproduce:** follow the [module README](../../xmlparser/README.md), then run `node scripts/sync-inrepo-parity.mjs xmlparser`.

## What is compared

The initial, bounded corpus compares the pinned upstream implementation and the Go port. Reported parity excludes declared deviations; no upstream-wide API coverage is implied.
See [API deviations](../../xmlparser/API-DEVIATIONS.md) for intentional differences and unsupported behavior.

## Measured symbol coverage

| Upstream symbol | Go symbol | Status | Cases |
| --- | --- | --- | --- |
| `XMLParser.parse` | `Parser.Parse` | differs | `parse-leaf-string`, `parse-integer`, `parse-negative-floating-point`, `parse-exponent`, `parse-leading-zero`, `parse-hexadecimal`, `parse-booleans`, `parse-case-sensitive-boolean`, `parse-empty-element`, `parse-repeated-siblings`, `parse-nested-elements`, `parse-ignored-attributes`, `parse-included-attributes`, `parse-parse-attributes`, `parse-attribute-group`, `parse-custom-attribute-prefix`, `parse-custom-text-node`, `parse-always-text-node`, `parse-trimmed-text`, `parse-untrimmed-text`, `parse-untrimmed-attributes`, `parse-unparsed-scalar`, `parse-mixed-content`, `parse-mixed-numeric-content`, `parse-standard-entities`, `parse-cdata-text`, `parse-cdata-scalar`, `parse-comments-ignored`, `parse-declaration`, `parse-declaration-attributes`, `parse-declaration-ignored`, `parse-processing-instruction-ignored`, `parse-processing-instruction-represented`, `parse-namespace-prefixes-retained`, `parse-namespace-prefix-removed`, `parse-ordered-sibling-sequence`, `parse-ordered-mixed-content`, `parse-ordered-declaration`, `parse-ordered-empty`, `parse-ordered-cdata-and-text`, `parse-utf-8-text`, `parse-mismatched-parse-failure`, `parse-unclosed-parse-failure`, `parse-duplicate-attribute-parse-failure`, `parse-numeric-character-references-decoded`, `parse-multiple-roots-rejected`, `parse-doctype-rejected`, `parse-processing-instructions-do-not-retain-pseudo-attributes` |
| `XMLBuilder.build` | `Builder.Build` | differs | `build-leaf-element`, `build-boolean-and-number`, `build-null-and-empty`, `build-empty-suppression`, `build-repeated-elements`, `build-escape-text`, `build-attribute-values`, `build-grouped-attrs-with-raw-names`, `build-custom-text-name`, `build-format-nested`, `build-format-array`, `build-custom-indentation`, `build-ordered-mixed`, `build-ordered-empty`, `build-ordered-siblings`, `build-declaration`, `build-prefixed-grouped-attributes-normalized`, `build-unordered-object-uses-deterministic-sorted-keys`, `build-invalid-names-rejected` |
| `XMLValidator.validate` | `Validate` | match | `validate-well-formed`, `validate-declaration-valid`, `validate-mismatched-end-tag`, `validate-unclosed-element`, `validate-unexpected-close`, `validate-duplicate-attribute`, `validate-unterminated-attribute`, `validate-text-before-root`, `validate-empty-document`, `validate-quoted-entity`, `validate-multibyte-document` |
