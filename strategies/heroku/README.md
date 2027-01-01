# heroku — provides a passport authentication strategy for signing users in with their Heroku

[![Go Reference](https://pkg.go.dev/badge/goported.com/passport/strategies/heroku.svg)](https://pkg.go.dev/goported.com/passport/strategies/heroku)

Package heroku provides a passport authentication strategy for signing users
in with their Heroku account over OAuth 2.0. It is a thin preset around the
shared strategies/oauth2 engine, wiring in Heroku's authorization, token, and
userinfo endpoints so callers only supply their client credentials, a redirect
URL, and a verify function. It ports the Node passport-heroku strategy to this
standard-library-only module.

Reach for this package when your application authenticates people through
their Heroku identity — for example an internal tool or add-on that acts on
behalf of a Heroku user — using the familiar Passport-style
register-a-strategy-then- mount-two-routes flow. Because it delegates to
strategies/oauth2, everything documented on that engine — the Profile shape,
the VerifyFunc contract, and the redirect/callback handling — applies here
unchanged; this package's only job is to fill in the Heroku-specific
configuration.

## Install

```sh
go get goported.com/passport@v0.5.0
```

```go
import "goported.com/passport/strategies/heroku"
```

## Usage

This is the package's own `Example_frontend`, so it compiles and its output is
asserted on every `go test ./heroku/`.

```go
const page = `<!doctype html>
<html>
  <body>
    <a href="/auth/heroku">Sign in with Heroku</a>
  </body>
</html>`
	mux := http.NewServeMux()
	mux.HandleFunc("/login", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, page)
	})
	_ = mux
```

## Exported surface

### Functions

| Function | What it does |
| --- | --- |
| `func New(clientID, clientSecret, redirectURL string, verify oauth2.VerifyFunc) *oauth2.Strategy` | New returns an OAuth2 strategy configured for Heroku. |

Full signatures, doc comments and every runnable example are on
[pkg.go.dev](https://pkg.go.dev/goported.com/passport/strategies/heroku).

## Deviations from upstream

Deliberate differences for this package, where any exist, are recorded in the
module-wide [`API-DEVIATIONS.md`](../../API-DEVIATIONS.md).

## License

MIT, as part of [`goported.com/passport`](../..).
An independent re-implementation, not affiliated with or endorsed by the
original project.
