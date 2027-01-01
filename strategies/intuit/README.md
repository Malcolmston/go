# intuit — provides an OAuth2 "Sign in with Intuit" authentication strategy for the passport port

[![Go Reference](https://pkg.go.dev/badge/goported.com/passport/strategies/intuit.svg)](https://pkg.go.dev/goported.com/passport/strategies/intuit)

Package intuit provides an OAuth2 "Sign in with Intuit" authentication
strategy for the passport port. It is a thin preset over the shared
strategies/oauth2 engine, filling in Intuit's authorization endpoint
(https://appcenter.intuit.com/connect/oauth2), token endpoint
(https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer) and profile
settings so callers only supply their client credentials, redirect URL and a
verify function.

The flow is the standard OAuth2 authorization-code grant driven by the
returned *oauth2.Strategy: an initiation request with no ?code= redirects the
browser to Intuit with the client ID, redirect URI, requested scopes and
optional state; the callback carries a ?code= that is exchanged for an access
token at the token endpoint. After the exchange the strategy GETs
https://accounts.platform.intuit.com/v1/openid_connect/userinfo with the
access token and hands the decoded profile to verify.

## Install

```sh
go get goported.com/passport@v0.5.0
```

```go
import "goported.com/passport/strategies/intuit"
```

## Exported surface

### Functions

| Function | What it does |
| --- | --- |
| `func New(clientID, clientSecret, redirectURL string, verify oauth2.VerifyFunc) *oauth2.Strategy` | New returns an OAuth2 strategy configured for Intuit. |

Full signatures, doc comments and every runnable example are on
[pkg.go.dev](https://pkg.go.dev/goported.com/passport/strategies/intuit).

## Deviations from upstream

Deliberate differences for this package, where any exist, are recorded in the
module-wide [`API-DEVIATIONS.md`](../../API-DEVIATIONS.md).

## License

MIT, as part of [`goported.com/passport`](../..).
An independent re-implementation, not affiliated with or endorsed by the
original project.
