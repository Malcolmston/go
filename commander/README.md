# Commander for Go

A small, standard-library-only command-line parser inspired by
[Commander.js](https://github.com/tj/commander.js), with fluent command
definitions and reproducible behavioral comparisons against
`commander@14.0.3`.

> **Initial implementation.** The committed live parity report covers 78
> checked cases (78 matching, 0 mismatching) across a deliberately bounded
> subset. This is not a claim of full Commander.js compatibility.

## Installation

Install the initial standalone release:

```sh
go get goported.com/commander@v0.2.0
```

Requires Go 1.24.7 or newer. No third-party Go modules are required.

## Usage

```go
package main

import (
    "errors"
    "fmt"
    "os"

    "goported.com/commander"
)

func main() {
    program := commander.NewCommand("tool").
        Description("A small command-line tool").
        Option("-v, --verbose", "Verbose logging")

    program.Command("build <project>").
        Description("Build a project").
        Option("-o, --output <directory>", "Output directory", "dist").
        Action(func(result *commander.Result) error {
            fmt.Printf("building %s to %s (verbose=%v)\n",
                result.ProcessedArguments[0],
                result.Opts()["output"],
                result.OptsWithGlobals()["verbose"])
            return nil
        })

    _, err := program.Parse(os.Args[1:])
    if err == nil {
        return
    }

    // A caller owns output routing and exit status. The library never exits.
    var parseError *commander.ParseError
    if errors.As(err, &parseError) && parseError.Output != "" {
        fmt.Print(parseError.Output)
        return
    }
    fmt.Fprintln(os.Stderr, err)
    os.Exit(1)
}
```

## Implemented API

| API | Description |
|---|---|
| `NewCommand(name ...string)` | Build a command definition |
| `Name(name)`, `Description(text)` | Set name and help description |
| `Option(flags, description, default...)` | Register booleans, negations, required/optional values, or variadics |
| `RequiredOption(flags, description, default...)` | Require an option value; an explicit default satisfies the requirement |
| `Argument(spec, description, default...)` | Required, optional, and variadic positional arguments |
| `Command(spec)`, `AddCommand(child)` | Define nested subcommands |
| `Action(func(*Result) error)` | Run a handler after successful parsing |
| `Parse([]string)` | Parse user arguments (exclude executable name) |
| `HelpInformation()` | Get the generated help string |
| `ConfigError()` | Inspect the first malformed definition |

Examples of option declarations:

- `"-v, --verbose"` (boolean; absent unless specified or explicitly defaulted).
- `"--no-color"` (negated boolean).
- `"-p, --port <number>"` (required string value; the label does not auto-convert to a number).
- `"--output [file]"` (optional value, or boolean true when bare).
- `"--tags <tag...>"` (variadic values).

Short clusters (`-abc`), attached values (`-p80`), long equals syntax
(`--port=80`), and the end-of-options marker (`--`) are supported.

The `Result` returned by `Parse` exposes the selected `CommandPath`, its
`Options`, inherited `GlobalOptions`, each command's `OptionsByCommand`,
raw positional `Arguments`, and structured `ProcessedArguments` (strings,
nil for omitted optional arguments, or slices for variadic arguments).
`Opts()` and `OptsWithGlobals()` return copies. Build definitions before
parsing; the parser allocates fresh state per invocation.

Parsing errors and help requests are returned as `*ParseError` with
`Code`, `Message` and optional help `Output`. Parse errors never call an
action; a handler's own error is propagated unchanged.

## Test and measure against upstream

```sh
# Pure Go tests, including the pinned upstream golden observations:
go test ./...
go test -race ./...
go vet ./...

# Live differential test using the real, pinned upstream npm package:
(cd parity && npm ci --ignore-scripts)
COMMANDER_PARITY=1 COMMANDER_PARITY_REPORT=1 go test -run TestParityLive -count=1 -v
```

Node.js 20+ is required only for live parity. The committed
[`parity/cases.json`](parity/cases.json) is sent to both implementations.
[`parity/upstream.mjs`](parity/upstream.mjs) calls the actual npm package.
[`parity/upstream.json`](parity/upstream.json) stores results from that package
for offline testing. The live run also verifies that the committed results
still match the pinned dependency; the Go tests compare values, errors and
help strings. [`parity.json`](parity.json) is generated from that comparison,
not a manually entered score.

To intentionally change the corpus after adding new behaviors, regenerate the
recorded observations with `cd parity && node upstream.mjs > upstream.json`,
review the actual reference output and rerun the live test.

See [API-DEVIATIONS.md](API-DEVIATIONS.md) for scope and compatibility limits.
This independent reimplementation is MIT-licensed and is not affiliated with
or endorsed by the upstream Commander.js project.


## Go collection

This library is part of [Malcolmston/go](https://github.com/Malcolmston/go). The standalone import path supersedes the initial aggregator-only module path. The initial test corpus is scoped, not full upstream conformance.
