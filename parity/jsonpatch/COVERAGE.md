# jsonpatch — parity coverage

- **Upstream oracle:** `fast-json-patch@3.1.1` (pinned npm release).
- **Go port under test:** `github.com/malcolmston/go/jsonpatch` (repository working tree).
- **Reproduce:** follow the [module README](../../jsonpatch/README.md), then run `node scripts/sync-inrepo-parity.mjs jsonpatch`.

## What is compared

The initial, bounded corpus compares the pinned upstream implementation and the Go port. Reported parity excludes declared deviations; no upstream-wide API coverage is implied.
See [API deviations](../../jsonpatch/API-DEVIATIONS.md) for intentional differences and unsupported behavior.

## Measured symbol coverage

| Upstream symbol | Go symbol | Status | Cases |
| --- | --- | --- | --- |
| `applyOperation` | `ApplyOperation` | differs | `add-object`, `add-overwrites`, `add-null`, `remove-null`, `remove-object`, `replace-object`, `replace-null`, `test-same-object`, `test-null`, `copy-object`, `copy-overwrites`, `move-object`, `move-overwrites`, `move-same`, `object-empty-key`, `object-dash-key`, `add-array`, `append-array`, `add-array-at-end`, `remove-array`, `replace-array`, `move-array-forward`, `move-array-back`, `move-array-append`, `copy-array`, `nested-array-append`, `nested-array-remove`, `root-add`, `root-replace`, `root-remove`, `root-test`, `root-copy`, `copy-root-child`, `root-move`, `escaped-slash`, `escaped-tilde`, `combined-escape`, `strict-escape-deviation`, `strict-array-index` |
| `getValueByPointer` | `GetValueByPointer` | match | `pointer-root`, `pointer-escaped`, `pointer-index`, `pointer-empty`, `pointer-unicode` |
| `applyPatch` | `ApplyPatch` | differs | `empty-patch`, `apply-sequence`, `copy-isolation`, `mutate-object`, `mutate-nested-array`, `root-change-followed-by-add`, `unknown-op`, `missing-path`, `bad-path`, `missing-add-value`, `missing-replace-value`, `missing-test-value`, `missing-from`, `from-not-found`, `missing-object`, `replace-missing`, `test-missing`, `test-different-type`, `test-array-order`, `add-missing-parent`, `array-index-bounds`, `array-index-invalid`, `remove-array-missing`, `failure-index`, `generated-edits-0`, `generated-error-0`, `generated-edits-1`, `generated-error-1`, `generated-edits-2`, `generated-error-2`, `generated-edits-3`, `generated-error-3`, `generated-edits-4`, `generated-error-4`, `generated-edits-5`, `generated-error-5`, `generated-edits-6`, `generated-error-6`, `generated-edits-7`, `generated-error-7`, `generated-edits-8`, `generated-error-8`, `generated-edits-9`, `generated-error-9`, `generated-edits-10`, `generated-error-10`, `generated-edits-11`, `generated-error-11`, `generated-edits-12`, `generated-error-12`, `generated-edits-13`, `generated-error-13`, `generated-edits-14`, `generated-error-14`, `generated-edits-15`, `generated-error-15`, `generated-edits-16`, `generated-error-16`, `generated-edits-17`, `generated-error-17`, `generated-edits-18`, `generated-error-18`, `generated-edits-19`, `generated-error-19` |
| `validate` | `Validate` | match | `validate-good`, `validate-null`, `validate-bad`, `validate-missing`, `validate-structure`, `validate-structure-invalid` |
| `compare` | `Compare` | differs | `compare-equal`, `compare-add`, `compare-remove`, `compare-replace`, `compare-nested`, `compare-array-shorter`, `compare-array-longer`, `compare-array-replace`, `compare-type-change`, `compare-escaped`, `compare-guards`, `compare-key-order-deviation`, `generated-compare-0`, `generated-compare-1`, `generated-compare-2`, `generated-compare-3`, `generated-compare-4`, `generated-compare-5`, `generated-compare-6`, `generated-compare-7`, `generated-compare-8`, `generated-compare-9`, `generated-compare-10`, `generated-compare-11`, `generated-compare-12`, `generated-compare-13`, `generated-compare-14`, `generated-compare-15`, `generated-compare-16`, `generated-compare-17`, `generated-compare-18`, `generated-compare-19` |
