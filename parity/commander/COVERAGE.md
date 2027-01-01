# commander — parity coverage

- **Upstream oracle:** `commander@14.0.3` (pinned npm release).
- **Go port under test:** `github.com/malcolmston/go/commander` (repository working tree).
- **Reproduce:** follow the [module README](../../commander/README.md), then run `node scripts/sync-inrepo-parity.mjs commander`.

## What is compared

The initial, bounded corpus compares the pinned upstream implementation and the Go port. Reported parity excludes declared deviations; no upstream-wide API coverage is implied.
See [API deviations](../../commander/API-DEVIATIONS.md) for intentional differences and unsupported behavior.

## Measured symbol coverage

| Upstream symbol | Go symbol | Status | Cases |
| --- | --- | --- | --- |
| `Command.parse` | `Command.Parse` | match | `default-options`, `long-bool`, `short-bool`, `short-cluster`, `short-attached`, `short-equal-literal`, `short-combined-attached`, `long-equal`, `long-empty`, `required-value-separate`, `required-value-looking-like-option`, `required-value-end-marker`, `optional-no-value`, `optional-value`, `optional-attached`, `optional-followed-by-flag`, `optional-negative-value`, `optional-flagged-negative`, `optional-single-dash`, `negated-option`, `camel-case-key`, `repeated-option`, `mixed-positionals`, `negative-number-operand`, `end-of-options`, `unknown-long`, `unknown-short`, `unknown-cluster-member`, `invalid-boolean-equal`, `missing-option-argument`, `missing-required-option`, `missing-required-argument`, `mandatory-valid`, `mandatory-default`, `mandatory-optional-value`, `variadic-options`, `variadic-repeat`, `variadic-attached`, `variadic-dash`, `variadic-missing`, `variadic-negative`, `variadic-optional-empty`, `variadic-optional`, `variadic-default`, `variadic-default-overwritten`, `positional-default`, `positional-override`, `positional-missing`, `positional-excess`, `variadic-argument`, `variadic-argument-missing`, `positive-first-default`, `positive-first-negative`, `positive-first-positive`, `negative-first-default`, `negative-first-repeat`, `subcommand-options`, `subcommand-globals-before`, `subcommand-globals-after`, `nested-command-globals`, `nested-command-global-option-before`, `subcommand-missing-argument`, `subcommand-excess-argument`, `unknown-command`, `unknown-child-option`, `subcommand-required-root`, `subcommand-required-root-present`, `root-with-action`, `root-with-action-subcommand`, `short-digit-declared`, `short-only-option`, `help-option`, `help-root`, `help-subcommand`, `help-empty-command-tree`, `help-command`, `help-root-with-action`, `help-positionals` |
