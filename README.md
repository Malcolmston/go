<div align="center">

# malcolmston/go

**The Node.js — and Python, Java, Ruby, Rust, Elixir and C — ecosystems, rebuilt in Go.**

106 standalone Go libraries and tools that recreate building blocks of other
ecosystems, with **104 top-level and 36 nested parity harnesses** measuring
implemented behavior against real upstream releases.

[![Library Tests](https://github.com/malcolmston/go/actions/workflows/library-tests.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/library-tests.yml)
[![Go Workspace](https://github.com/malcolmston/go/actions/workflows/go-workspace.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/go-workspace.yml)
[![Cross-compile](https://github.com/malcolmston/go/actions/workflows/cross-compile.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/cross-compile.yml)
[![Web Unit](https://github.com/malcolmston/go/actions/workflows/web-unit.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/web-unit.yml)
[![Web E2E](https://github.com/malcolmston/go/actions/workflows/web-e2e.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/web-e2e.yml)
[![Vercel](https://github.com/malcolmston/go/actions/workflows/vercel.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/vercel.yml)
[![Live parity](https://github.com/malcolmston/go/actions/workflows/live-parity.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/live-parity.yml)
[![Playground image](https://github.com/malcolmston/go/actions/workflows/playground-image.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/playground-image.yml)

[![Release](https://img.shields.io/github/v/tag/malcolmston/go?sort=semver&label=release)](https://github.com/malcolmston/go/releases)
[![Libraries](https://img.shields.io/badge/libraries-106-blue)](#the-libraries)
[![Runnable examples](https://img.shields.io/badge/runnable%20examples-106-blue)](#examples)
[![Parity harnesses](https://img.shields.io/badge/parity%20harnesses-140-blue)](#measured-parity)
[![License: MIT](https://img.shields.io/github/license/malcolmston/go)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Docs](https://img.shields.io/badge/docs-vercel-2f9bff)](https://go-malcolms-projects-18e573c3.vercel.app)

**[Website & full API docs →](https://go-malcolms-projects-18e573c3.vercel.app)**

</div>

---

## What this is

Each library here is an independent, from-scratch Go module that reproduces the
API of a well-known library from another language: `express` for
`expressjs/express`, `algebra` for `sympy`, `jq` for `jqlang/jq`, and many more.
They are ordinary Go modules — `go get` one and use it; you do not need this
repo. The collection stores only pinned Git links to the 106 standalone
repositories through [`.gitmodules`](.gitmodules), not duplicate library source
directories. Its own code is the documentation site, examples, parity harnesses,
and shared tooling.

What makes the collection unusual is the second half of it. Most ports are
paired with a **parity harness** that installs the *real* upstream library,
starts it in its own runtime, feeds it and the Go port the same cases, and
compares both answers — and both failures, because returning a value where
upstream throws is a gap too. The score in every table below is that
comparison's output, read straight out of a committed `parity.json`. Nothing
here is hand-asserted.

| | |
| --- | --- |
| **Libraries** | 106 standalone Go modules — 106 Git submodules, no embedded library source trees |
| **Documentation & examples** | 106 library pages, 106 API references, 106 independently runnable examples |
| **Top-level parity harnesses** | 104, each pinned to a named upstream release |
| **Nested parity harnesses** | 36, measuring subpackages that port a *different* upstream |
| **Cases compared, recorded reports** | 22,049 of 22,469 checked-in cases across 140 harnesses |
| **Next 50 expansion** | 50 published and integrated; 3,799 matching, 7 declared deviations, 0 mismatches in 3,806 scoped live cases |
| **Recent ten ports** | 801 matching comparisons, 14 documented deviations, 0 observed mismatches across 815 cases |
| **Dependencies** | mostly Go standard library; individual module dependencies are recorded in their go.mod files |

---

## Quick start

Use one library. This is the normal case, and this repo is not involved:

```sh
go get github.com/malcolmston/express
go get github.com/malcolmston/algebra
go get github.com/malcolmston/socketio   # note: no dot — see the naming note below
```

```go
import (
	"github.com/malcolmston/express"
	"github.com/malcolmston/express/middleware/cors"
)

app := express.New()
app.Use(cors.New(cors.Options{AllowedOrigins: []string{"https://app.example.com"}}))
app.Get("/hello", func(req *express.Request, res *express.Response, next express.Next) {
	res.JSON(map[string]string{"hello": "world"})
})
http.ListenAndServe(":3000", app)
```

Clone the whole collection, submodules and all:

```sh
git clone https://github.com/malcolmston/go
cd go
# Top-level libraries only; their nested web/vendor/go points back here.
git submodule update --init
# React CLI is a nested submodule; initialize it explicitly, not recursively.
git -C react submodule update --init -- reactcli
```

> **Naming.** Standalone libraries generally use `github.com/malcolmston/<name>`.
> All fourteen recent ports use standalone module paths (tagged `v0.1.0`),
> as do D3, React and React CLI. Update old nested imports to the published
> standalone path. The `socket.io/` directory is
> **`github.com/malcolmston/socketio`**, because a module path cannot carry the
> dot. `go.mod` is always the authority.

---

## The libraries

Grouped by the ecosystem they port from. Each row links to the library, names
its upstream, and carries its released tag, its pkg.go.dev reference, its CI
status and its license.

### Node.js & npm (85)

| Library | Ports | |
| --- | --- | --- |
| [`turndown`](turndown) | **mixmark-io/turndown** — Convert selected HTML elements into Markdown | [![release](https://img.shields.io/github/v/tag/malcolmston/turndown?sort=semver&label=)](https://github.com/malcolmston/turndown/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/turndown.svg)](https://pkg.go.dev/github.com/malcolmston/turndown) [![ci](https://github.com/malcolmston/turndown/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/turndown/actions/workflows/go-test.yml) |
| [`csstree`](csstree) | **csstree/csstree** — Parse and generate supported CSS syntax | [![release](https://img.shields.io/github/v/tag/malcolmston/csstree?sort=semver&label=)](https://github.com/malcolmston/csstree/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/csstree.svg)](https://pkg.go.dev/github.com/malcolmston/csstree) [![ci](https://github.com/malcolmston/csstree/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/csstree/actions/workflows/parity.yml) |
| [`jszip`](jszip) | **Stuk/jszip** — Create and read ZIP archives | [![release](https://img.shields.io/github/v/tag/malcolmston/jszip?sort=semver&label=)](https://github.com/malcolmston/jszip/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/jszip.svg)](https://pkg.go.dev/github.com/malcolmston/jszip) [![ci](https://github.com/malcolmston/jszip/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/jszip/actions/workflows/parity.yml) |
| [`tar`](tar) | **isaacs/node-tar** — Create and read TAR archives | [![release](https://img.shields.io/github/v/tag/malcolmston/tar?sort=semver&label=)](https://github.com/malcolmston/tar/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/tar.svg)](https://pkg.go.dev/github.com/malcolmston/tar) [![ci](https://github.com/malcolmston/tar/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/tar/actions/workflows/parity.yml) |
| [`micromatch`](micromatch) | **micromatch/micromatch** — Match and filter pathname strings with glob patterns | [![release](https://img.shields.io/github/v/tag/malcolmston/micromatch?sort=semver&label=)](https://github.com/malcolmston/micromatch/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/micromatch.svg)](https://pkg.go.dev/github.com/malcolmston/micromatch) [![ci](https://github.com/malcolmston/micromatch/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/micromatch/actions/workflows/parity.yml) |
| [`glob`](glob) | **isaacs/node-glob** — Find files matching glob patterns | [![release](https://img.shields.io/github/v/tag/malcolmston/glob?sort=semver&label=)](https://github.com/malcolmston/glob/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/glob.svg)](https://pkg.go.dev/github.com/malcolmston/glob) [![ci](https://github.com/malcolmston/glob/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/glob/actions/workflows/parity.yml) |
| [`luxon`](luxon) | **moment/luxon** — Date and time arithmetic and formatting | [![release](https://img.shields.io/github/v/tag/malcolmston/luxon?sort=semver&label=)](https://github.com/malcolmston/luxon/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/luxon.svg)](https://pkg.go.dev/github.com/malcolmston/luxon) [![ci](https://github.com/malcolmston/luxon/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/luxon/actions/workflows/go-test.yml) |
| [`datefns`](datefns) | **date-fns/date-fns** — Date arithmetic and calendar utilities | [![release](https://img.shields.io/github/v/tag/malcolmston/datefns?sort=semver&label=)](https://github.com/malcolmston/datefns/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/datefns.svg)](https://pkg.go.dev/github.com/malcolmston/datefns) [![ci](https://github.com/malcolmston/datefns/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/datefns/actions/workflows/go-test.yml) |
| [`dayjs`](dayjs) | **iamkun/dayjs** — Date parsing, arithmetic and formatting | [![release](https://img.shields.io/github/v/tag/malcolmston/dayjs?sort=semver&label=)](https://github.com/malcolmston/dayjs/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/dayjs.svg)](https://pkg.go.dev/github.com/malcolmston/dayjs) [![ci](https://github.com/malcolmston/dayjs/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/dayjs/actions/workflows/go-test.yml) |
| [`cronparser`](cronparser) | **harrisiirak/cron-parser** — Parse cron schedules and calculate occurrences | [![release](https://img.shields.io/github/v/tag/malcolmston/cronparser?sort=semver&label=)](https://github.com/malcolmston/cronparser/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/cronparser.svg)](https://pkg.go.dev/github.com/malcolmston/cronparser) [![ci](https://github.com/malcolmston/cronparser/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/cronparser/actions/workflows/go-test.yml) |
| [`icaljs`](icaljs) | **kewisch/ical.js** — Parse and serialize calendar data | [![release](https://img.shields.io/github/v/tag/malcolmston/icaljs?sort=semver&label=)](https://github.com/malcolmston/icaljs/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/icaljs.svg)](https://pkg.go.dev/github.com/malcolmston/icaljs) [![ci](https://github.com/malcolmston/icaljs/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/icaljs/actions/workflows/go-test.yml) |
| [`mustache`](mustache) | **janl/mustache.js** — Logic-light text templates | [![release](https://img.shields.io/github/v/tag/malcolmston/mustache?sort=semver&label=)](https://github.com/malcolmston/mustache/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/mustache.svg)](https://pkg.go.dev/github.com/malcolmston/mustache) [![ci](https://github.com/malcolmston/mustache/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/mustache/actions/workflows/go-test.yml) |
| [`ejs`](ejs) | **mde/ejs** — Scoped static and interpolated templates | [![release](https://img.shields.io/github/v/tag/malcolmston/ejs?sort=semver&label=)](https://github.com/malcolmston/ejs/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/ejs.svg)](https://pkg.go.dev/github.com/malcolmston/ejs) [![ci](https://github.com/malcolmston/ejs/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/ejs/actions/workflows/go-test.yml) |
| [`fflate`](fflate) | **101arrowz/fflate** — Compress and decompress supported formats | [![release](https://img.shields.io/github/v/tag/malcolmston/fflate?sort=semver&label=)](https://github.com/malcolmston/fflate/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/fflate.svg)](https://pkg.go.dev/github.com/malcolmston/fflate) [![ci](https://github.com/malcolmston/fflate/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/fflate/actions/workflows/parity.yml) |
| [`pako`](pako) | **nodeca/pako** — Deflate and inflate data | [![release](https://img.shields.io/github/v/tag/malcolmston/pako?sort=semver&label=)](https://github.com/malcolmston/pako/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/pako.svg)](https://pkg.go.dev/github.com/malcolmston/pako) [![ci](https://github.com/malcolmston/pako/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/pako/actions/workflows/parity.yml) |
| [`nunjucks`](nunjucks) | **mozilla/nunjucks** — Scoped template rendering | [![release](https://img.shields.io/github/v/tag/malcolmston/nunjucks?sort=semver&label=)](https://github.com/malcolmston/nunjucks/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/nunjucks.svg)](https://pkg.go.dev/github.com/malcolmston/nunjucks) [![ci](https://github.com/malcolmston/nunjucks/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/nunjucks/actions/workflows/go-test.yml) |
| [`liquidjs`](liquidjs) | **harttle/liquidjs** — Scoped Liquid template rendering | [![release](https://img.shields.io/github/v/tag/malcolmston/liquidjs?sort=semver&label=)](https://github.com/malcolmston/liquidjs/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/liquidjs.svg)](https://pkg.go.dev/github.com/malcolmston/liquidjs) [![ci](https://github.com/malcolmston/liquidjs/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/liquidjs/actions/workflows/go-test.yml) |
| [`json5`](json5) | **json5/json5** — Parse JSON5 configuration values | [![release](https://img.shields.io/github/v/tag/malcolmston/json5?sort=semver&label=)](https://github.com/malcolmston/json5/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/json5.svg)](https://pkg.go.dev/github.com/malcolmston/json5) [![ci](https://github.com/malcolmston/json5/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/json5/actions/workflows/go-test.yml) |
| [`jsonc`](jsonc) | **microsoft/node-jsonc-parser** — Read JSON with comments and optional trailing commas | [![release](https://img.shields.io/github/v/tag/malcolmston/jsonc?sort=semver&label=)](https://github.com/malcolmston/jsonc/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/jsonc.svg)](https://pkg.go.dev/github.com/malcolmston/jsonc) [![ci](https://github.com/malcolmston/jsonc/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/jsonc/actions/workflows/go-test.yml) |
| [`querystring`](querystring) | **sindresorhus/query-string** — Parse and encode URL queries with repeated keys | [![release](https://img.shields.io/github/v/tag/malcolmston/querystring?sort=semver&label=)](https://github.com/malcolmston/querystring/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/querystring.svg)](https://pkg.go.dev/github.com/malcolmston/querystring) [![ci](https://github.com/malcolmston/querystring/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/querystring/actions/workflows/go-test.yml) |
| [`he`](he) | **mathiasbynens/he** — Encode, decode and escape HTML entities | [![release](https://img.shields.io/github/v/tag/malcolmston/he?sort=semver&label=)](https://github.com/malcolmston/he/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/he.svg)](https://pkg.go.dev/github.com/malcolmston/he) [![ci](https://github.com/malcolmston/he/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/he/actions/workflows/go-test.yml) |
| [`camelcase`](camelcase) | **sindresorhus/camelcase** — Convert words to camel case or Pascal case | [![release](https://img.shields.io/github/v/tag/malcolmston/camelcase?sort=semver&label=)](https://github.com/malcolmston/camelcase/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/camelcase.svg)](https://pkg.go.dev/github.com/malcolmston/camelcase) [![ci](https://github.com/malcolmston/camelcase/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/camelcase/actions/workflows/go-test.yml) |
| [`decamelize`](decamelize) | **sindresorhus/decamelize** — Convert camel-cased names into delimited words | [![release](https://img.shields.io/github/v/tag/malcolmston/decamelize?sort=semver&label=)](https://github.com/malcolmston/decamelize/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/decamelize.svg)](https://pkg.go.dev/github.com/malcolmston/decamelize) [![ci](https://github.com/malcolmston/decamelize/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/decamelize/actions/workflows/go-test.yml) |
| [`diff`](diff) | **kpdecker/jsdiff** — Compute grouped character and line edit differences | [![release](https://img.shields.io/github/v/tag/malcolmston/diff?sort=semver&label=)](https://github.com/malcolmston/diff/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/diff.svg)](https://pkg.go.dev/github.com/malcolmston/diff) [![ci](https://github.com/malcolmston/diff/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/diff/actions/workflows/go-test.yml) |
| [`simple-statistics`](simple-statistics) | **simple-statistics/simple-statistics** — Finite-sample descriptive statistics and regression | [![release](https://img.shields.io/github/v/tag/malcolmston/simple-statistics?sort=semver&label=)](https://github.com/malcolmston/simple-statistics/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/simple-statistics.svg)](https://pkg.go.dev/github.com/malcolmston/simple-statistics) [![ci](https://github.com/malcolmston/simple-statistics/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/simple-statistics/actions/workflows/parity.yml) |
| [`mathjs`](mathjs) | **josdejong/mathjs** — Selected scalar, vector and matrix mathematics | [![release](https://img.shields.io/github/v/tag/malcolmston/mathjs?sort=semver&label=)](https://github.com/malcolmston/mathjs/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/mathjs.svg)](https://pkg.go.dev/github.com/malcolmston/mathjs) [![ci](https://github.com/malcolmston/mathjs/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/mathjs/actions/workflows/parity.yml) |
| [`chroma`](chroma) | **gka/chroma.js** — RGB/HSL colors, luminance, mixing and scales | [![release](https://img.shields.io/github/v/tag/malcolmston/chroma?sort=semver&label=)](https://github.com/malcolmston/chroma/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/chroma.svg)](https://pkg.go.dev/github.com/malcolmston/chroma) [![ci](https://github.com/malcolmston/chroma/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/chroma/actions/workflows/parity.yml) |
| [`color`](color) | **Qix-/color** — RGB/HSL color transformation and mixing | [![release](https://img.shields.io/github/v/tag/malcolmston/color?sort=semver&label=)](https://github.com/malcolmston/color/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/color.svg)](https://pkg.go.dev/github.com/malcolmston/color) [![ci](https://github.com/malcolmston/color/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/color/actions/workflows/parity.yml) |
| [`validator`](validator) | **validatorjs/validator.js** — Validate common string formats and predicates | [![release](https://img.shields.io/github/v/tag/malcolmston/validator?sort=semver&label=)](https://github.com/malcolmston/validator/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/validator.svg)](https://pkg.go.dev/github.com/malcolmston/validator) [![ci](https://github.com/malcolmston/validator/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/validator/actions/workflows/go-test.yml) |
| [`ajv`](ajv) | **ajv-validator/ajv** — JSON Schema validation for core draft-07 constraints | [![release](https://img.shields.io/github/v/tag/malcolmston/ajv?sort=semver&label=)](https://github.com/malcolmston/ajv/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/ajv.svg)](https://pkg.go.dev/github.com/malcolmston/ajv) [![ci](https://github.com/malcolmston/ajv/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/ajv/actions/workflows/go-test.yml) |
| [`joi`](joi) | **hapijs/joi** — Composable strict data validation | [![release](https://img.shields.io/github/v/tag/malcolmston/joi?sort=semver&label=)](https://github.com/malcolmston/joi/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/joi.svg)](https://pkg.go.dev/github.com/malcolmston/joi) [![ci](https://github.com/malcolmston/joi/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/joi/actions/workflows/go-test.yml) |
| [`yup`](yup) | **jquense/yup** — Composable strict typed data validation | [![release](https://img.shields.io/github/v/tag/malcolmston/yup?sort=semver&label=)](https://github.com/malcolmston/yup/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/yup.svg)](https://pkg.go.dev/github.com/malcolmston/yup) [![ci](https://github.com/malcolmston/yup/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/yup/actions/workflows/go-test.yml) |
| [`superstruct`](superstruct) | **ianstormtaylor/superstruct** — Composable strict data validation | [![release](https://img.shields.io/github/v/tag/malcolmston/superstruct?sort=semver&label=)](https://github.com/malcolmston/superstruct/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/superstruct.svg)](https://pkg.go.dev/github.com/malcolmston/superstruct) [![ci](https://github.com/malcolmston/superstruct/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/superstruct/actions/workflows/go-test.yml) |
| [`quicklru`](quicklru) | **sindresorhus/quick-lru** — Bounded two-generation generic cache | [![release](https://img.shields.io/github/v/tag/malcolmston/quicklru?sort=semver&label=)](https://github.com/malcolmston/quicklru/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/quicklru.svg)](https://pkg.go.dev/github.com/malcolmston/quicklru) [![ci](https://github.com/malcolmston/quicklru/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/quicklru/actions/workflows/parity.yml) |
| [`minimatch`](minimatch) | **isaacs/minimatch** — Glob matching for path strings | [![release](https://img.shields.io/github/v/tag/malcolmston/minimatch?sort=semver&label=)](https://github.com/malcolmston/minimatch/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/minimatch.svg)](https://pkg.go.dev/github.com/malcolmston/minimatch) [![ci](https://github.com/malcolmston/minimatch/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/minimatch/actions/workflows/parity.yml) |
| [`plimit`](plimit) | **sindresorhus/p-limit** — Bound concurrent task execution | [![release](https://img.shields.io/github/v/tag/malcolmston/plimit?sort=semver&label=)](https://github.com/malcolmston/plimit/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/plimit.svg)](https://pkg.go.dev/github.com/malcolmston/plimit) [![ci](https://github.com/malcolmston/plimit/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/plimit/actions/workflows/parity.yml) |
| [`uuid`](uuid) | **uuidjs/uuid** — Canonical UUID parsing, validation and creation. | [![release](https://img.shields.io/github/v/tag/malcolmston/uuid?sort=semver&label=)](https://github.com/malcolmston/uuid/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/uuid.svg)](https://pkg.go.dev/github.com/malcolmston/uuid) [![ci](https://github.com/malcolmston/uuid/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/uuid/actions/workflows/parity.yml) |
| [`nanoid`](nanoid) | **ai/nanoid** — Cryptographically secure compact identifier generation. | [![release](https://img.shields.io/github/v/tag/malcolmston/nanoid?sort=semver&label=)](https://github.com/malcolmston/nanoid/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/nanoid.svg)](https://pkg.go.dev/github.com/malcolmston/nanoid) [![ci](https://github.com/malcolmston/nanoid/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/nanoid/actions/workflows/parity.yml) |
| [`lrucache`](lrucache) | **isaacs/node-lru-cache** — Bounded generic cache with least-recently-used eviction. | [![release](https://img.shields.io/github/v/tag/malcolmston/lrucache?sort=semver&label=)](https://github.com/malcolmston/lrucache/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/lrucache.svg)](https://pkg.go.dev/github.com/malcolmston/lrucache) [![ci](https://github.com/malcolmston/lrucache/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/lrucache/actions/workflows/parity.yml) |
| [`eventemitter3`](eventemitter3) | **primus/eventemitter3** — Synchronous event emission and ordered subscriptions. | [![release](https://img.shields.io/github/v/tag/malcolmston/eventemitter3?sort=semver&label=)](https://github.com/malcolmston/eventemitter3/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/eventemitter3.svg)](https://pkg.go.dev/github.com/malcolmston/eventemitter3) [![ci](https://github.com/malcolmston/eventemitter3/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/eventemitter3/actions/workflows/parity.yml) |
| [`mitt`](mitt) | **developit/mitt** — Small synchronous event bus with wildcard listeners. | [![release](https://img.shields.io/github/v/tag/malcolmston/mitt?sort=semver&label=)](https://github.com/malcolmston/mitt/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/mitt.svg)](https://pkg.go.dev/github.com/malcolmston/mitt) [![ci](https://github.com/malcolmston/mitt/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/mitt/actions/workflows/parity.yml) |
| [`prettybytes`](prettybytes) | **sindresorhus/pretty-bytes** — Human-readable byte count formatting. | [![release](https://img.shields.io/github/v/tag/malcolmston/prettybytes?sort=semver&label=)](https://github.com/malcolmston/prettybytes/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/prettybytes.svg)](https://pkg.go.dev/github.com/malcolmston/prettybytes) [![ci](https://github.com/malcolmston/prettybytes/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/prettybytes/actions/workflows/parity.yml) |
| [`humanize-duration`](humanize-duration) | **EvanHahn/HumanizeDuration.js** — Readable formatting for durations in milliseconds. | [![release](https://img.shields.io/github/v/tag/malcolmston/humanize-duration?sort=semver&label=)](https://github.com/malcolmston/humanize-duration/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/humanize-duration.svg)](https://pkg.go.dev/github.com/malcolmston/humanize-duration) [![ci](https://github.com/malcolmston/humanize-duration/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/humanize-duration/actions/workflows/parity.yml) |
| [`filesize`](filesize) | **avoidwork/filesize.js** — Configurable human-readable file-size formatting. | [![release](https://img.shields.io/github/v/tag/malcolmston/filesize?sort=semver&label=)](https://github.com/malcolmston/filesize/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/filesize.svg)](https://pkg.go.dev/github.com/malcolmston/filesize) [![ci](https://github.com/malcolmston/filesize/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/filesize/actions/workflows/parity.yml) |
| [`dotenv`](dotenv) | **motdotla/dotenv** — Parse local environment-file text without mutating process state. | [![release](https://img.shields.io/github/v/tag/malcolmston/dotenv?sort=semver&label=)](https://github.com/malcolmston/dotenv/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/dotenv.svg)](https://pkg.go.dev/github.com/malcolmston/dotenv) [![ci](https://github.com/malcolmston/dotenv/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/dotenv/actions/workflows/parity.yml) |
| [`ini`](ini) | **npm/ini** — Read and write INI configuration as nested Go values. | [![release](https://img.shields.io/github/v/tag/malcolmston/ini?sort=semver&label=)](https://github.com/malcolmston/ini/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/ini.svg)](https://pkg.go.dev/github.com/malcolmston/ini) [![ci](https://github.com/malcolmston/ini/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/ini/actions/workflows/parity.yml) |
| [`papaparse`](papaparse) | **mholt/PapaParse** — Parse and serialize CSV rows using an explicit dialect. | [![release](https://img.shields.io/github/v/tag/malcolmston/papaparse?sort=semver&label=)](https://github.com/malcolmston/papaparse/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/papaparse.svg)](https://pkg.go.dev/github.com/malcolmston/papaparse) [![ci](https://github.com/malcolmston/papaparse/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/papaparse/actions/workflows/parity.yml) |
| [`bigjs`](bigjs) | **MikeMcl/big.js** — Finite decimal arithmetic with explicit precision and rounding. | [![release](https://img.shields.io/github/v/tag/malcolmston/bigjs?sort=semver&label=)](https://github.com/malcolmston/bigjs/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/bigjs.svg)](https://pkg.go.dev/github.com/malcolmston/bigjs) [![ci](https://github.com/malcolmston/bigjs/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/bigjs/actions/workflows/parity.yml) |
| [`fractionjs`](fractionjs) | **rawify/Fraction.js** — Exact rational fraction arithmetic. | [![release](https://img.shields.io/github/v/tag/malcolmston/fractionjs?sort=semver&label=)](https://github.com/malcolmston/fractionjs/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/fractionjs.svg)](https://pkg.go.dev/github.com/malcolmston/fractionjs) [![ci](https://github.com/malcolmston/fractionjs/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/fractionjs/actions/workflows/parity.yml) |
| [`bignumber`](bignumber) | **MikeMcl/bignumber.js** — Finite arbitrary precision decimal arithmetic. | [![release](https://img.shields.io/github/v/tag/malcolmston/bignumber?sort=semver&label=)](https://github.com/malcolmston/bignumber/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/bignumber.svg)](https://pkg.go.dev/github.com/malcolmston/bignumber) [![ci](https://github.com/malcolmston/bignumber/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/bignumber/actions/workflows/parity.yml) |
| [`express`](express) | **expressjs/express** — the framework, plus ~95 npm utility ports | [![release](https://img.shields.io/github/v/tag/malcolmston/express?sort=semver&label=)](https://github.com/malcolmston/express/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/express.svg)](https://pkg.go.dev/github.com/malcolmston/express) [![ci](https://github.com/malcolmston/express/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/express/actions/workflows/go-test.yml) [![license](https://img.shields.io/github/license/malcolmston/express)](express/LICENSE) |
| [`socket.io`](socket.io) | **socketio/socket.io** — server, client and the engine.io transport | [![release](https://img.shields.io/github/v/tag/malcolmston/socketio?sort=semver&label=)](https://github.com/malcolmston/socketio/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/socketio.svg)](https://pkg.go.dev/github.com/malcolmston/socketio) [![ci](https://github.com/malcolmston/socketio/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/socketio/actions/workflows/go-test.yml) [![license](https://img.shields.io/github/license/malcolmston/socketio)](socket.io/LICENSE) |
| [`passport`](passport) | **jaredhanson/passport** — plus 154 strategies | [![release](https://img.shields.io/github/v/tag/malcolmston/passport?sort=semver&label=)](https://github.com/malcolmston/passport/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/passport.svg)](https://pkg.go.dev/github.com/malcolmston/passport) [![ci](https://github.com/malcolmston/passport/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/passport/actions/workflows/go-test.yml) [![license](https://img.shields.io/github/license/malcolmston/passport)](passport/LICENSE) |
| [`morgan`](morgan) | **expressjs/morgan** — HTTP request logging middleware | [![release](https://img.shields.io/github/v/tag/malcolmston/morgan?sort=semver&label=)](https://github.com/malcolmston/morgan/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/morgan.svg)](https://pkg.go.dev/github.com/malcolmston/morgan) [![ci](https://github.com/malcolmston/morgan/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/morgan/actions/workflows/go-test.yml) [![license](https://img.shields.io/github/license/malcolmston/morgan)](morgan/LICENSE) |
| [`axios`](axios) | **axios/axios** — promise-shaped HTTP client | [![release](https://img.shields.io/github/v/tag/malcolmston/axios?sort=semver&label=)](https://github.com/malcolmston/axios/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/axios.svg)](https://pkg.go.dev/github.com/malcolmston/axios) [![ci](https://github.com/malcolmston/axios/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/axios/actions/workflows/parity.yml) |
| [`lodash`](lodash) | **lodash/lodash** — the utility belt | [![release](https://img.shields.io/github/v/tag/malcolmston/lodash?sort=semver&label=)](https://github.com/malcolmston/lodash/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/lodash.svg)](https://pkg.go.dev/github.com/malcolmston/lodash) [![ci](https://github.com/malcolmston/lodash/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/lodash/actions/workflows/parity.yml) |
| [`moment`](moment) | **moment/moment** — date parsing, formatting and arithmetic | [![release](https://img.shields.io/github/v/tag/malcolmston/moment?sort=semver&label=)](https://github.com/malcolmston/moment/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/moment.svg)](https://pkg.go.dev/github.com/malcolmston/moment) [![ci](https://github.com/malcolmston/moment/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/moment/actions/workflows/parity.yml) |
| [`cheerio`](cheerio) | **cheeriojs/cheerio** — jQuery-style server-side HTML | [![release](https://img.shields.io/github/v/tag/malcolmston/cheerio?sort=semver&label=)](https://github.com/malcolmston/cheerio/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/cheerio.svg)](https://pkg.go.dev/github.com/malcolmston/cheerio) [![ci](https://github.com/malcolmston/cheerio/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/cheerio/actions/workflows/parity.yml) |
| [`handlebars`](handlebars) | **handlebars-lang/handlebars** — logic-less templates | [![release](https://img.shields.io/github/v/tag/malcolmston/handlebars?sort=semver&label=)](https://github.com/malcolmston/handlebars/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/handlebars.svg)](https://pkg.go.dev/github.com/malcolmston/handlebars) [![ci](https://github.com/malcolmston/handlebars/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/handlebars/actions/workflows/parity.yml) |
| [`chalk`](chalk) | **chalk/chalk** — terminal styling, plus figlet and prompts | [![release](https://img.shields.io/github/v/tag/malcolmston/chalk?sort=semver&label=)](https://github.com/malcolmston/chalk/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/chalk.svg)](https://pkg.go.dev/github.com/malcolmston/chalk) [![ci](https://github.com/malcolmston/chalk/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/chalk/actions/workflows/go-test.yml) |
| [`jest`](jest) | **jestjs/jest** — the `expect` matcher and mock surface | [![release](https://img.shields.io/github/v/tag/malcolmston/jest?sort=semver&label=)](https://github.com/malcolmston/jest/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/jest.svg)](https://pkg.go.dev/github.com/malcolmston/jest) [![ci](https://github.com/malcolmston/jest/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/jest/actions/workflows/parity.yml) |
| [`jwt`](jwt) | **auth0/node-jsonwebtoken** — JWT sign and verify | [![release](https://img.shields.io/github/v/tag/malcolmston/jwt?sort=semver&label=)](https://github.com/malcolmston/jwt/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/jwt.svg)](https://pkg.go.dev/github.com/malcolmston/jwt) [![ci](https://github.com/malcolmston/jwt/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/jwt/actions/workflows/parity.yml) |
| [`jose`](jose) | **panva/jose** — JWS/JWE/JWK/JWT, RFC 7515-7518 | [![release](https://img.shields.io/github/v/tag/malcolmston/jose?sort=semver&label=)](https://github.com/malcolmston/jose/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/jose.svg)](https://pkg.go.dev/github.com/malcolmston/jose) [![ci](https://github.com/malcolmston/jose/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/jose/actions/workflows/parity.yml) [![license](https://img.shields.io/github/license/malcolmston/jose)](jose/LICENSE) |
| [`yaml`](yaml) | **eemeli/yaml** — YAML 1.2 parser and emitter | [![release](https://img.shields.io/github/v/tag/malcolmston/yaml?sort=semver&label=)](https://github.com/malcolmston/yaml/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/yaml.svg)](https://pkg.go.dev/github.com/malcolmston/yaml) [![ci](https://github.com/malcolmston/yaml/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/yaml/actions/workflows/parity.yml) [![license](https://img.shields.io/github/license/malcolmston/yaml)](yaml/LICENSE) |
| [`prisma`](prisma) | **prisma/prisma** — schema language and query builder | [![release](https://img.shields.io/github/v/tag/malcolmston/prisma?sort=semver&label=)](https://github.com/malcolmston/prisma/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/prisma.svg)](https://pkg.go.dev/github.com/malcolmston/prisma) [![ci](https://github.com/malcolmston/prisma/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/prisma/actions/workflows/parity.yml) |
| [`sequelize`](sequelize) | **sequelize/sequelize** — ORM over `database/sql` | [![release](https://img.shields.io/github/v/tag/malcolmston/sequelize?sort=semver&label=)](https://github.com/malcolmston/sequelize/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/sequelize.svg)](https://pkg.go.dev/github.com/malcolmston/sequelize) [![license](https://img.shields.io/github/license/malcolmston/sequelize)](sequelize/LICENSE) |
| [`sqlite`](sqlite) | **TryGhost/node-sqlite3** — the node-sqlite3 API surface | [![release](https://img.shields.io/github/v/tag/malcolmston/sqlite?sort=semver&label=)](https://github.com/malcolmston/sqlite/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/sqlite.svg)](https://pkg.go.dev/github.com/malcolmston/sqlite) [![ci](https://github.com/malcolmston/sqlite/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/sqlite/actions/workflows/parity.yml) |
| [`nodemailer`](nodemailer) | **nodemailer/nodemailer** — MIME composition and SMTP | [![release](https://img.shields.io/github/v/tag/malcolmston/nodemailer?sort=semver&label=)](https://github.com/malcolmston/nodemailer/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/nodemailer.svg)](https://pkg.go.dev/github.com/malcolmston/nodemailer) [![ci](https://github.com/malcolmston/nodemailer/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/nodemailer/actions/workflows/parity.yml) |
| [`pdfkit`](pdfkit) | **foliojs/pdfkit** — PDF generation | [![release](https://img.shields.io/github/v/tag/malcolmston/pdfkit?sort=semver&label=)](https://github.com/malcolmston/pdfkit/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/pdfkit.svg)](https://pkg.go.dev/github.com/malcolmston/pdfkit) [![ci](https://github.com/malcolmston/pdfkit/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/pdfkit/actions/workflows/parity.yml) |
| [`sharp`](sharp) | **lovell/sharp** — image resize and convert | [![release](https://img.shields.io/github/v/tag/malcolmston/sharp?sort=semver&label=)](https://github.com/malcolmston/sharp/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/sharp.svg)](https://pkg.go.dev/github.com/malcolmston/sharp) [![ci](https://github.com/malcolmston/sharp/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/sharp/actions/workflows/parity.yml) |
| [`puppeteer`](puppeteer) | **puppeteer/puppeteer** — the DOM-and-cookies half, no CDP | [![release](https://img.shields.io/github/v/tag/malcolmston/puppeteer?sort=semver&label=)](https://github.com/malcolmston/puppeteer/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/puppeteer.svg)](https://pkg.go.dev/github.com/malcolmston/puppeteer) [![ci](https://github.com/malcolmston/puppeteer/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/puppeteer/actions/workflows/parity.yml) |
| [`gltf`](gltf) | **donmccurdy/glTF-Transform** — glTF read, write and transform | [![release](https://img.shields.io/github/v/tag/malcolmston/gltf?sort=semver&label=)](https://github.com/malcolmston/gltf/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/gltf.svg)](https://pkg.go.dev/github.com/malcolmston/gltf) [![ci](https://github.com/malcolmston/gltf/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/gltf/actions/workflows/parity.yml) |
| [`react`](react) | **facebook/react** — React 19, plus an RSC Flight encoder | [![release](https://img.shields.io/github/v/tag/malcolmston/react?sort=semver&label=)](https://github.com/malcolmston/react/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/react.svg)](https://pkg.go.dev/github.com/malcolmston/react) [![ci](https://github.com/malcolmston/react/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/react/actions/workflows/go-test.yml) |
| [`d3`](d3) | **d3/d3** — the computational modules only | [![release](https://img.shields.io/github/v/tag/malcolmston/d3?sort=semver&label=)](https://github.com/malcolmston/d3/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/d3.svg)](https://pkg.go.dev/github.com/malcolmston/d3) [![ci](https://github.com/malcolmston/d3/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/d3/actions/workflows/go-test.yml) |
| [`reactcli`](https://github.com/Malcolmston/react/tree/main/reactcli) | *(first-party tool)* — the `react` toolchain: scaffold, dev server, doctor | [![release](https://img.shields.io/github/v/tag/malcolmston/reactcli?sort=semver&label=)](https://github.com/malcolmston/reactcli/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/reactcli.svg)](https://pkg.go.dev/github.com/malcolmston/reactcli) [![ci](https://github.com/malcolmston/reactcli/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/reactcli/actions/workflows/go-test.yml) |
| [`zod`](zod) | **colinhacks/zod** — Runtime validation for JSON-compatible Go values. | [![release](https://img.shields.io/github/v/tag/malcolmston/zod?sort=semver&label=)](https://github.com/malcolmston/zod/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/zod.svg)](https://pkg.go.dev/github.com/malcolmston/zod) |
| [`jsonpatch`](jsonpatch) | **Starcounter-Jack/JSON-Patch** — Apply, compare and validate JSON document updates. | [![release](https://img.shields.io/github/v/tag/malcolmston/jsonpatch?sort=semver&label=)](https://github.com/malcolmston/jsonpatch/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/jsonpatch.svg)](https://pkg.go.dev/github.com/malcolmston/jsonpatch) |
| [`commander`](commander) | **tj/commander.js** — Build command-line interfaces with fluent Go commands. | [![release](https://img.shields.io/github/v/tag/malcolmston/commander?sort=semver&label=)](https://github.com/malcolmston/commander/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/commander.svg)](https://pkg.go.dev/github.com/malcolmston/commander) |
| [`xmlparser`](xmlparser) | **NaturalIntelligence/fast-xml-parser** — Parse, build and validate XML documents in Go. | [![release](https://img.shields.io/github/v/tag/malcolmston/xmlparser?sort=semver&label=)](https://github.com/malcolmston/xmlparser/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/xmlparser.svg)](https://pkg.go.dev/github.com/malcolmston/xmlparser) |
| [`decimal`](decimal) | **MikeMcl/decimal.js** — Finite decimal arithmetic with configurable precision and rounding. | [![release](https://img.shields.io/github/v/tag/malcolmston/decimal?sort=semver&label=)](https://github.com/malcolmston/decimal/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/decimal.svg)](https://pkg.go.dev/github.com/malcolmston/decimal) [![ci](https://github.com/malcolmston/decimal/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/decimal/actions/workflows/parity.yml) |
| [`exceljs`](exceljs) | **exceljs/exceljs** — Create and read a bounded subset of XLSX workbooks. | [![release](https://img.shields.io/github/v/tag/malcolmston/exceljs?sort=semver&label=)](https://github.com/malcolmston/exceljs/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/exceljs.svg)](https://pkg.go.dev/github.com/malcolmston/exceljs) [![ci](https://github.com/malcolmston/exceljs/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/exceljs/actions/workflows/parity.yml) |
| [`graphql`](graphql) | **graphql/graphql-js** — Local query parsing, validation and execution over static data. | [![release](https://img.shields.io/github/v/tag/malcolmston/graphql?sort=semver&label=)](https://github.com/malcolmston/graphql/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/graphql.svg)](https://pkg.go.dev/github.com/malcolmston/graphql) [![ci](https://github.com/malcolmston/graphql/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/graphql/actions/workflows/parity.yml) |
| [`docx`](docx) | **dolanmiu/docx** — Generate editable DOCX documents from text and paragraphs. | [![release](https://img.shields.io/github/v/tag/malcolmston/docx?sort=semver&label=)](https://github.com/malcolmston/docx/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/docx.svg)](https://pkg.go.dev/github.com/malcolmston/docx) [![ci](https://github.com/malcolmston/docx/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/docx/actions/workflows/parity.yml) |
| [`turf`](turf) | **Turfjs/turf** — GeoJSON helpers, distance, bearing and planar point-in-polygon. | [![release](https://img.shields.io/github/v/tag/malcolmston/turf?sort=semver&label=)](https://github.com/malcolmston/turf/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/turf.svg)](https://pkg.go.dev/github.com/malcolmston/turf) [![ci](https://github.com/malcolmston/turf/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/turf/actions/workflows/parity.yml) |
| [`jsonata`](jsonata) | **jsonata-js/jsonata** — Evaluate a bounded subset of JSON query and transformation expressions. | [![release](https://img.shields.io/github/v/tag/malcolmston/jsonata?sort=semver&label=)](https://github.com/malcolmston/jsonata/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/jsonata.svg)](https://pkg.go.dev/github.com/malcolmston/jsonata) [![ci](https://github.com/malcolmston/jsonata/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/jsonata/actions/workflows/parity.yml) |

### Python (12)

| Library | Ports | |
| --- | --- | --- |
| [`algebra`](algebra) | **sympy/sympy** — computer algebra, across ~100 subpackages | [![release](https://img.shields.io/github/v/tag/malcolmston/algebra?sort=semver&label=)](https://github.com/malcolmston/algebra/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/algebra.svg)](https://pkg.go.dev/github.com/malcolmston/algebra) [![ci](https://github.com/malcolmston/algebra/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/algebra/actions/workflows/go-test.yml) [![license](https://img.shields.io/github/license/malcolmston/algebra)](algebra/LICENSE) |
| [`numpy`](numpy) | **numpy/numpy** — n-dimensional arrays and ufuncs | [![release](https://img.shields.io/github/v/tag/malcolmston/numpy?sort=semver&label=)](https://github.com/malcolmston/numpy/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/numpy.svg)](https://pkg.go.dev/github.com/malcolmston/numpy) [![ci](https://github.com/malcolmston/numpy/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/numpy/actions/workflows/parity.yml) |
| [`pandas`](pandas) | **pandas-dev/pandas** — Series and DataFrame | [![release](https://img.shields.io/github/v/tag/malcolmston/pandas?sort=semver&label=)](https://github.com/malcolmston/pandas/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/pandas.svg)](https://pkg.go.dev/github.com/malcolmston/pandas) [![ci](https://github.com/malcolmston/pandas/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/pandas/actions/workflows/parity.yml) |
| [`matplotlib`](matplotlib) | **matplotlib/matplotlib** — figure and axes plotting | [![release](https://img.shields.io/github/v/tag/malcolmston/matplotlib?sort=semver&label=)](https://github.com/malcolmston/matplotlib/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/matplotlib.svg)](https://pkg.go.dev/github.com/malcolmston/matplotlib) [![ci](https://github.com/malcolmston/matplotlib/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/matplotlib/actions/workflows/parity.yml) |
| [`opencv`](opencv) | **opencv/opencv-python** — computer vision, across ~90 subpackages | [![release](https://img.shields.io/github/v/tag/malcolmston/opencv?sort=semver&label=)](https://github.com/malcolmston/opencv/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/opencv.svg)](https://pkg.go.dev/github.com/malcolmston/opencv) [![ci](https://github.com/malcolmston/opencv/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/opencv/actions/workflows/go-test.yml) [![license](https://img.shields.io/github/license/malcolmston/opencv)](opencv/LICENSE) |
| [`streamlit`](streamlit) | **streamlit/streamlit** — script-shaped web apps | [![release](https://img.shields.io/github/v/tag/malcolmston/streamlit?sort=semver&label=)](https://github.com/malcolmston/streamlit/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/streamlit.svg)](https://pkg.go.dev/github.com/malcolmston/streamlit) [![ci](https://github.com/malcolmston/streamlit/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/streamlit/actions/workflows/go-test.yml) [![license](https://img.shields.io/github/license/malcolmston/streamlit)](streamlit/LICENSE) |
| [`fastmcp`](fastmcp) | **jlowin/fastmcp** — Model Context Protocol server and client | [![release](https://img.shields.io/github/v/tag/malcolmston/fastmcp?sort=semver&label=)](https://github.com/malcolmston/fastmcp/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/fastmcp.svg)](https://pkg.go.dev/github.com/malcolmston/fastmcp) [![ci](https://github.com/malcolmston/fastmcp/actions/workflows/go-test.yml/badge.svg)](https://github.com/malcolmston/fastmcp/actions/workflows/go-test.yml) [![license](https://img.shields.io/github/license/malcolmston/fastmcp)](fastmcp/LICENSE) |
| [`rrule`](rrule) | **dateutil/dateutil** — RFC 5545 recurrence rules | [![release](https://img.shields.io/github/v/tag/malcolmston/rrule?sort=semver&label=)](https://github.com/malcolmston/rrule/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/rrule.svg)](https://pkg.go.dev/github.com/malcolmston/rrule) [![ci](https://github.com/malcolmston/rrule/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/rrule/actions/workflows/parity.yml) [![license](https://img.shields.io/github/license/malcolmston/rrule)](rrule/LICENSE) |
| [`networkx`](networkx) | **networkx/networkx** — Directed and undirected graphs, unweighted paths and components. | [![release](https://img.shields.io/github/v/tag/malcolmston/networkx?sort=semver&label=)](https://github.com/malcolmston/networkx/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/networkx.svg)](https://pkg.go.dev/github.com/malcolmston/networkx) [![ci](https://github.com/malcolmston/networkx/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/networkx/actions/workflows/parity.yml) |
| [`scipy`](scipy) | **scipy/scipy** — Selected statistical, special-function and integration routines. | [![release](https://img.shields.io/github/v/tag/malcolmston/scipy?sort=semver&label=)](https://github.com/malcolmston/scipy/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/scipy.svg)](https://pkg.go.dev/github.com/malcolmston/scipy) [![ci](https://github.com/malcolmston/scipy/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/scipy/actions/workflows/parity.yml) |
| [`sklearn`](sklearn) | **scikit-learn/scikit-learn** — Dense data scaling and single-feature linear regression. | [![release](https://img.shields.io/github/v/tag/malcolmston/sklearn?sort=semver&label=)](https://github.com/malcolmston/sklearn/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/sklearn.svg)](https://pkg.go.dev/github.com/malcolmston/sklearn) [![ci](https://github.com/malcolmston/sklearn/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/sklearn/actions/workflows/parity.yml) |
| [`toml`](toml) | **python/cpython (tomllib)** — Parse a bounded subset of TOML 1.0 configuration. | [![release](https://img.shields.io/github/v/tag/malcolmston/toml?sort=semver&label=)](https://github.com/malcolmston/toml/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/toml.svg)](https://pkg.go.dev/github.com/malcolmston/toml) [![ci](https://github.com/malcolmston/toml/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/toml/actions/workflows/parity.yml) |

### Java (2)

| Library | Ports | |
| --- | --- | --- |
| [`lucene`](lucene) | **apache/lucene** — the index, analysis and query surface | [![release](https://img.shields.io/github/v/tag/malcolmston/lucene?sort=semver&label=)](https://github.com/malcolmston/lucene/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/lucene.svg)](https://pkg.go.dev/github.com/malcolmston/lucene) [![ci](https://github.com/malcolmston/lucene/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/lucene/actions/workflows/parity.yml) |
| [`quartz`](quartz) | **quartz-scheduler/quartz** — job scheduling and cron triggers | [![release](https://img.shields.io/github/v/tag/malcolmston/quartz?sort=semver&label=)](https://github.com/malcolmston/quartz/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/quartz.svg)](https://pkg.go.dev/github.com/malcolmston/quartz) [![ci](https://github.com/malcolmston/quartz/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/quartz/actions/workflows/parity.yml) |

### Elixir (2)

| Library | Ports | |
| --- | --- | --- |
| [`liveview`](liveview) | **phoenixframework/phoenix_live_view** — the diff format | [![release](https://img.shields.io/github/v/tag/malcolmston/liveview?sort=semver&label=)](https://github.com/malcolmston/liveview/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/liveview.svg)](https://pkg.go.dev/github.com/malcolmston/liveview) [![ci](https://github.com/malcolmston/liveview/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/liveview/actions/workflows/parity.yml) |
| [`oban`](oban) | **sorentwo/oban** — the job and queue surface | [![release](https://img.shields.io/github/v/tag/malcolmston/oban?sort=semver&label=)](https://github.com/malcolmston/oban/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/oban.svg)](https://pkg.go.dev/github.com/malcolmston/oban) [![ci](https://github.com/malcolmston/oban/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/oban/actions/workflows/parity.yml) |

### Ruby, Rust & C (5)

| Library | Ports | |
| --- | --- | --- |
| [`migrate`](migrate) | **rails/rails (ActiveRecord)** — migrations and schema DSL | [![release](https://img.shields.io/github/v/tag/malcolmston/migrate?sort=semver&label=)](https://github.com/malcolmston/migrate/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/migrate.svg)](https://pkg.go.dev/github.com/malcolmston/migrate) [![ci](https://github.com/malcolmston/migrate/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/migrate/actions/workflows/parity.yml) |
| [`sled`](sled) | **spacejam/sled** — embedded ordered key/value store | [![release](https://img.shields.io/github/v/tag/malcolmston/sled?sort=semver&label=)](https://github.com/malcolmston/sled/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/sled.svg)](https://pkg.go.dev/github.com/malcolmston/sled) [![ci](https://github.com/malcolmston/sled/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/sled/actions/workflows/parity.yml) |
| [`redis`](redis) | **redis/redis** — the command surface, wire-compatible | [![release](https://img.shields.io/github/v/tag/malcolmston/redis?sort=semver&label=)](https://github.com/malcolmston/redis/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/redis.svg)](https://pkg.go.dev/github.com/malcolmston/redis) [![ci](https://github.com/malcolmston/redis/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/redis/actions/workflows/parity.yml) |
| [`jq`](jq) | **jqlang/jq** — the jq language and its builtins | [![release](https://img.shields.io/github/v/tag/malcolmston/jq?sort=semver&label=)](https://github.com/malcolmston/jq/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/jq.svg)](https://pkg.go.dev/github.com/malcolmston/jq) [![ci](https://github.com/malcolmston/jq/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/jq/actions/workflows/parity.yml) [![license](https://img.shields.io/github/license/malcolmston/jq)](jq/LICENSE) |
| [`markdown`](markdown) | **commonmark/commonmark-spec** — CommonMark 0.31.2 | [![release](https://img.shields.io/github/v/tag/malcolmston/markdown?sort=semver&label=)](https://github.com/malcolmston/markdown/releases) [![reference](https://pkg.go.dev/badge/github.com/malcolmston/markdown.svg)](https://pkg.go.dev/github.com/malcolmston/markdown) [![ci](https://github.com/malcolmston/markdown/actions/workflows/parity.yml/badge.svg)](https://github.com/malcolmston/markdown/actions/workflows/parity.yml) [![license](https://img.shields.io/github/license/malcolmston/markdown)](markdown/LICENSE) |

### Standalone modules

All 106 libraries are published standalone Git repositories and pinned as
submodules. The 17 recently published or migrated modules include:

- Zod, JSON Patch, Commander and XML Parser.
- Decimal, DOCX, ExcelJS, GraphQL, JSONata, NetworkX, SciPy, Scikit-learn,
  TOML and Turf.
- D3, React and React CLI.

Each has a published standalone release (`v0.1.0` or later). Install the individual Go module, for
example:

```sh
go get github.com/malcolmston/decimal@v0.1.0
go get github.com/malcolmston/d3/scale@v0.1.0
go get github.com/malcolmston/react@v0.1.0
go install github.com/malcolmston/reactcli@v0.1.1
reactcli --help
```

The recent bounded ports are scoped to their documented APIs and measured
cases.

Use the committed workspace for local multi-module development.

**d3** ports the computational half of d3 — `array`, `scale`, `shape`, `path`,
`color`, `interpolate`, `format`, `timefmt`, `hierarchy`, `ease`, `random`,
`dsv`, `contour`, `delaunay`, `force`, `geo`, `polygon`, `quadtree` and the rest
(22 packages). Selection, transition, drag, zoom and brush are deliberately
absent: they are DOM machinery, and there is no DOM. What remains pairs with
**react**, which renders what d3 computes.

**react** also ships an RSC bridge, [`react/rsc`](react/rsc), which serializes a
Go tree into React's Flight wire format so a real React 19 client can render it
— Go server components travel as data, JS client components stay interactive.
The encoder is verified against React's own decoder, not only against itself.

**reactcli** (nested at `react/reactcli`, preserving its standalone Go module) is the `react` command: project scaffolding, a rebuild-on-save dev
server, component generation, ecosystem integrations wired in as pinned
standalone binaries, and `react doctor`, which finds the mistakes this port
makes easy to write and the compiler cannot catch. It is a separate module so
the library itself stays dependency-free.

### Dependencies

Every library is **standard-library only**, with exactly three recorded
exceptions, each visible in its own `go.mod`:

| Library | Requires | Why |
| --- | --- | --- |
| `chalk` | `golang.org/x/term`, `golang.org/x/sys` | the `prompts` subpackage needs raw-mode terminal input |
| `sequelize` | `modernc.org/sqlite` | **tests only** — the package itself ships no driver |
| `reactcli` | `github.com/spf13/cobra`, `github.com/fsnotify/fsnotify`, `chalk` | it is a CLI, not a library |

No cgo anywhere.

---

## Run parity live from the website

Open a library's **Parity** tab and select **Run live parity**. The Next.js
server executes the pinned upstream and the exact Go submodule checkout on the
same cases. A streamed response includes stages, the comparison counts,
elapsed time, source commit and a fresh run ID. Older harnesses may return
aggregate counts rather than fabricated per-case rows. The recorded reports
below are historical; neither the live API nor the UI substitutes them for a
failed run.

- Lightweight runners ship as compressed, integrity-checked Linux executables
  and version-locked upstream dependencies. The production deploy workflow
  only **prepares** these artifacts; comparisons run on demand.
- For heavier upstreams, operator-provisioned Vercel Sandbox snapshots contain
  a warmed language toolchain and pinned source checkout. A live request
  clones the verified snapshot, executes a fixed case corpus with networking
  disabled, then stops the VM. No caller-provided code, shell commands or
  credentials are accepted.
- Sandbox access is opt-in with `LIVE_PARITY_SANDBOX_ENABLED=1`, subject to
  the production rate limit and bounded execution time. Snapshots expire after
  30 days; refresh with `scripts/live-parity/provision-sandbox.mjs <language>`,
  `record-snapshots.py` and `sandbox-manifest.py` from an authenticated
  operator checkout. Changed Go gitlinks or root oracle trees invalidate a
  snapshot entry. Unverified/expired runners remain unavailable.
- D3 has an explicit initial computational corpus against `d3@7.9.0`.
  React CLI is a Go-specific toolchain, not a direct upstream port; it has no
  fabricated upstream parity score.

The public catalog is `GET /api/parity/live/catalog`; to run a listed library,
POST `{"library":"uuid"}` to `/api/parity/live/<group>` using the catalog's
group. The response format is newline-delimited JSON. A result is returned
only after a fresh complete comparison.

For a local production-artifact build, initialize the relevant top-level
submodules (never recursively) and run:

```sh
python3 scripts/live-parity/prepare.py
python3 scripts/live-parity/prepare-extra.py
python3 scripts/live-parity/prepare-d3.py
python3 scripts/live-parity/sandbox-manifest.py
node --experimental-strip-types scripts/live-parity/test-live-parity.mjs
```

## Measured parity

Where a port is scored, it is scored by **running the original**. Each harness
under [`parity/`](parity):

1. **installs the upstream package it mirrors** — the real `chalk@5.3.0`,
   `sympy@1.14.0`, gem, crate or C binary — and starts it in its own runtime;
2. **asks it and the Go port the same questions**, comparing both answers and
   both failures;
3. **cross-compiles the port** for every target the family claims; and
4. **publishes `parity.json`**, the measured score with every failing case named.

Upstream answers are version-pinned. A new upstream release can be selected
and measured explicitly instead of silently changing the expected answers. Where the upstream runtime
cannot be installed, the suite replays upstream's *recorded* answers and the
report says so (`"mode": "golden"`) rather than passing a replay off as a
measurement. See [`parity/HARNESS.md`](parity/HARNESS.md).

For the older standalone harnesses, `parity/<lib>/COVERAGE.md` enumerates upstream
symbols — derived mechanically by reflection, `javap`, `jq -n builtins`,
`COMMAND LIST` or `dir()`, with the command recorded — and marks it `match`,
`differs`, `missing`, `extra` or `untested`. A symbol with no case is
`untested`, never `match`. The fourteen recent port reports document their
bounded measured symbol coverage instead of claiming a full upstream inventory.

### How to read these tables

- **Parity** is the figure the harness itself published in `parity.json`. It is
  reproduced here, never recomputed or rounded up.
- **Compared** is how many cases actually reached a comparison — the
  denominator. **Case files** is how many are checked in. Where the two differ,
  the gap is declared deviations and cases the harness could not run; the note
  under the table says which.
- **Declared deviations** are documented, deliberate differences. They are
  excluded from the denominator and named individually in the harness report, so
  they are visible rather than quietly counted as passes.
- **A high score is not a large surface, and a low one is not a bad port.**
  `markdown` is at **100% CommonMark conformance** (652/652 spec examples,
  byte-exact) while `puppeteer` scores 97.4% of *what it implements* — which is
  the DOM-and-cookies half only, with no CDP, no browser and no JS engine.
- **Some ports beat their upstream.** `yaml`'s parser is 308/308 on accept cases
  and 94/94 on must-fail against the official test suite, where the reference JS
  implementation is 307/308 and 92/94. All of yaml's defects are in its
  *emitter*.
- **The number is a floor where upstream has moved on.** `fastmcp`, `liveview`
  and `oban` are compared against upstreams considerably newer than the ports
  target, so part of the gap is upstream drift rather than port defect. Each
  `COVERAGE.md` says which is which.

### All 104 top-level harnesses

Regenerate a standalone harness with `go test ./parity/<lib>/`. For Zod, JSON Patch, Commander and XML Parser, run the pinned npm oracle documented in the module README, then `node scripts/sync-inrepo-parity.mjs <lib>`. For the next ten standalone ports, run the pinned oracle documented in each module README, then `node scripts/sync-phase-two-parity.mjs <lib>` and `node scripts/sync-inrepo-parity.mjs --projection-only`. The shared reports are in `parity/<lib>/parity.json`. These ten contain 815 cases, 801 compared, 14 declared deviations, and zero observed mismatches; that is not whole-library equivalence.

| Library | Measured against | Parity | Compared | Case files | Declared deviations |
| --- | --- | ---: | ---: | ---: | ---: |
| [turndown](turndown) | `turndown@7.2.5` | **100%** | 53 | 53 | — |
| [csstree](csstree) | `css-tree@3.2.1` | **100%** | 96 | 96 | — |
| [jszip](jszip) | `jszip@3.10.2` | **100%** | 48 | 48 | — |
| [tar](tar) | `tar@8.2.4` | **100%** | 24 | 24 | — |
| [micromatch](micromatch) | `micromatch@4.0.8` | **100%** | 36 | 36 | — |
| [glob](glob) | `glob@15.0.21` | **100%** | 28 | 28 | — |
| [luxon](luxon) | `luxon@3.7.2` | **100%** | 112 | 112 | — |
| [datefns](datefns) | `date-fns@4.4.0` | **100%** | 112 | 112 | — |
| [dayjs](dayjs) | `dayjs@1.11.23` | **100%** | 112 | 112 | — |
| [cronparser](cronparser) | `cron-parser@5.12.1` | **100%** | 48 | 48 | — |
| [icaljs](icaljs) | `ical.js@2.2.1` | **100%** | 31 | 31 | — |
| [mustache](mustache) | `mustache@4.2.0` | **100%** | 38 | 38 | — |
| [ejs](ejs) | `ejs@7.0.2` | **100%** | 33 | 33 | — |
| [fflate](fflate) | `fflate@0.8.4` | **100%** | 191 | 191 | — |
| [pako](pako) | `pako@3.0.3` | **100%** | 182 | 182 | — |
| [nunjucks](nunjucks) | `nunjucks@3.2.5` | **100%** | 47 | 47 | — |
| [liquidjs](liquidjs) | `liquidjs@10.31.2` | **100%** | 48 | 48 | — |
| [json5](json5) | `json5@2.2.3` | **100%** | 54 | 54 | — |
| [jsonc](jsonc) | `jsonc-parser@3.3.1` | **100%** | 37 | 44 | 7 |
| [querystring](querystring) | `query-string@10.0.1` | **100%** | 36 | 36 | — |
| [he](he) | `he@2.0.0` | **100%** | 75 | 75 | — |
| [camelcase](camelcase) | `camelcase@10.0.1` | **100%** | 61 | 61 | — |
| [decamelize](decamelize) | `decamelize@7.0.0` | **100%** | 73 | 73 | — |
| [diff](diff) | `diff@10.0.1` | **100%** | 33 | 33 | — |
| [simple-statistics](simple-statistics) | `simple-statistics@8.0.1` | **100%** | 179 | 179 | — |
| [mathjs](mathjs) | `mathjs@15.3.0` | **100%** | 124 | 124 | — |
| [chroma](chroma) | `chroma-js@3.3.2` | **100%** | 147 | 147 | — |
| [color](color) | `color@5.0.3` | **100%** | 166 | 166 | — |
| [validator](validator) | `validator@13.15.35` | **100%** | 118 | 118 | — |
| [ajv](ajv) | `ajv@8.21.0` | **100%** | 98 | 98 | — |
| [joi](joi) | `joi@18.3.2` | **100%** | 71 | 71 | — |
| [yup](yup) | `yup@1.7.1` | **100%** | 71 | 71 | — |
| [superstruct](superstruct) | `superstruct@2.0.2` | **100%** | 71 | 71 | — |
| [quicklru](quicklru) | `quick-lru@8.0.0` | **100%** | 23 | 23 | — |
| [minimatch](minimatch) | `minimatch@11.0.33` | **100%** | 90 | 90 | — |
| [plimit](plimit) | `p-limit@7.3.3` | **100%** | 33 | 33 | — |
| [uuid](uuid) | `uuid@14.0.3` | **100%** | 50 | 50 | — |
| [nanoid](nanoid) | `nanoid@6.0.2` | **100%** | 32 | 32 | — |
| [lrucache](lrucache) | `lru-cache@11.6.9` | **100%** | 22 | 22 | — |
| [eventemitter3](eventemitter3) | `eventemitter3@5.0.4` | **100%** | 17 | 17 | — |
| [mitt](mitt) | `mitt@3.0.1` | **100%** | 20 | 20 | — |
| [prettybytes](prettybytes) | `pretty-bytes@7.2.0` | **100%** | 68 | 68 | — |
| [humanize-duration](humanize-duration) | `humanize-duration@3.36.1` | **100%** | 55 | 55 | — |
| [filesize](filesize) | `filesize@11.0.45` | **100%** | 57 | 57 | — |
| [dotenv](dotenv) | `dotenv@18.0.10` | **100%** | 37 | 37 | — |
| [ini](ini) | `ini@7.0.0` | **100%** | 45 | 45 | — |
| [papaparse](papaparse) | `papaparse@5.7.2` | **100%** | 41 | 41 | — |
| [bigjs](bigjs) | `big.js@7.0.1` | **100%** | 236 | 236 | — |
| [fractionjs](fractionjs) | `fraction.js@5.3.4` | **100%** | 75 | 75 | — |
| [bignumber](bignumber) | `bignumber.js@11.2.0` | **100%** | 245 | 245 | — |
| [zod](zod) | `zod@4.6.7` | **100%** | 147 | 147 | — |
| [jsonpatch](jsonpatch) | `fast-json-patch@3.1.1` | **100%** | 124 | 146 | 22 |
| [commander](commander) | `commander@14.0.3` | **100%** | 78 | 78 | — |
| [xmlparser](xmlparser) | `fast-xml-parser@5.12.2` | **100%** | 71 | 78 | 7 |
| [decimal](decimal) | `decimal.js@10.6.0` | **100%** | 231 | 232 | 1 |
| [exceljs](exceljs) | `exceljs@4.4.0` | **100%** | 42 | 42 | — |
| [networkx](networkx) | `networkx@3.4.2` | **100%** | 49 | 49 | — |
| [graphql](graphql) | `graphql@16.11.0` | **100%** | 45 | 45 | — |
| [docx](docx) | `docx@9.24.0` | **100%** | 58 | 58 | — |
| [scipy](scipy) | `scipy@1.17.0` | **100%** | 75 | 81 | 6 |
| [sklearn](sklearn) | `scikit-learn@1.8.0` | **100%** | 47 | 48 | 1 |
| [turf](turf) | `@turf/turf@7.5.1` | **100%** | 77 | 78 | 1 |
| [jsonata](jsonata) | `jsonata@2.2.1` | **100%** | 100 | 100 | — |
| [toml](toml) | `Python tomllib 3.12.16` | **100%** | 77 | 82 | 5 |
| [axios](axios) | `axios@1.7.9` | **100%** | 149 | 151 | 2 |
| [passport](passport) | `passport@0.7.0+passport-local@1.0.0+p…` | **100%** | 72 | 74 | 2 |
| [sequelize](sequelize) | `sequelize@6.37.8` | **100%** | 58 | 61 | 3 |
| [react](react) | `react@19.2.7 react-dom@19.2.7` | **99.8%** | 475 | 483 | 8 |
| [cheerio](cheerio) | `cheerio@1.0.0` | **99.3%** | 308 | 317 | 9 |
| [express](express) | `express@4.21.2` | **98.9%** | 184 | 184 | 1 |
| [sled](sled) | `sled@0.34.7` | **98.5%** | 65 | 70 | 5 |
| [markdown](markdown) | `commonmark@0.31.2` | **97.4%** | 701 | 701 | — |
| [puppeteer](puppeteer) | `cheerio@1.0.0 + tough-cookie@5.1.2 + …` | **97.4%** | 190 | 197 | 7 |
| [lodash](lodash) | `lodash@4.17.21` | **97.3%** | 602 | 624 | 22 |
| [gltf](gltf) | `@gltf-transform/core@4.2.1+gltf-valid…` | **97%** | 101 | 101 | — |
| [socket.io](socket.io) | `engine.io-parser@5.2.3; socket.io-par…` | **97%** | 165 | 165 | 5 |
| [numpy](numpy) | `numpy@2.2.6` | **96.3%** | 297 | 301 | 4 |
| [jose](jose) | `jose@5.9.6` | **96.2%** | 157 | 157 | — |
| [jwt](jwt) | `jsonwebtoken@9.0.2` | **94.1%** | 152 | 155 | 3 |
| [moment](moment) | `moment@2.30.1` | **93.9%** | 1726 | 1731 | 5 |
| [yaml](yaml) | `yaml@2.6.1+yaml-test-suite@da267a5c47…` | **93%** | 1064 | 1071 | 7 |
| [jest](jest) | `expect@29.7.0; expect@29.7.0 + jest-m…` | **90.9%** | 342 | 369 | 27 |
| [algebra](algebra) | `sympy@1.14.0` | **90.8%** | 292 | 292 | — |
| [jq](jq) | `jq@1.7.1` | **89.7%** | 561 | 574 | 13 |
| [handlebars](handlebars) | `handlebars@4.7.8` | **87.7%** | 236 | 236 | — |
| [chalk](chalk) | `chalk@5.3.0` | **85.8%** | 674 | 680 | 6 |
| [rrule](rrule) | `python-dateutil@2.9.0.post0` | **85.8%** | 261 | 261 | — |
| [oban](oban) | `oban@2.23.1` | **82.4%** | 165 | 165 | — |
| [pandas](pandas) | `pandas==2.3.3` | **80.6%** | 216 | 217 | 1 |
| [opencv](opencv) | `opencv-python@4.11.0` | **77.6%** | 750 | 751 | 1 |
| [lucene](lucene) | `lucene@9.11.1` | **75.5%** | 237 | 237 | — |
| [liveview](liveview) | `phoenix_live_view@1.2.9` | **73.4%** | 94 | 94 | — |
| [streamlit](streamlit) | `streamlit==1.61.1` | **72.7%** | 55 | 55 | — |
| [prisma](prisma) | `prisma@5.22.0` | **72.3%** | 112 | 112 | — |
| [quartz](quartz) | `org.quartz-scheduler:quartz@2.5.0` | **70.2%** | 225 | 225 | — |
| [sqlite](sqlite) | `sqlite3@3.45.3` | **69.2%** | 428 | 428 | — |
| [morgan](morgan) | `morgan@1.10.0` | **67.3%** | 98 | 98 | — |
| [redis](redis) | `redis-server@8.2.2` | **66.7%** | 93 | 93 | — |
| [sharp](sharp) | `sharp@0.33.5` | **65.1%** | 327 | 327 | — |
| [matplotlib](matplotlib) | `matplotlib@3.10.0` | **59.2%** | 103 | 103 | — |
| [migrate](migrate) | `rails/rails activerecord@8.0.2 (sqlit…` | **51.2%** | 86 | 86 | — |
| [fastmcp](fastmcp) | `fastmcp@3.4.6` | **50%** | 110 | 110 | — |
| [pdfkit](pdfkit) | `pdfkit@0.15.1` | **6.7%** | 119 | 119 | — |
| [nodemailer](nodemailer) | `nodemailer@6.9.16` | **0%** | 8 | 86 | — |

Two rows need their footnote, and both are cases where a *single* systematic
difference dominates the strict score:

- **`nodemailer` — 0%, and the denominator is 8, not 86.** The port always uses
  quoted-printable and always emits an empty `Subject`, which fails every
  compared case on the canonical-MIME-tree comparison. With those two
  divergences masked, *structural* parity is **87.5%** (7 of 8). Note the
  counters: the last run compared only **8** of the 86 checked-in case files, so
  read this as thin coverage with a known systematic bug, not as 86 failures.
- **`pdfkit` — 6.7% strict, 43.7% structural.** It emits no AFM pair kerning and
  differs on six systematic details (header version, `/Info` dates, trailer
  `/ID`, the `/ProcSet` array, `cs`+`scn` vs `rg`/`g`/`k` colour spelling, and
  `q`/`Q`/`cm` bookkeeping). Masking those six leaves 52 of 119 matching. The
  strict number is the honest headline; the structural one is what is left to fix
  once the systematic difference is addressed.

Three more reading notes, so the columns are not over-read:

- **`markdown`** publishes two figures. The 97.4% above is parity against the
  `commonmark` reference implementation across all 701 cases; its **CommonMark
  0.31.2 spec conformance is 652/652 — 100%, byte-exact**, and so is upstream's.
- **`cheerio`, `axios`, `passport`, `sequelize`, `puppeteer`, `lodash`, `jwt`**
  and others show **Compared** below **Case files** because their declared
  deviations are subtracted from the denominator. The three at 100% are 100% *of
  what was compared* — 72 of 74, 149 of 151, 58 of 61 — not of everything
  checked in.
- **`jest`** is measured against `expect@29.7.0` and `jest-mock@29.7.0` rather
  than the whole test runner: the matcher and mock surface is the part that has a
  meaningful Go analogue.

### The 36 nested harnesses

Several libraries carry subpackages that are ports of a **different upstream
package** and are separately importable, so they get their own harness and their
own score. `express/qs` is measured against npm `qs`, not against express;
`socket.io/engineio` against `engine.io`; `chalk/figlet` against `figlet`. This
is a real and easily-missed part of the coverage story: it is 5,138 checked-in
cases, 4,971 of them compared, on top of the top-level numbers.

**Every one of the 36 is at 100% of its compared cases**, with 167 declared
deviations across them.

<details>
<summary>All 36 nested harnesses, with the upstream each is measured against</summary>

| Parent | Package | Ports | Parity | Compared | Devs |
| --- | --- | --- | ---: | ---: | ---: |
| [chalk](chalk) | [`figlet`](chalk/figlet) | `figlet@1.11.4` | 100% | 191 | 7 |
| [chalk](chalk) | [`prompts`](chalk/prompts) | `prompts@2.4.2` | 100% | 91 | 7 |
| [express](express) | [`accepts`](express/accepts) | `accepts@1.3.8` | 100% | 117 | — |
| [express](express) | [`bytes`](express/bytes) | `bytes@3.1.2` | 100% | 218 | 12 |
| [express](express) | [`camelcase`](express/camelcase) | `camelcase@9.0.0` | 100% | 260 | — |
| [express](express) | [`contenttype`](express/contenttype) | `content-type@1.0.5` | 100% | 76 | — |
| [express](express) | [`cookiesignature`](express/cookiesignature) | `cookie-signature@1.2.2` | 100% | 54 | — |
| [express](express) | [`deburr`](express/deburr) | `lodash@4.17.21` | 100% | 81 | — |
| [express](express) | [`escapehtml`](express/escapehtml) | `escape-html@1.0.3` | 100% | 36 | — |
| [express](express) | [`escaperegexp`](express/escaperegexp) | `escape-string-regexp@5.0.0` | 100% | 61 | — |
| [express](express) | [`filesize`](express/filesize) | `filesize@11.0.22` | 100% | 188 | — |
| [express](express) | [`htmlentities`](express/htmlentities) | `html-entities@2.6.0` | 100% | 110 | 3 |
| [express](express) | [`jsonwebtoken`](express/jsonwebtoken) | `jsonwebtoken@9.0.3` | 100% | 120 | 9 |
| [express](express) | [`jwtdecode`](express/jwtdecode) | `jwt-decode@4.0.0` | 100% | 45 | 4 |
| [express](express) | [`kebabcase`](express/kebabcase) | `change-case@5.4.4` | 100% | 102 | — |
| [express](express) | [`keygrip`](express/keygrip) | `keygrip@1.1.0` | 100% | 63 | 2 |
| [express](express) | [`mimetypes`](express/mimetypes) | `mime-types@2.1.35` | 100% | 188 | — |
| [express](express) | [`ms`](express/ms) | `ms@4.0.0-nightly.202508271359` | 100% | 178 | 2 |
| [express](express) | [`nanoid`](express/nanoid) | `nanoid@6.0.1` | 100% | 123 | 3 |
| [express](express) | [`negotiator`](express/negotiator) | `negotiator@0.6.3` | 100% | 142 | — |
| [express](express) | [`otpauth`](express/otpauth) | `otpauth@9.5.1` | 100% | 158 | 6 |
| [express](express) | [`pluralize`](express/pluralize) | `pluralize@8.0.0` | 100% | 450 | 14 |
| [express](express) | [`prettybytes`](express/prettybytes) | `pretty-bytes@7.1.1` | 100% | 187 | 3 |
| [express](express) | [`qs`](express/qs) | `qs@6.15.3` | 100% | 268 | 3 |
| [express](express) | [`sanitizehtml`](express/sanitizehtml) | `sanitize-html@2.17.6` | 100% | 223 | 10 |
| [express](express) | [`semver`](express/semver) | `semver@7.8.5` | 100% | 313 | 7 |
| [express](express) | [`slugify`](express/slugify) | `slugify@1.6.9` | 100% | 70 | 5 |
| [express](express) | [`statuses`](express/statuses) | `statuses@2.0.1` | 100% | 141 | 1 |
| [express](express) | [`striptags`](express/striptags) | `striptags@3.2.0` | 100% | 109 | 7 |
| [express](express) | [`typeis`](express/typeis) | `type-is@1.6.18` | 100% | 105 | — |
| [passport](passport) | [`httpauth`](passport/httpauth) | `http-auth-utils@7.0.1` | 100% | 114 | 31 |
| [passport](passport) | [`otpauth`](passport/otpauth) | `otpauth@9.5.1` | 100% | 99 | 8 |
| [passport](passport) | [`pkce`](passport/pkce) | `pkce-challenge@6.0.0` | 100% | 42 | 7 |
| [passport](passport) | [`pwhash`](passport/pwhash) | `pbkdf2@3.1.6` | 100% | 57 | 5 |
| [socket.io](socket.io) | [`client`](socket.io/client) | `socket.io-client@4.8.1; socket.…` | 100% | 95 | 6 |
| [socket.io](socket.io) | [`engineio`](socket.io/engineio) | `engine.io-parser@5.2.3; engine.…` | 100% | 96 | 5 |

</details>

`d3` and `reactcli` do not yet have top-level parity reports. Both have
standalone tests and runnable examples; D3 needs a dedicated upstream comparison
harness, and React CLI is a first-party command-line tool rather than a port
with a directly equivalent upstream API. No parity percentage is invented for
either.

---

## Documentation

Three places, in increasing depth:

1. **[The website](https://go-malcolms-projects-18e573c3.vercel.app)** — a home
   grid, then a tab per library with an inline API reference and
   upstream-vs-Go comparisons, plus How-to, FAQ, AI and About pages.
2. **pkg.go.dev** — every published library's real godoc, linked from its badge
   in the tables above.
3. **The repository itself** — each library root has a `README.md`, every
   nested package has one, and each library that declares deliberate differences
   from upstream has an `API-DEVIATIONS.md` beside it. `parity/<lib>/COVERAGE.md`
   is the symbol-by-symbol audit.

The site renders each library's Go API reference **inline** — package-by-package
types, functions, methods, constants and runnable examples — generated from
source by a stdlib-only `go/doc` tool ([`gendocs`](gendocs)) into
`public/docs/<lib>.json`. All 106 library API references are published on the production site.

---

## Examples

[`examples/`](examples) holds **106 standalone, runnable programs — one per
library** — and each is a module of its own that consumes the library **from the
proxy, with no `replace` directive**, exactly as an outside user would. That is
the point: they prove the *published* module works, not just the working tree.

```sh
cd examples/algebra
GOWORK=off go mod tidy
GOWORK=off go run .
```

Each example's README records the module version it resolved to, so a run that
silently picked up a pseudo-version instead of a real tag is visible. The
18 earlier examples and 50 expansion examples were individually resolved, built and executed.

Examples also feed the site's searchable example corpus and documentation
assistant. View the current deployed corpus count via
[production health](https://go-malcolms-projects-18e573c3.vercel.app/api/health).

---

## Developing across libraries

[`go.work`](go.work) is **committed** and lists every library plus the collection’s internal
tooling modules (`gendocs`, `genparity`, `parity`), so code here resolves imports
to the local checkouts — no publishing round-trip when you change two libraries
at once.

> A `use` directive pointing at a directory with no `go.mod` makes *every* `go`
> command in the repo fail, so an un-fetched submodule breaks the workspace
> rather than being skipped. Run `git submodule update --init` followed by
> `git -C react submodule update --init -- reactcli` before using the
> workspace. **Do not use recursive checkout**: some library web folders
> vendor this collection, creating a cycle.
> If upgrading an older clone, the old top-level `reactcli/` checkout is no
> longer a workspace member. Preserve or archive any local changes there; use
> `react/reactcli/` for future development.

The repo root is intentionally **not** itself a Go module, so build with explicit
paths rather than a bare `go build ./...`:

```sh
go build ./express/... ./passport/...     # any subset of members
(cd algebra && go test ./...)             # a member's own suite
go test ./parity/express/                 # re-measure one library
go test ./parity/express/nested/qs/       # re-measure one nested package
go run  ./gendocs                         # regenerate public/docs/<lib>.json
```

---

## Pipelines

CI is split into focused, independently-badged workflows so a failure points
straight at the suite that broke:

| Workflow | What it does |
| --- | --- |
| [Library Tests](.github/workflows/library-tests.yml) | sharded build and race-test coverage of top-level workspace libraries, plus example modules; scheduled runs also check the latest upstream submodule commits |
| [Phase-two Ports](.github/workflows/phase-two-ports.yml) | isolated build, vet, race tests, pinned real-upstream oracle and shared parity consistency for the next ten standalone modules |
| [Go Workspace](.github/workflows/go-workspace.yml) | verifies every `go.work` member is checked out and builds |
| [Cross-compile](.github/workflows/cross-compile.yml) | builds across a GOOS/GOARCH matrix |
| [Web Unit](.github/workflows/web-unit.yml) | Vitest component tests plus a TypeScript type-check for the site |
| [Web E2E](.github/workflows/web-e2e.yml) | the Playwright device sweep against a production build |
| [Vercel](.github/workflows/vercel.yml) | checks committed parity artifacts, deploys the source-free collection website and reindexes symbols |
| [Live parity](.github/workflows/live-parity.yml) | executes pinned upstream runtimes and the checked-out Go ports against the same cases |
| [Playground image](.github/workflows/playground-image.yml) | builds, smoke-tests and publishes the shared Go sandbox container |
| [Parity (reusable)](.github/workflows/parity-reusable.yml) | the central `workflow_call` every library's own `parity.yml` routes through |
| [Parity advisories](.github/workflows/parity-advisories.yml) | turns declared security findings in a parity report into draft advisories |
| [Sync submodules](.github/workflows/sync-submodules.yml) | keeps the pinned submodule commits moving with their default branches |

Workspace build workflows use the Go version declared in `go.work`; standalone
module workflows can use their own `go.mod`. The playground image has an
independently pinned Go toolchain.

Each library repo runs its own `go-test.yml` / `parity.yml` — that is the badge
in its row above.

---

## The website

The Next.js 15 (App Router, React 19) site that documents the family lives at the
repo root and deploys to Vercel. The production CI workflow uploads the
collection without submodule source trees, builds from committed API and parity
artifacts, and regenerates the example corpus. It does not require a recursive
clone or local Vercel environment files.

Production health verifies the catalog, symbol count, API data and example
corpus: [`/api/health`](https://go-malcolms-projects-18e573c3.vercel.app/api/health).

### Playground

The shared [Go playground image](docker/playground-go/Dockerfile) uses Go
1.25.2 (Linux amd64) and is published to Vercel Container Registry by the
[playground workflow](.github/workflows/playground-image.yml). All ten previous
ports have passed real Vercel Sandbox execution, with module dependencies
resolved before switching off the sandbox network. D3 and React passed the
same runtime check. React CLI installs and runs locally, but its cold build
can exceed the sandbox execution limit.

Public AI code execution is opt-in via `CHAT_SANDBOX_ENABLED`; it is currently
disabled in production. The published example programs remain available to
run locally, and the documentation and parity pages remain live.

### Local website development

```sh
pnpm install        # requires FONTAWESOME_PACKAGE_TOKEN — see below
pnpm dev
pnpm typecheck && pnpm test
pnpm build
```

**`FONTAWESOME_PACKAGE_TOKEN` is required to install.** [`.npmrc`](.npmrc)
points the `@awesome.me` and `@fortawesome` scopes at the Font Awesome Pro
registry, and `package.json` depends on `@awesome.me/kit-61a008692d`. Without the
token in your environment, pnpm prints

```
Failed to replace env in config: ${FONTAWESOME_PACKAGE_TOKEN}
```

on every command and `pnpm install` will 401 on a cold store — an existing
`node_modules`/store cache keeps working, which is why the warning often looks
harmless. Export it before installing:

```sh
export FONTAWESOME_PACKAGE_TOKEN=…      # Font Awesome account → Kits → package token
```

In CI it comes from the `FONTAWESOME_PACKAGE_TOKEN` Actions secret; on Vercel it
is a project environment variable. See [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) has the workflow. The two rules that matter
most here:

- **Add a new library as its own published repository.** Register it as a Git
  submodule, update `go.work`, the catalog, API docs, examples and parity data;
  never copy its source tree into the collection.
- **Do not hand-write a parity expectation.** If you cannot get the case from
  upstream, the case does not go in. A recorded upstream answer is fine and is
  labelled `"mode": "golden"`; a guess is not.
- **A difference from upstream is either a bug or an entry in
  `API-DEVIATIONS.md`.** There is no third option.

## Security

Vulnerability reporting and the automated-scanning inventory are in
[SECURITY.md](SECURITY.md).

## License

MIT. Each library is an independent re-implementation and is **not** affiliated
with or endorsed by the original projects. Upstream names are used only to say
what is being ported and what the score is measured against.
