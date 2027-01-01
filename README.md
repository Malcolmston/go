# morgan

[![Go Test](https://github.com/Malcolmston/morgan/actions/workflows/go-test.yml/badge.svg)](https://github.com/Malcolmston/morgan/actions/workflows/go-test.yml)
[![Go Lint](https://github.com/Malcolmston/morgan/actions/workflows/go-lint.yml/badge.svg)](https://github.com/Malcolmston/morgan/actions/workflows/go-lint.yml)
[![Go Vuln](https://github.com/Malcolmston/morgan/actions/workflows/go-vuln.yml/badge.svg)](https://github.com/Malcolmston/morgan/actions/workflows/go-vuln.yml)
[![Web Unit](https://github.com/Malcolmston/morgan/actions/workflows/web-unit.yml/badge.svg)](https://github.com/Malcolmston/morgan/actions/workflows/web-unit.yml)
[![Web E2E](https://github.com/Malcolmston/morgan/actions/workflows/web-e2e.yml/badge.svg)](https://github.com/Malcolmston/morgan/actions/workflows/web-e2e.yml)
[![Go Reference](https://pkg.go.dev/badge/github.com/malcolmston/morgan.svg)](https://pkg.go.dev/goported.com/morgan)
[![Go Report Card](https://goreportcard.com/badge/goported.com/morgan)](https://goreportcard.com/report/goported.com/morgan)
[![Go Version](https://img.shields.io/github/go-mod/go-version/Malcolmston/morgan)](go.mod)
[![Release](https://img.shields.io/github/v/release/Malcolmston/morgan?sort=semver)](https://github.com/Malcolmston/morgan/releases)
[![Last Commit](https://img.shields.io/github/last-commit/Malcolmston/morgan)](https://github.com/Malcolmston/morgan/commits)
[![Code Size](https://img.shields.io/github/languages/code-size/Malcolmston/morgan)](https://github.com/Malcolmston/morgan)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Docs](https://img.shields.io/badge/docs-vercel-2f9bff)](https://go-malcolms-projects-18e573c3.vercel.app/lib/morgan)

HTTP request logger middleware for Go — a port of the Node.js [morgan](https://github.com/expressjs/morgan) library.

## Installation

```sh
go get goported.com/morgan@latest
```

## Quick start

```go
package main

import (
    "net/http"
    "goported.com/morgan"
)

func main() {
    mux := http.NewServeMux()
    mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
        w.Write([]byte("hello"))
    })

    http.ListenAndServe(":8080", morgan.New(mux, morgan.Dev, morgan.Config{}))
}
```

```
GET / 200 0.224 ms - 5
```

---

## Predefined formats

Pass a format constant as the second argument to `New`.

| Constant | Example output |
|---|---|
| `morgan.Combined` | `::1 - - [27/Nov/2024:06:21:42 +0000] "GET / HTTP/1.1" 200 5 "-" "curl/8.7.1"` |
| `morgan.Common` | `::1 - - [27/Nov/2024:06:21:42 +0000] "GET / HTTP/1.1" 200 5` |
| `morgan.Dev` | `GET / 200 0.224 ms - 5` (status coloured by range) |
| `morgan.Short` | `::1 - GET / HTTP/1.1 200 5 - 0.224 ms` |
| `morgan.Tiny` | `GET / 200 5 - 0.224 ms` |

`Dev` colours the status code: **green** 2xx · **cyan** 3xx · **yellow** 4xx · **red** 5xx.

---

## Config

```go
morgan.New(mux, morgan.Combined, morgan.Config{
    // Write the log line when the request arrives instead of after the response.
    // Response fields (status, content-length) will be empty.
    Immediate: false,

    // Skip logging when this returns true.
    Skip: func(r *http.Request, status int) bool {
        return status < 400 // only log errors
    },

    // Where to write log lines. Defaults to os.Stdout.
    Stream: os.Stderr,

    // Buffer writes and flush on this interval. Zero = no buffering.
    Buffer: time.Second,

    // Honour X-Forwarded-For / X-Forwarded-Proto for :remote-addr and
    // :protocol. Off by default — see "Running behind a proxy" below.
    TrustProxy: false,
})
```

Writes to `Stream` are serialised internally, so concurrent requests never
interleave and an unsynchronised writer (`bytes.Buffer`, an `*os.File` you
opened) is safe to pass in.

---

## Running behind a proxy

`:remote-addr` reports the peer address from the connection. `X-Forwarded-For` is
**ignored by default**, because any client on a direct connection can set it and
thereby choose the address recorded against its own requests. `X-Forwarded-Proto`,
which backs `:protocol`, is gated the same way.

```go
morgan.New(mux, morgan.Combined, morgan.Config{TrustProxy: true})
```

Only enable this when every request necessarily arrives through a reverse proxy
you control that *overwrites* those headers. This mirrors Express, whose
`trust proxy` setting is likewise off by default and which morgan's `:remote-addr`
consults through `req.ip`.

The standalone helpers follow the same rule: `morgan.ClientIP` /
`morgan.RequestProtocol` never trust the headers, `morgan.ClientIPTrustProxy` /
`morgan.RequestProtocolTrustProxy` do.

---

## Tokens

Format strings use `:name` or `:name[arg]` syntax. Unknown tokens render as `-`.

| Token | Description |
|---|---|
| `:date[clf]` | `27/Nov/2024:06:21:42 +0000` — Common Log Format (default) |
| `:date[iso]` | `2024-11-27T06:21:42.000Z` — ISO 8601 |
| `:date[web]` | `Wed, 27 Nov 2024 06:21:42 GMT` — RFC 1123 |
| `:http-version` | HTTP protocol version, e.g. `1.1` |
| `:method` | HTTP method |
| `:pid` | Server process ID |
| `:referrer` | `Referer` / `Referrer` request header |
| `:remote-addr` | Client IP (`X-Forwarded-For` only with `TrustProxy`) |
| `:remote-user` | Basic auth username |
| `:req[header]` | Any named request header |
| `:res[header]` | Any named response header |
| `:response-time[n]` | ms from request arrival to response headers written (default 3 d.p.) |
| `:status` | HTTP status code |
| `:total-time[n]` | ms from request arrival to response fully written (default 3 d.p.) |
| `:url` | Request target as received (percent-encoding preserved) |
| `:user-agent` | `User-Agent` header |
| `:incoming` | Request body size from `Content-Length` |
| `:protocol` | `http` or `https` |
| `:host` | `Host` header |
| `:path` | Path component only, without the query string |
| `:query` | Raw query string, without the leading `?` |

Full reference: [`docs/tokens.md`](docs/tokens.md). Task-oriented snippets:
[`docs/recipes.md`](docs/recipes.md). Differences from the Node library:
[`API-DEVIATIONS.md`](API-DEVIATIONS.md).

### Custom format string

```go
morgan.New(mux, ":method :url :status :response-time[1] ms", morgan.Config{})
// GET /api/users 200 0.4 ms
```

---

## Custom tokens

```go
morgan.Token("request-id", func(r *http.Request, log morgan.Log, args ...string) string {
    return r.Header.Get("X-Request-ID")
})

morgan.New(mux, ":method :url :status :request-id", morgan.Config{})
```

Calling `Token` with an existing name overwrites it.

---

## Custom named formats

Register a format string by name:

```go
morgan.RegisterFormat("short-id", ":method :url :status :request-id")
morgan.New(mux, "short-id", morgan.Config{})
```

Or register a format function for full control:

```go
morgan.RegisterFormatFunc("json", func(r *http.Request, log morgan.Log) string {
    b, _ := json.Marshal(map[string]any{
        "method": log.METHOD,
        "url":    log.URL,
        "status": log.STATUS,
        "ms":     morgan.FormatDuration(log.TOTAL_TIME, 3),
    })
    return string(b)
})

morgan.New(mux, "json", morgan.Config{})
```

---

## Compile

Pre-parse a format string into a reusable `FormatFunc`:

```go
fn := morgan.Compile(":method :url :status")

line := fn(r, log)
```

Tokens registered after `Compile` is called are still resolved at render time.

---

## Skip helpers

Ready-made `SkipFunc` values for the common policies, composable with
`CombineSkips` (a logical OR):

```go
morgan.New(mux, morgan.Combined, morgan.Config{
    Skip: morgan.CombineSkips(
        morgan.SkipPaths("/healthz", "/metrics"),
        morgan.SkipUserAgents("kube-probe", "ELB-HealthChecker"),
        morgan.SkipStatusBelow(400),
    ),
})
```

| Helper | Suppresses |
|---|---|
| `SkipStatusBelow(min)` | Any status below `min` |
| `SkipStatusBetween(lo, hi)` | Any status in `[lo, hi]` |
| `SkipPaths(paths...)` | Exact `r.URL.Path` matches |
| `SkipUserAgents(subs...)` | `User-Agent` containing any substring (case-insensitive) |
| `CombineSkips(fns...)` | Whenever any of `fns` would |

---

## Streaming, WebSockets and HTTP/2

The `http.ResponseWriter` morgan substitutes exposes exactly the optional
interfaces the underlying writer implements — `http.Flusher`, `http.Hijacker`,
`http.Pusher`, `io.ReaderFrom` — and implements `Unwrap()` so
`http.NewResponseController` reaches the rest. Streaming responses, protocol
upgrades, server push and `http.ServeContent`'s sendfile path all work through the
middleware, and handlers that feature-detect before using them still get a
truthful answer.

---

## License

MIT
