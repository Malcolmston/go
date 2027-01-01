# reactcli

[![Go Test](https://github.com/Malcolmston/reactcli/actions/workflows/go-test.yml/badge.svg)](https://github.com/Malcolmston/reactcli/actions/workflows/go-test.yml)
[![Docs](https://img.shields.io/badge/docs-Vercel-2f9bff)](https://go-malcolms-projects-18e573c3.vercel.app/lib/reactcli)
[![Release](https://img.shields.io/github/v/release/Malcolmston/reactcli?sort=semver)](https://github.com/Malcolmston/reactcli/releases)

The `reactcli` command — the toolchain for
[`goported.com/react`](https://github.com/Malcolmston/react), React 19's programming model in Go.

```sh
go install goported.com/reactcli@v0.2.0
reactcli --help
```

Go installs the executable as `reactcli`. It is a **separate module** from the library on
purpose: the library is standard-library-only and stays that way, while the CLI
is free to depend on [cobra](https://github.com/spf13/cobra) and
[chalk](https://github.com/Malcolmston/chalk).

## What it does

```sh
reactcli new blog          # scaffold a project
reactcli add tailwind      # wire in ecosystem tooling
reactcli dev               # rebuild and reload on save
reactcli build             # render to static HTML
reactcli preview           # serve an existing build on localhost:4173
reactcli doctor            # find react mistakes the compiler cannot catch
reactcli gen component Card --prop title:string --state
```

## The CLI does not own your project

A react project is an ordinary Go module with a `main` package that renders your
tree and writes HTML. The CLI runs that program; it never loads your code as a
plugin.

```sh
go run . -out dist      # exactly what `reactcli build` does
```

So a compile error or a panic in a component is reported by the Go toolchain,
with a real file and line and no wrapper layer in between. And a project whose
author uninstalls the CLI still builds.

## Integrations, without Node

`reactcli add tailwind` installs the **Tailwind standalone binary** — one
self-contained executable — into `.react/bin` and records the resolved version
in `react.json`. There is no `package.json`, no `node_modules`, and no
required build-time JavaScript runtime. The optional client-component bridge runs React in the browser.

Two properties worth knowing:

- **Versions are pinned, not resolved.** `latest` is resolved exactly once, at
  install time, and the concrete version is written to the manifest. `react
  install` restores that version on another machine. A toolchain that quietly
  upgrades itself between machines is a toolchain that produces different output
  on each.
- **Downloads are checksum-verified.** The release's `sha256sums.txt` is fetched
  and the digest checked before the file is moved into place, so a partial or
  tampered binary never reaches the path a build will execute. If a release
  publishes no checksum, the CLI says so out loud rather than skipping
  verification silently.

Tailwind finds class names in Go source the same way it finds them in JSX: it
scans for candidate substrings rather than parsing a language, so class names in
`react.Props{"className": "flex gap-2"}` are picked up normally. The generated
`styles/app.css` carries an `@source "./**/*.go"` directive to point it at Go
files. The JSX caveat carries over too — a name assembled at runtime
(`"bg-" + colour`) is invisible to the scanner.

Only tools that publish a standalone binary can be wired up this way. That is a
real limit, and `reactcli add --list` shows what is actually available rather than
implying the whole npm ecosystem is one command away.

## `reactcli doctor`

The reason the CLI is worth having. Every check is for code that **compiles
cleanly and then misbehaves**:

| Check | What it catches |
| ----- | --------------- |
| `conditional-hook` | A hook behind an `if`, loop or `switch`, after a conditional return, or on the right of a short-circuit expression (including explicit generic hook calls). Hook state is matched by call order, so a hook that doesn't run every render hands every later hook the wrong slot. |
| `hook-in-closure` | A hook inside an effect body, callback or goroutine, where no component owns it. |
| `unconverted-component` | A function with a component's signature declared as a plain `func`. Dispatch is by named type, so it renders as **nothing at all** — no error, just a missing subtree. |
| `missing-key` | An element built in a loop with no `key`. Keyless siblings are matched by position, so inserting at the front moves every item's state onto its neighbour. |

`react.Use` is deliberately exempt from the hook-order checks: React 19's
`use()` is defined to be callable conditionally and in loops, and this port
honours that by never giving it a hook slot.

Analysis is syntactic — `go/parser`, no type checking — which keeps it instant
and dependency-free at the cost of reasoning about names rather than types.
`missing-key` is a warning rather than an error for exactly that reason: it can
only see literal props maps.

It exits non-zero on any error-level finding, so it drops into CI as is.
`--strict` fails on warnings too.

## `reactcli dev`

Watches the project, rebuilds on save, and serves the output. Open pages update
through a server-sent events stream injected into HTML **responses** —
nothing is written into your source, and the build output on disk stays byte-for-byte
what `reactcli build` produces.

Saves are debounced: one editor save commonly produces several filesystem
events, and format-on-save can touch a whole package at once. New source directories
are watched recursively, and changes to Go module/workspace manifests trigger a
rebuild. Generated RSC bridge files and output directories do not trigger builds.

If only the contents of existing built CSS files change, linked same-origin
stylesheets are replaced in place without resetting the document or client state.
Other output changes, missing stylesheet links (including changed unlinked
imports), or a failed stylesheet load fall back to a full page reload. This is
CSS hot replacement, **not** React Fast Refresh or a guarantee of preserving
component state across Go/JavaScript edits.

A failed build leaves the last good page visible with an overlay containing the
actual build error. If the first build fails, a small waiting page connects to
the same event stream and recovers on the next successful build. Changes made
while a build is running are queued for a follow-up build, and missed update
events request a conservative reload.

Optional browser smoke test (requires a local Playwright installation and a
Chrome/Chromium executable):

```sh
go build -o /tmp/reactcli-dev-test .
PLAYWRIGHT_PACKAGE=/path/to/node_modules/@playwright/test \
CHROME_EXECUTABLE=/path/to/chrome \
node internal/cli/testdata/dev_browser_smoke.cjs /tmp/reactcli-dev-test
```

## `reactcli preview`

Serve the existing build without running Go, regenerating assets, or injecting
live reload. Run `reactcli build` first. The default address is localhost:4173;
use `--host` and `--port` to change it.

## `react.json`

```json
{
  "name": "blog",
  "entry": ".",
  "out": "dist",
  "static": "public",
  "integrations": {
    "tailwind": {
      "version": "v4.1.5",
      "input": "styles/app.css",
      "output": "dist/assets/app.css"
    }
  }
}
```

Deliberately small. Everything derivable from the Go toolchain — the module
path, the dependency set, the Go version — is absent, because duplicating
`go.mod` into a second file is how the two drift apart. Unknown keys are an
error, not a silent no-op: a config typo that does nothing is far more expensive
to find than one that fails immediately.

## Generated code

`reactcli add` owns exactly one file inside your project, `app/integrations.go`,
and rewrites it **wholesale** from the manifest rather than patching your
sources. Adding or removing an integration therefore cannot mangle hand-written
code, and the file's contents are always exactly a function of `react.json`.

## Status

`0.1.1`. Known gaps:

- `reactcli new` writes a `go.mod` requiring React v0.1.0 by default.
  A local checkout is not needed; use `--react-version` to select another tag.
- Only the Tailwind integration exists so far.
- Live reload is a full page reload, not React Fast Refresh; it does not preserve client
  state across source edits.
- The RSC compiler transforms local JS/MJS/JSX/TS/TSX sources with embedded
  esbuild (no Node installation required). It emits one browser ES module per
  source, keeps module IDs stable, and rewrites local imports to emitted paths.
  Bare imports must be available in the browser import map; the React runtime
  still comes from an external ESM host. React, React DOM and the Flight
  decoder are pinned together at 19.2.9; rebuild existing RSC sites with the
  updated CLI and redeploy their generated output to apply this runtime update.
  npm dependency bundling, TypeScript type-checking, CSS imports, and Fast
  Refresh are not implemented.
- The download path has not been exercised against the live GitHub API in
  automated tests; the checksum and pinning logic is unit-reviewed, not
  integration-tested.

## Transactional builds and project paths

Builds render, copy static assets and run integrations in a private staging
folder before publishing the complete output. A failed or cancelled build
leaves the previous successful output untouched; stale generated files disappear
after successful builds. The `-out` path received by a site's Go renderer may
therefore be a temporary directory. `--clean` also keeps the last good build until
the new one succeeds. Previously unmarked output directories are retained in
`.react/previous-build-*/output` rather than silently deleted (inspect and remove
old backups when no longer needed); unmarked source trees are refused.

Manifest filesystem paths must stay within the project, avoid symlinks and
keep source and static/client directories separate from output. Integration
outputs must be under the output directory. Static assets must be regular files.
Two builds cannot publish concurrently. The preview server serves configured
regular Flight payload files as `text/x-component`.
