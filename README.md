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
[![Cloudflare deploy](https://github.com/malcolmston/go/actions/workflows/cloudflare-deploy.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/cloudflare-deploy.yml)
[![Live parity](https://github.com/malcolmston/go/actions/workflows/live-parity.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/live-parity.yml)
[![Cloudflare parity images](https://github.com/malcolmston/go/actions/workflows/cloudflare-parity-images.yml/badge.svg)](https://github.com/malcolmston/go/actions/workflows/cloudflare-parity-images.yml)

[![Release](https://img.shields.io/github/v/tag/malcolmston/go?sort=semver&label=release)](https://github.com/malcolmston/go/releases)
[![Libraries](https://img.shields.io/badge/libraries-106-blue)](#the-libraries)
[![Runnable examples](https://img.shields.io/badge/runnable%20examples-106-blue)](#examples)
[![Parity harnesses](https://img.shields.io/badge/parity%20harnesses-140-blue)](#measured-parity)
[![License: MIT](https://img.shields.io/github/license/malcolmston/go)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Docs](https://img.shields.io/badge/docs-GoPorted-2f9bff)](https://goported.com)
[![Git](https://img.shields.io/badge/Git-GoPorted-0969da)](https://git.goported.com)
[![Go Registry](https://img.shields.io/badge/Go-registry-00ADD8)](https://repository.goported.com)
[![REST API](https://img.shields.io/badge/REST-API-0969da)](https://api.goported.com/openapi.json)
[![MCP](https://img.shields.io/badge/MCP-server-0969da)](https://mcp.goported.com/health)
[![PortCI](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci)

**[Website & full API docs →](https://goported.com)** · **[Developers](https://goported.com/developers)** · **[How-to](https://goported.com/howto)**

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

Use one library. This is the normal case, and this repo is not involved. Public module paths use `goported.com/<library>`. Browse source and tags in [GoPorted Git](https://git.goported.com) and published versions in the [GoPorted registry](https://goported.com/repository). Existing GitHub repositories remain during migration; the website collection stays on GitHub. If upgrading from an earlier GitHub-path release, replace the old imports and requirements and run `go mod tidy`. Previously published tags retain their original import paths; new tags declare the GoPorted path.

```sh
export GOPROXY=https://repository.goported.com,https://proxy.golang.org,direct
go get goported.com/express
go get goported.com/algebra
go get goported.com/socketio   # note: no dot — see the naming note below
```

```go
import (
	"goported.com/express"
	"goported.com/express/middleware/cors"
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

> **Naming.** Standalone libraries use `goported.com/<name>` for current releases; legacy tags may retain the original GitHub module path.
> All fourteen recent ports use standalone module paths (tagged `v0.1.0`),
> as do D3, React and React CLI. Update old nested imports to the published
> standalone path. The `socket.io/` directory is
> **`goported.com/socketio`**, because a module path cannot carry the
> dot. `go.mod` is always the authority.

---

## The libraries

Grouped by the ecosystem they port from. Each row links to the library, names
its upstream, and links to its GoPorted registry release, pkg.go.dev reference,
PortCI runs and (where listed) its license. Version badges read the registry
`@latest` metadata; the neutral PortCI badge links to actual run records rather
than claiming a passing status.

### Node.js & npm (85)

| Library | Ports | |
| --- | --- | --- |
| [`turndown`](https://git.goported.com/repo/turndown) | **mixmark-io/turndown** — Convert selected HTML elements into Markdown | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fturndown%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/turndown/@latest) [![reference](https://pkg.go.dev/badge/goported.com/turndown.svg)](https://pkg.go.dev/goported.com/turndown) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`csstree`](https://git.goported.com/repo/csstree) | **csstree/csstree** — Parse and generate supported CSS syntax | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fcsstree%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/csstree/@latest) [![reference](https://pkg.go.dev/badge/goported.com/csstree.svg)](https://pkg.go.dev/goported.com/csstree) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`jszip`](https://git.goported.com/repo/jszip) | **Stuk/jszip** — Create and read ZIP archives | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fjszip%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/jszip/@latest) [![reference](https://pkg.go.dev/badge/goported.com/jszip.svg)](https://pkg.go.dev/goported.com/jszip) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`tar`](https://git.goported.com/repo/tar) | **isaacs/node-tar** — Create and read TAR archives | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Ftar%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/tar/@latest) [![reference](https://pkg.go.dev/badge/goported.com/tar.svg)](https://pkg.go.dev/goported.com/tar) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`micromatch`](https://git.goported.com/repo/micromatch) | **micromatch/micromatch** — Match and filter pathname strings with glob patterns | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fmicromatch%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/micromatch/@latest) [![reference](https://pkg.go.dev/badge/goported.com/micromatch.svg)](https://pkg.go.dev/goported.com/micromatch) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`glob`](https://git.goported.com/repo/glob) | **isaacs/node-glob** — Find files matching glob patterns | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fglob%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/glob/@latest) [![reference](https://pkg.go.dev/badge/goported.com/glob.svg)](https://pkg.go.dev/goported.com/glob) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`luxon`](https://git.goported.com/repo/luxon) | **moment/luxon** — Date and time arithmetic and formatting | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fluxon%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/luxon/@latest) [![reference](https://pkg.go.dev/badge/goported.com/luxon.svg)](https://pkg.go.dev/goported.com/luxon) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`datefns`](https://git.goported.com/repo/datefns) | **date-fns/date-fns** — Date arithmetic and calendar utilities | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fdatefns%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/datefns/@latest) [![reference](https://pkg.go.dev/badge/goported.com/datefns.svg)](https://pkg.go.dev/goported.com/datefns) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`dayjs`](https://git.goported.com/repo/dayjs) | **iamkun/dayjs** — Date parsing, arithmetic and formatting | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fdayjs%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/dayjs/@latest) [![reference](https://pkg.go.dev/badge/goported.com/dayjs.svg)](https://pkg.go.dev/goported.com/dayjs) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`cronparser`](https://git.goported.com/repo/cronparser) | **harrisiirak/cron-parser** — Parse cron schedules and calculate occurrences | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fcronparser%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/cronparser/@latest) [![reference](https://pkg.go.dev/badge/goported.com/cronparser.svg)](https://pkg.go.dev/goported.com/cronparser) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`icaljs`](https://git.goported.com/repo/icaljs) | **kewisch/ical.js** — Parse and serialize calendar data | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Ficaljs%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/icaljs/@latest) [![reference](https://pkg.go.dev/badge/goported.com/icaljs.svg)](https://pkg.go.dev/goported.com/icaljs) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`mustache`](https://git.goported.com/repo/mustache) | **janl/mustache.js** — Logic-light text templates | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fmustache%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/mustache/@latest) [![reference](https://pkg.go.dev/badge/goported.com/mustache.svg)](https://pkg.go.dev/goported.com/mustache) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`ejs`](https://git.goported.com/repo/ejs) | **mde/ejs** — Scoped static and interpolated templates | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fejs%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/ejs/@latest) [![reference](https://pkg.go.dev/badge/goported.com/ejs.svg)](https://pkg.go.dev/goported.com/ejs) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`fflate`](https://git.goported.com/repo/fflate) | **101arrowz/fflate** — Compress and decompress supported formats | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Ffflate%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/fflate/@latest) [![reference](https://pkg.go.dev/badge/goported.com/fflate.svg)](https://pkg.go.dev/goported.com/fflate) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`pako`](https://git.goported.com/repo/pako) | **nodeca/pako** — Deflate and inflate data | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fpako%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/pako/@latest) [![reference](https://pkg.go.dev/badge/goported.com/pako.svg)](https://pkg.go.dev/goported.com/pako) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`nunjucks`](https://git.goported.com/repo/nunjucks) | **mozilla/nunjucks** — Scoped template rendering | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fnunjucks%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/nunjucks/@latest) [![reference](https://pkg.go.dev/badge/goported.com/nunjucks.svg)](https://pkg.go.dev/goported.com/nunjucks) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`liquidjs`](https://git.goported.com/repo/liquidjs) | **harttle/liquidjs** — Scoped Liquid template rendering | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fliquidjs%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/liquidjs/@latest) [![reference](https://pkg.go.dev/badge/goported.com/liquidjs.svg)](https://pkg.go.dev/goported.com/liquidjs) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`json5`](https://git.goported.com/repo/json5) | **json5/json5** — Parse JSON5 configuration values | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fjson5%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/json5/@latest) [![reference](https://pkg.go.dev/badge/goported.com/json5.svg)](https://pkg.go.dev/goported.com/json5) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`jsonc`](https://git.goported.com/repo/jsonc) | **microsoft/node-jsonc-parser** — Read JSON with comments and optional trailing commas | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fjsonc%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/jsonc/@latest) [![reference](https://pkg.go.dev/badge/goported.com/jsonc.svg)](https://pkg.go.dev/goported.com/jsonc) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`querystring`](https://git.goported.com/repo/querystring) | **sindresorhus/query-string** — Parse and encode URL queries with repeated keys | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fquerystring%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/querystring/@latest) [![reference](https://pkg.go.dev/badge/goported.com/querystring.svg)](https://pkg.go.dev/goported.com/querystring) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`he`](https://git.goported.com/repo/he) | **mathiasbynens/he** — Encode, decode and escape HTML entities | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fhe%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/he/@latest) [![reference](https://pkg.go.dev/badge/goported.com/he.svg)](https://pkg.go.dev/goported.com/he) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`camelcase`](https://git.goported.com/repo/camelcase) | **sindresorhus/camelcase** — Convert words to camel case or Pascal case | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fcamelcase%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/camelcase/@latest) [![reference](https://pkg.go.dev/badge/goported.com/camelcase.svg)](https://pkg.go.dev/goported.com/camelcase) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`decamelize`](https://git.goported.com/repo/decamelize) | **sindresorhus/decamelize** — Convert camel-cased names into delimited words | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fdecamelize%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/decamelize/@latest) [![reference](https://pkg.go.dev/badge/goported.com/decamelize.svg)](https://pkg.go.dev/goported.com/decamelize) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`diff`](https://git.goported.com/repo/diff) | **kpdecker/jsdiff** — Compute grouped character and line edit differences | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fdiff%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/diff/@latest) [![reference](https://pkg.go.dev/badge/goported.com/diff.svg)](https://pkg.go.dev/goported.com/diff) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`simple-statistics`](https://git.goported.com/repo/simple-statistics) | **simple-statistics/simple-statistics** — Finite-sample descriptive statistics and regression | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fsimple-statistics%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/simple-statistics/@latest) [![reference](https://pkg.go.dev/badge/goported.com/simple-statistics.svg)](https://pkg.go.dev/goported.com/simple-statistics) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`mathjs`](https://git.goported.com/repo/mathjs) | **josdejong/mathjs** — Selected scalar, vector and matrix mathematics | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fmathjs%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/mathjs/@latest) [![reference](https://pkg.go.dev/badge/goported.com/mathjs.svg)](https://pkg.go.dev/goported.com/mathjs) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`chroma`](https://git.goported.com/repo/chroma) | **gka/chroma.js** — RGB/HSL colors, luminance, mixing and scales | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fchroma%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/chroma/@latest) [![reference](https://pkg.go.dev/badge/goported.com/chroma.svg)](https://pkg.go.dev/goported.com/chroma) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`color`](https://git.goported.com/repo/color) | **Qix-/color** — RGB/HSL color transformation and mixing | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fcolor%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/color/@latest) [![reference](https://pkg.go.dev/badge/goported.com/color.svg)](https://pkg.go.dev/goported.com/color) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`validator`](https://git.goported.com/repo/validator) | **validatorjs/validator.js** — Validate common string formats and predicates | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fvalidator%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/validator/@latest) [![reference](https://pkg.go.dev/badge/goported.com/validator.svg)](https://pkg.go.dev/goported.com/validator) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`ajv`](https://git.goported.com/repo/ajv) | **ajv-validator/ajv** — JSON Schema validation for core draft-07 constraints | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fajv%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/ajv/@latest) [![reference](https://pkg.go.dev/badge/goported.com/ajv.svg)](https://pkg.go.dev/goported.com/ajv) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`joi`](https://git.goported.com/repo/joi) | **hapijs/joi** — Composable strict data validation | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fjoi%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/joi/@latest) [![reference](https://pkg.go.dev/badge/goported.com/joi.svg)](https://pkg.go.dev/goported.com/joi) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`yup`](https://git.goported.com/repo/yup) | **jquense/yup** — Composable strict typed data validation | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fyup%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/yup/@latest) [![reference](https://pkg.go.dev/badge/goported.com/yup.svg)](https://pkg.go.dev/goported.com/yup) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`superstruct`](https://git.goported.com/repo/superstruct) | **ianstormtaylor/superstruct** — Composable strict data validation | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fsuperstruct%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/superstruct/@latest) [![reference](https://pkg.go.dev/badge/goported.com/superstruct.svg)](https://pkg.go.dev/goported.com/superstruct) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`quicklru`](https://git.goported.com/repo/quicklru) | **sindresorhus/quick-lru** — Bounded two-generation generic cache | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fquicklru%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/quicklru/@latest) [![reference](https://pkg.go.dev/badge/goported.com/quicklru.svg)](https://pkg.go.dev/goported.com/quicklru) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`minimatch`](https://git.goported.com/repo/minimatch) | **isaacs/minimatch** — Glob matching for path strings | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fminimatch%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/minimatch/@latest) [![reference](https://pkg.go.dev/badge/goported.com/minimatch.svg)](https://pkg.go.dev/goported.com/minimatch) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`plimit`](https://git.goported.com/repo/plimit) | **sindresorhus/p-limit** — Bound concurrent task execution | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fplimit%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/plimit/@latest) [![reference](https://pkg.go.dev/badge/goported.com/plimit.svg)](https://pkg.go.dev/goported.com/plimit) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`uuid`](https://git.goported.com/repo/uuid) | **uuidjs/uuid** — Canonical UUID parsing, validation and creation. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fuuid%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/uuid/@latest) [![reference](https://pkg.go.dev/badge/goported.com/uuid.svg)](https://pkg.go.dev/goported.com/uuid) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`nanoid`](https://git.goported.com/repo/nanoid) | **ai/nanoid** — Cryptographically secure compact identifier generation. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fnanoid%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/nanoid/@latest) [![reference](https://pkg.go.dev/badge/goported.com/nanoid.svg)](https://pkg.go.dev/goported.com/nanoid) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`lrucache`](https://git.goported.com/repo/lrucache) | **isaacs/node-lru-cache** — Bounded generic cache with least-recently-used eviction. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Flrucache%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/lrucache/@latest) [![reference](https://pkg.go.dev/badge/goported.com/lrucache.svg)](https://pkg.go.dev/goported.com/lrucache) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`eventemitter3`](https://git.goported.com/repo/eventemitter3) | **primus/eventemitter3** — Synchronous event emission and ordered subscriptions. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Feventemitter3%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/eventemitter3/@latest) [![reference](https://pkg.go.dev/badge/goported.com/eventemitter3.svg)](https://pkg.go.dev/goported.com/eventemitter3) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`mitt`](https://git.goported.com/repo/mitt) | **developit/mitt** — Small synchronous event bus with wildcard listeners. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fmitt%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/mitt/@latest) [![reference](https://pkg.go.dev/badge/goported.com/mitt.svg)](https://pkg.go.dev/goported.com/mitt) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`prettybytes`](https://git.goported.com/repo/prettybytes) | **sindresorhus/pretty-bytes** — Human-readable byte count formatting. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fprettybytes%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/prettybytes/@latest) [![reference](https://pkg.go.dev/badge/goported.com/prettybytes.svg)](https://pkg.go.dev/goported.com/prettybytes) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`humanize-duration`](https://git.goported.com/repo/humanize-duration) | **EvanHahn/HumanizeDuration.js** — Readable formatting for durations in milliseconds. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fhumanize-duration%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/humanize-duration/@latest) [![reference](https://pkg.go.dev/badge/goported.com/humanize-duration.svg)](https://pkg.go.dev/goported.com/humanize-duration) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`filesize`](https://git.goported.com/repo/filesize) | **avoidwork/filesize.js** — Configurable human-readable file-size formatting. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Ffilesize%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/filesize/@latest) [![reference](https://pkg.go.dev/badge/goported.com/filesize.svg)](https://pkg.go.dev/goported.com/filesize) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`dotenv`](https://git.goported.com/repo/dotenv) | **motdotla/dotenv** — Parse local environment-file text without mutating process state. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fdotenv%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/dotenv/@latest) [![reference](https://pkg.go.dev/badge/goported.com/dotenv.svg)](https://pkg.go.dev/goported.com/dotenv) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`ini`](https://git.goported.com/repo/ini) | **npm/ini** — Read and write INI configuration as nested Go values. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fini%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/ini/@latest) [![reference](https://pkg.go.dev/badge/goported.com/ini.svg)](https://pkg.go.dev/goported.com/ini) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`papaparse`](https://git.goported.com/repo/papaparse) | **mholt/PapaParse** — Parse and serialize CSV rows using an explicit dialect. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fpapaparse%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/papaparse/@latest) [![reference](https://pkg.go.dev/badge/goported.com/papaparse.svg)](https://pkg.go.dev/goported.com/papaparse) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`bigjs`](https://git.goported.com/repo/bigjs) | **MikeMcl/big.js** — Finite decimal arithmetic with explicit precision and rounding. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fbigjs%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/bigjs/@latest) [![reference](https://pkg.go.dev/badge/goported.com/bigjs.svg)](https://pkg.go.dev/goported.com/bigjs) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`fractionjs`](https://git.goported.com/repo/fractionjs) | **rawify/Fraction.js** — Exact rational fraction arithmetic. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Ffractionjs%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/fractionjs/@latest) [![reference](https://pkg.go.dev/badge/goported.com/fractionjs.svg)](https://pkg.go.dev/goported.com/fractionjs) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`bignumber`](https://git.goported.com/repo/bignumber) | **MikeMcl/bignumber.js** — Finite arbitrary precision decimal arithmetic. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fbignumber%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/bignumber/@latest) [![reference](https://pkg.go.dev/badge/goported.com/bignumber.svg)](https://pkg.go.dev/goported.com/bignumber) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`express`](https://git.goported.com/repo/express) | **expressjs/express** — the framework, plus ~95 npm utility ports | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fexpress%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/express/@latest) [![reference](https://pkg.go.dev/badge/goported.com/express.svg)](https://pkg.go.dev/goported.com/express) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/express?path=LICENSE&view=file) |
| [`socket.io`](https://git.goported.com/repo/socketio) | **socketio/socket.io** — server, client and the engine.io transport | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fsocketio%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/socketio/@latest) [![reference](https://pkg.go.dev/badge/goported.com/socketio.svg)](https://pkg.go.dev/goported.com/socketio) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/socketio?path=LICENSE&view=file) |
| [`passport`](https://git.goported.com/repo/passport) | **jaredhanson/passport** — plus 154 strategies | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fpassport%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/passport/@latest) [![reference](https://pkg.go.dev/badge/goported.com/passport.svg)](https://pkg.go.dev/goported.com/passport) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/passport?path=LICENSE&view=file) |
| [`morgan`](https://git.goported.com/repo/morgan) | **expressjs/morgan** — HTTP request logging middleware | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fmorgan%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/morgan/@latest) [![reference](https://pkg.go.dev/badge/goported.com/morgan.svg)](https://pkg.go.dev/goported.com/morgan) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/morgan?path=LICENSE&view=file) |
| [`axios`](https://git.goported.com/repo/axios) | **axios/axios** — promise-shaped HTTP client | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Faxios%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/axios/@latest) [![reference](https://pkg.go.dev/badge/goported.com/axios.svg)](https://pkg.go.dev/goported.com/axios) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`lodash`](https://git.goported.com/repo/lodash) | **lodash/lodash** — the utility belt | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Flodash%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/lodash/@latest) [![reference](https://pkg.go.dev/badge/goported.com/lodash.svg)](https://pkg.go.dev/goported.com/lodash) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`moment`](https://git.goported.com/repo/moment) | **moment/moment** — date parsing, formatting and arithmetic | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fmoment%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/moment/@latest) [![reference](https://pkg.go.dev/badge/goported.com/moment.svg)](https://pkg.go.dev/goported.com/moment) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`cheerio`](https://git.goported.com/repo/cheerio) | **cheeriojs/cheerio** — jQuery-style server-side HTML | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fcheerio%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/cheerio/@latest) [![reference](https://pkg.go.dev/badge/goported.com/cheerio.svg)](https://pkg.go.dev/goported.com/cheerio) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`handlebars`](https://git.goported.com/repo/handlebars) | **handlebars-lang/handlebars** — logic-less templates | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fhandlebars%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/handlebars/@latest) [![reference](https://pkg.go.dev/badge/goported.com/handlebars.svg)](https://pkg.go.dev/goported.com/handlebars) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`chalk`](https://git.goported.com/repo/chalk) | **chalk/chalk** — terminal styling, plus figlet and prompts | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fchalk%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/chalk/@latest) [![reference](https://pkg.go.dev/badge/goported.com/chalk.svg)](https://pkg.go.dev/goported.com/chalk) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`jest`](https://git.goported.com/repo/jest) | **jestjs/jest** — the `expect` matcher and mock surface | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fjest%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/jest/@latest) [![reference](https://pkg.go.dev/badge/goported.com/jest.svg)](https://pkg.go.dev/goported.com/jest) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`jwt`](https://git.goported.com/repo/jwt) | **auth0/node-jsonwebtoken** — JWT sign and verify | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fjwt%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/jwt/@latest) [![reference](https://pkg.go.dev/badge/goported.com/jwt.svg)](https://pkg.go.dev/goported.com/jwt) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`jose`](https://git.goported.com/repo/jose) | **panva/jose** — JWS/JWE/JWK/JWT, RFC 7515-7518 | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fjose%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/jose/@latest) [![reference](https://pkg.go.dev/badge/goported.com/jose.svg)](https://pkg.go.dev/goported.com/jose) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/jose?path=LICENSE&view=file) |
| [`yaml`](https://git.goported.com/repo/yaml) | **eemeli/yaml** — YAML 1.2 parser and emitter | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fyaml%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/yaml/@latest) [![reference](https://pkg.go.dev/badge/goported.com/yaml.svg)](https://pkg.go.dev/goported.com/yaml) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/yaml?path=LICENSE&view=file) |
| [`prisma`](https://git.goported.com/repo/prisma) | **prisma/prisma** — schema language and query builder | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fprisma%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/prisma/@latest) [![reference](https://pkg.go.dev/badge/goported.com/prisma.svg)](https://pkg.go.dev/goported.com/prisma) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`sequelize`](https://git.goported.com/repo/sequelize) | **sequelize/sequelize** — ORM over `database/sql` | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fsequelize%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/sequelize/@latest) [![reference](https://pkg.go.dev/badge/goported.com/sequelize.svg)](https://pkg.go.dev/goported.com/sequelize) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/sequelize?path=LICENSE&view=file) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`sqlite`](https://git.goported.com/repo/sqlite) | **TryGhost/node-sqlite3** — the node-sqlite3 API surface | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fsqlite%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/sqlite/@latest) [![reference](https://pkg.go.dev/badge/goported.com/sqlite.svg)](https://pkg.go.dev/goported.com/sqlite) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`nodemailer`](https://git.goported.com/repo/nodemailer) | **nodemailer/nodemailer** — MIME composition and SMTP | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fnodemailer%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/nodemailer/@latest) [![reference](https://pkg.go.dev/badge/goported.com/nodemailer.svg)](https://pkg.go.dev/goported.com/nodemailer) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`pdfkit`](https://git.goported.com/repo/pdfkit) | **foliojs/pdfkit** — PDF generation | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fpdfkit%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/pdfkit/@latest) [![reference](https://pkg.go.dev/badge/goported.com/pdfkit.svg)](https://pkg.go.dev/goported.com/pdfkit) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`sharp`](https://git.goported.com/repo/sharp) | **lovell/sharp** — image resize and convert | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fsharp%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/sharp/@latest) [![reference](https://pkg.go.dev/badge/goported.com/sharp.svg)](https://pkg.go.dev/goported.com/sharp) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`puppeteer`](https://git.goported.com/repo/puppeteer) | **puppeteer/puppeteer** — the DOM-and-cookies half, no CDP | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fpuppeteer%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/puppeteer/@latest) [![reference](https://pkg.go.dev/badge/goported.com/puppeteer.svg)](https://pkg.go.dev/goported.com/puppeteer) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`gltf`](https://git.goported.com/repo/gltf) | **donmccurdy/glTF-Transform** — glTF read, write and transform | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fgltf%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/gltf/@latest) [![reference](https://pkg.go.dev/badge/goported.com/gltf.svg)](https://pkg.go.dev/goported.com/gltf) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`react`](https://git.goported.com/repo/react) | **facebook/react** — React 19, plus an RSC Flight encoder | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Freact%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/react/@latest) [![reference](https://pkg.go.dev/badge/goported.com/react.svg)](https://pkg.go.dev/goported.com/react) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`d3`](https://git.goported.com/repo/d3) | **d3/d3** — the computational modules only | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fd3%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/d3/@latest) [![reference](https://pkg.go.dev/badge/goported.com/d3.svg)](https://pkg.go.dev/goported.com/d3) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`reactcli`](https://git.goported.com/repo/reactcli) | *(first-party tool)* — the `react` toolchain: scaffold, dev server, doctor | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Freactcli%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/reactcli/@latest) [![reference](https://pkg.go.dev/badge/goported.com/reactcli.svg)](https://pkg.go.dev/goported.com/reactcli) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`zod`](https://git.goported.com/repo/zod) | **colinhacks/zod** — Runtime validation for JSON-compatible Go values. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fzod%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/zod/@latest) [![reference](https://pkg.go.dev/badge/goported.com/zod.svg)](https://pkg.go.dev/goported.com/zod) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`jsonpatch`](https://git.goported.com/repo/jsonpatch) | **Starcounter-Jack/JSON-Patch** — Apply, compare and validate JSON document updates. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fjsonpatch%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/jsonpatch/@latest) [![reference](https://pkg.go.dev/badge/goported.com/jsonpatch.svg)](https://pkg.go.dev/goported.com/jsonpatch) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`commander`](https://git.goported.com/repo/commander) | **tj/commander.js** — Build command-line interfaces with fluent Go commands. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fcommander%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/commander/@latest) [![reference](https://pkg.go.dev/badge/goported.com/commander.svg)](https://pkg.go.dev/goported.com/commander) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`xmlparser`](https://git.goported.com/repo/xmlparser) | **NaturalIntelligence/fast-xml-parser** — Parse, build and validate XML documents in Go. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fxmlparser%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/xmlparser/@latest) [![reference](https://pkg.go.dev/badge/goported.com/xmlparser.svg)](https://pkg.go.dev/goported.com/xmlparser) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`decimal`](https://git.goported.com/repo/decimal) | **MikeMcl/decimal.js** — Finite decimal arithmetic with configurable precision and rounding. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fdecimal%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/decimal/@latest) [![reference](https://pkg.go.dev/badge/goported.com/decimal.svg)](https://pkg.go.dev/goported.com/decimal) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`exceljs`](https://git.goported.com/repo/exceljs) | **exceljs/exceljs** — Create and read a bounded subset of XLSX workbooks. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fexceljs%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/exceljs/@latest) [![reference](https://pkg.go.dev/badge/goported.com/exceljs.svg)](https://pkg.go.dev/goported.com/exceljs) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`graphql`](https://git.goported.com/repo/graphql) | **graphql/graphql-js** — Local query parsing, validation and execution over static data. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fgraphql%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/graphql/@latest) [![reference](https://pkg.go.dev/badge/goported.com/graphql.svg)](https://pkg.go.dev/goported.com/graphql) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`docx`](https://git.goported.com/repo/docx) | **dolanmiu/docx** — Generate editable DOCX documents from text and paragraphs. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fdocx%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/docx/@latest) [![reference](https://pkg.go.dev/badge/goported.com/docx.svg)](https://pkg.go.dev/goported.com/docx) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`turf`](https://git.goported.com/repo/turf) | **Turfjs/turf** — GeoJSON helpers, distance, bearing and planar point-in-polygon. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fturf%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/turf/@latest) [![reference](https://pkg.go.dev/badge/goported.com/turf.svg)](https://pkg.go.dev/goported.com/turf) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`jsonata`](https://git.goported.com/repo/jsonata) | **jsonata-js/jsonata** — Evaluate a bounded subset of JSON query and transformation expressions. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fjsonata%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/jsonata/@latest) [![reference](https://pkg.go.dev/badge/goported.com/jsonata.svg)](https://pkg.go.dev/goported.com/jsonata) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |

### Python (12)

| Library | Ports | |
| --- | --- | --- |
| [`algebra`](https://git.goported.com/repo/algebra) | **sympy/sympy** — computer algebra, across ~100 subpackages | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Falgebra%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/algebra/@latest) [![reference](https://pkg.go.dev/badge/goported.com/algebra.svg)](https://pkg.go.dev/goported.com/algebra) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/algebra?path=LICENSE&view=file) |
| [`numpy`](https://git.goported.com/repo/numpy) | **numpy/numpy** — n-dimensional arrays and ufuncs | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fnumpy%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/numpy/@latest) [![reference](https://pkg.go.dev/badge/goported.com/numpy.svg)](https://pkg.go.dev/goported.com/numpy) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`pandas`](https://git.goported.com/repo/pandas) | **pandas-dev/pandas** — Series and DataFrame | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fpandas%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/pandas/@latest) [![reference](https://pkg.go.dev/badge/goported.com/pandas.svg)](https://pkg.go.dev/goported.com/pandas) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`matplotlib`](https://git.goported.com/repo/matplotlib) | **matplotlib/matplotlib** — figure and axes plotting | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fmatplotlib%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/matplotlib/@latest) [![reference](https://pkg.go.dev/badge/goported.com/matplotlib.svg)](https://pkg.go.dev/goported.com/matplotlib) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`opencv`](https://git.goported.com/repo/opencv) | **opencv/opencv-python** — computer vision, across ~90 subpackages | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fopencv%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/opencv/@latest) [![reference](https://pkg.go.dev/badge/goported.com/opencv.svg)](https://pkg.go.dev/goported.com/opencv) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/opencv?path=LICENSE&view=file) |
| [`streamlit`](https://git.goported.com/repo/streamlit) | **streamlit/streamlit** — script-shaped web apps | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fstreamlit%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/streamlit/@latest) [![reference](https://pkg.go.dev/badge/goported.com/streamlit.svg)](https://pkg.go.dev/goported.com/streamlit) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/streamlit?path=LICENSE&view=file) |
| [`fastmcp`](https://git.goported.com/repo/fastmcp) | **jlowin/fastmcp** — Model Context Protocol server and client | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Ffastmcp%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/fastmcp/@latest) [![reference](https://pkg.go.dev/badge/goported.com/fastmcp.svg)](https://pkg.go.dev/goported.com/fastmcp) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/fastmcp?path=LICENSE&view=file) |
| [`rrule`](https://git.goported.com/repo/rrule) | **dateutil/dateutil** — RFC 5545 recurrence rules | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Frrule%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/rrule/@latest) [![reference](https://pkg.go.dev/badge/goported.com/rrule.svg)](https://pkg.go.dev/goported.com/rrule) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/rrule?path=LICENSE&view=file) |
| [`networkx`](https://git.goported.com/repo/networkx) | **networkx/networkx** — Directed and undirected graphs, unweighted paths and components. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fnetworkx%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/networkx/@latest) [![reference](https://pkg.go.dev/badge/goported.com/networkx.svg)](https://pkg.go.dev/goported.com/networkx) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`scipy`](https://git.goported.com/repo/scipy) | **scipy/scipy** — Selected statistical, special-function and integration routines. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fscipy%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/scipy/@latest) [![reference](https://pkg.go.dev/badge/goported.com/scipy.svg)](https://pkg.go.dev/goported.com/scipy) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`sklearn`](https://git.goported.com/repo/sklearn) | **scikit-learn/scikit-learn** — Dense data scaling and single-feature linear regression. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fsklearn%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/sklearn/@latest) [![reference](https://pkg.go.dev/badge/goported.com/sklearn.svg)](https://pkg.go.dev/goported.com/sklearn) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`toml`](https://git.goported.com/repo/toml) | **python/cpython (tomllib)** — Parse a bounded subset of TOML 1.0 configuration. | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Ftoml%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/toml/@latest) [![reference](https://pkg.go.dev/badge/goported.com/toml.svg)](https://pkg.go.dev/goported.com/toml) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |

### Java (2)

| Library | Ports | |
| --- | --- | --- |
| [`lucene`](https://git.goported.com/repo/lucene) | **apache/lucene** — the index, analysis and query surface | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Flucene%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/lucene/@latest) [![reference](https://pkg.go.dev/badge/goported.com/lucene.svg)](https://pkg.go.dev/goported.com/lucene) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`quartz`](https://git.goported.com/repo/quartz) | **quartz-scheduler/quartz** — job scheduling and cron triggers | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fquartz%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/quartz/@latest) [![reference](https://pkg.go.dev/badge/goported.com/quartz.svg)](https://pkg.go.dev/goported.com/quartz) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |

### Elixir (2)

| Library | Ports | |
| --- | --- | --- |
| [`liveview`](https://git.goported.com/repo/liveview) | **phoenixframework/phoenix_live_view** — the diff format | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fliveview%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/liveview/@latest) [![reference](https://pkg.go.dev/badge/goported.com/liveview.svg)](https://pkg.go.dev/goported.com/liveview) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`oban`](https://git.goported.com/repo/oban) | **sorentwo/oban** — the job and queue surface | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Foban%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/oban/@latest) [![reference](https://pkg.go.dev/badge/goported.com/oban.svg)](https://pkg.go.dev/goported.com/oban) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |

### Ruby, Rust & C (5)

| Library | Ports | |
| --- | --- | --- |
| [`migrate`](https://git.goported.com/repo/migrate) | **rails/rails (ActiveRecord)** — migrations and schema DSL | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fmigrate%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/migrate/@latest) [![reference](https://pkg.go.dev/badge/goported.com/migrate.svg)](https://pkg.go.dev/goported.com/migrate) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`sled`](https://git.goported.com/repo/sled) | **spacejam/sled** — embedded ordered key/value store | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fsled%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/sled/@latest) [![reference](https://pkg.go.dev/badge/goported.com/sled.svg)](https://pkg.go.dev/goported.com/sled) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`redis`](https://git.goported.com/repo/redis) | **redis/redis** — the command surface, wire-compatible | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fredis%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/redis/@latest) [![reference](https://pkg.go.dev/badge/goported.com/redis.svg)](https://pkg.go.dev/goported.com/redis) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) |
| [`jq`](https://git.goported.com/repo/jq) | **jqlang/jq** — the jq language and its builtins | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fjq%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/jq/@latest) [![reference](https://pkg.go.dev/badge/goported.com/jq.svg)](https://pkg.go.dev/goported.com/jq) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/jq?path=LICENSE&view=file) |
| [`markdown`](https://git.goported.com/repo/markdown) | **commonmark/commonmark-spec** — CommonMark 0.31.2 | [![release](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Frepository.goported.com%2Fgoported.com%2Fmarkdown%2F%40latest&query=%24.Version&label=release)](https://repository.goported.com/goported.com/markdown/@latest) [![reference](https://pkg.go.dev/badge/goported.com/markdown.svg)](https://pkg.go.dev/goported.com/markdown) [![PortCI runs](https://img.shields.io/badge/PortCI-runs-575757)](https://git.goported.com/ci) [![license](https://img.shields.io/badge/license-view-lightgrey)](https://git.goported.com/repo/markdown?path=LICENSE&view=file) |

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
go get goported.com/decimal@v0.2.0
go get goported.com/d3/scale@v0.2.0
go get goported.com/react@v0.2.0
go install goported.com/reactcli@v0.2.0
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
- Heavier upstreams use isolated Cloudflare runtime containers where verified.
  Availability depends on the pinned runner and source identity. See the
  [migration notes](CLOUDFLARE-MIGRATION.md) for verification and remaining gates.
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

1. **[The website](https://goported.com)** — a home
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
[production health](https://goported.com/api/health).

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
| [Cloudflare deployment](.github/workflows/cloudflare-deploy.yml) | validates and deploys the production Worker through an explicitly approved workflow |
| [Live parity](.github/workflows/live-parity.yml) | executes pinned upstream runtimes and the checked-out Go ports against the same cases |
| [Cloudflare parity images](.github/workflows/cloudflare-parity-images.yml) | builds and verifies the isolated upstream runtime images |
| [Parity (reusable)](.github/workflows/parity-reusable.yml) | the central `workflow_call` every library's own `parity.yml` routes through |
| [Parity advisories](.github/workflows/parity-advisories.yml) | turns declared security findings in a parity report into draft advisories |
| [Sync submodules](.github/workflows/sync-submodules.yml) | keeps the pinned submodule commits moving with their default branches |

Workspace build workflows use the Go version declared in `go.work`; standalone
module workflows can use their own `go.mod`. The playground image has an
independently pinned Go toolchain.

Standalone library pipelines are available through [PortCI](https://git.goported.com/ci). GitHub workflow badges above still reflect the collection repository's own checks while migration is in progress.

---

## The website

The Next.js 15 (App Router, React 19) site that documents the family lives at the
repo root and is hosted on Cloudflare at [goported.com](https://goported.com). The [Cloudflare deployment workflow](.github/workflows/cloudflare-deploy.yml) builds the Worker and validates the bundle before publishing. See [migration notes](CLOUDFLARE-MIGRATION.md) for deployment and runner verification status.

Production health verifies the catalog, symbol count, API data and example
corpus: [`/api/health`](https://goported.com/api/health).

### Playground

The Go playground runs in isolated Cloudflare compute. The
[How-to guide](https://goported.com/howto) links to runnable examples, and the
[migration notes](CLOUDFLARE-MIGRATION.md) record execution verification, limits
and outstanding migration gates. Published examples can also run locally.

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

In GitHub CI it comes from the `FONTAWESOME_PACKAGE_TOKEN` Actions secret. See [CONTRIBUTING.md](CONTRIBUTING.md).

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
