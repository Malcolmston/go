# API scope and deviations

Reference: [Commander.js 14.0.3](https://github.com/tj/commander.js/tree/v14.0.3),
pinned by the parity package lock.

The test score is limited to the committed 78 differential cases. All 78
match; no case was removed or marked as a deviation to obtain this result.
The report's `deviations` field counts skipped/declared differences in the
**measured corpus**, not the features intentionally absent from this initial
Go API.

## Deliberate Go adaptations

- Fluent APIs use exported Go names (such as `NewCommand`, `Option`,
  `Argument`, `Parse`), not JavaScript property names. `Parse` accepts only user
  argument tokens and returns `(*Result, error)`; it does not infer the process
  executable path, script path, or Electron arguments.
- Option and argument values are plain strings, bools, slices or supplied Go
  defaults, exposed through result maps. Omitted optional arguments are nil.
  No implicit typed numeric conversion is performed. Handler signatures receive
  one Go `*Result`, not JavaScript's positional callback parameters.
- Help requests return a typed error with help text rather than writing output
  or taking the process down; errors are never automatically printed or given
  an exit status. Malformed declarations are recorded and returned at parse
  time rather than throwing while declaring the command.
- Every parse uses fresh state. Applications must finish building the command
  tree before sharing it between goroutines. Handler thread safety is the
  caller's responsibility.
- This parser never spawns executable subcommands, shells out, loads scripts,
  reads environment variables, or terminates the process.
- Unknown-option/command suggestions are not implemented; live reference tests
  call `showSuggestionAfterError(false)` to isolate the measured parser and
  exact base error messages.

## Features not yet implemented or comprehensively measured

- Custom parsers/coercion functions, preset values, choices, option conflicts /
  implications, environment variable bindings, config files, priority sources,
  typed JavaScript-style option storage and callback hooks.
- Command aliases, default subcommands, hidden commands, async handlers,
  executable subcommands, event emitters, and version flags.
- Unknown-option allowance, excess-argument allowance, pass-through options,
  positional-option mode, custom help flags, hooks for help formatting and
  terminal-width wrapping, and custom error configuration.
- Parsing uses a single sequential dispatch through the active command tree.
  Parent options keep priority; interactions involving colliding parent/child
  flags, global options consuming a child option's value, or options that
  appear before the subcommand that owns them are not claimed fully compatible.
- Declaration validation is intentionally narrower than JavaScript: short flags
  are one ASCII letter or digit, long flags are alphanumeric/hyphen, and
  duplicate flags within a command or reattaching the same command fail.
- Help formatting is deterministic and covered for short, ordinary descriptions
  but does not reproduce all wrapping, terminal width, styling, Unicode width,
  hidden/alias handling, or localized text.

Future compatibility work should add explicit upstream cases (including
failures) for each new feature rather than assuming the initial parity score
extends to all Commander.js APIs.
