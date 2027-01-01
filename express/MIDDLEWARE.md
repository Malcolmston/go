# Middleware catalog

`express` ships **102 middleware packages** under `middleware/`. Each is an
independent subpackage with a `New(...)` constructor returning `express.Handler`
(or `express.ErrorHandler`), configurable via an `Options` struct, standard-library only.

| Package | Import | Description |
| ------- | ------ | ----------- |
| `abtest` | `goported.com/express/middleware/abtest` | returns middleware that assigns and persists a stable bucket for each |
| `acceptlanguage` | `goported.com/express/middleware/acceptlanguage` | returns middleware that stores the negotiated language via |
| `accesslog` | `goported.com/express/middleware/accesslog` | returns middleware that writes an Apache combined-log-format line after |
| `apikey` | `goported.com/express/middleware/apikey` | returns middleware that requires a valid API key. Missing or invalid |
| `basepath` | `goported.com/express/middleware/basepath` | returns middleware that strips Options.Prefix from req.Raw.URL.Path |
| `basicauth` | `goported.com/express/middleware/basicauth` | returns middleware that enforces HTTP Basic authentication. Requests |
| `bearerauth` | `goported.com/express/middleware/bearerauth` | returns middleware that reads an "Authorization: Bearer <token>" header |
| `bodylimit` | `goported.com/express/middleware/bodylimit` | returns middleware enforcing a maximum request body size. If the |
| `cachecontrol` | `goported.com/express/middleware/cachecontrol` | returns middleware that sets the Cache-Control response header built from |
| `circuitbreaker` | `goported.com/express/middleware/circuitbreaker` | returns circuit-breaker middleware configured by opts |
| `compression` | `goported.com/express/middleware/compression` | returns middleware that gzip-compresses eligible responses. A response is |
| `concurrencylimit` | `goported.com/express/middleware/concurrencylimit` | returns concurrency-limiting middleware configured by opts |
| `contenttypedefault` | `goported.com/express/middleware/contenttypedefault` | returns middleware that, just before the response headers are committed, |
| `cookieparser` | `goported.com/express/middleware/cookieparser` | returns middleware that parses every cookie on the request into a |
| `cookiesession` | `goported.com/express/middleware/cookiesession` | returns middleware that loads a signed session cookie into a per-request |
| `correlationid` | `goported.com/express/middleware/correlationid` | returns middleware that ensures every request carries a correlation id |
| `cors` | `goported.com/express/middleware/cors` | returns CORS middleware configured by the optional Options. Passing no |
| `crossoriginembedder` | `goported.com/express/middleware/crossoriginembedder` | returns middleware that sets the Cross-Origin-Embedder-Policy header |
| `crossoriginopener` | `goported.com/express/middleware/crossoriginopener` | returns middleware that sets the Cross-Origin-Opener-Policy header |
| `crossoriginresource` | `goported.com/express/middleware/crossoriginresource` | returns middleware that sets the Cross-Origin-Resource-Policy header |
| `csp` | `goported.com/express/middleware/csp` | returns middleware that sets a Content-Security-Policy header |
| `cspnonce` | `goported.com/express/middleware/cspnonce` | returns middleware that generates a nonce, exposes it via |
| `csrf` | `goported.com/express/middleware/csrf` | returns CSRF protection middleware. It ensures a token cookie exists on |
| `decompress` | `goported.com/express/middleware/decompress` | returns middleware that, when the request's Content-Encoding is gzip, |
| `dnsprefetch` | `goported.com/express/middleware/dnsprefetch` | returns middleware that sets the X-DNS-Prefetch-Control header |
| `downloadheader` | `goported.com/express/middleware/downloadheader` | returns middleware that sets Content-Disposition: attachment so browsers |
| `errorjson` | `goported.com/express/middleware/errorjson` | returns an express.ErrorHandler that writes the error's message as a JSON |
| `etag` | `goported.com/express/middleware/etag` | returns middleware that sets a strong ETag header (the SHA-1 of the |
| `expectct` | `goported.com/express/middleware/expectct` | returns middleware that sets the Expect-CT header |
| `expires` | `goported.com/express/middleware/expires` | returns middleware that sets the Expires response header to the current |
| `favicon` | `goported.com/express/middleware/favicon` | returns middleware that handles GET/HEAD requests for /favicon.ico and |
| `featureflag` | `goported.com/express/middleware/featureflag` | returns middleware that stores the configured flags on each request |
| `flash` | `goported.com/express/middleware/flash` | returns middleware that enables flash-message helpers for downstream |
| `forcessl` | `goported.com/express/middleware/forcessl` | returns middleware that redirects http requests to https with a 301 |
| `frameguard` | `goported.com/express/middleware/frameguard` | returns middleware that sets the X-Frame-Options header |
| `healthcheck` | `goported.com/express/middleware/healthcheck` | returns healthcheck middleware configured by opts |
| `healthz` | `goported.com/express/middleware/healthz` | returns healthz middleware configured by opts |
| `helmet` | `goported.com/express/middleware/helmet` | returns middleware that sets helmet's bundle of default security headers |
| `hidepoweredby` | `goported.com/express/middleware/hidepoweredby` | returns middleware that hides or spoofs the X-Powered-By header. The |
| `hmacauth` | `goported.com/express/middleware/hmacauth` | returns middleware that computes the HMAC-SHA256 of the raw request body |
| `hostcheck` | `goported.com/express/middleware/hostcheck` | returns middleware that rejects requests whose Hostname is not present in |
| `hsts` | `goported.com/express/middleware/hsts` | returns middleware that sets the Strict-Transport-Security header |
| `ienoopen` | `goported.com/express/middleware/ienoopen` | returns middleware that sets X-Download-Options: noopen |
| `ipallowlist` | `goported.com/express/middleware/ipallowlist` | returns middleware that responds with 403 unless the request's client IP |
| `ipblocklist` | `goported.com/express/middleware/ipblocklist` | returns middleware that responds with 403 when the request's client IP |
| `jsonp` | `goported.com/express/middleware/jsonp` | returns middleware that, when a valid callback query parameter is present, |
| `jwtauth` | `goported.com/express/middleware/jwtauth` | returns middleware that verifies an HS256 JWT from the |
| `latencyheader` | `goported.com/express/middleware/latencyheader` | returns latency-header middleware configured by opts |
| `maintenance` | `goported.com/express/middleware/maintenance` | returns maintenance middleware and a Toggle for controlling it. When |
| `methodallow` | `goported.com/express/middleware/methodallow` | returns middleware that responds with 405 Method Not Allowed, including |
| `methodoverride` | `goported.com/express/middleware/methodoverride` | returns middleware that rewrites req.Raw.Method from the configured |
| `metrics` | `goported.com/express/middleware/metrics` | returns metrics middleware together with the *Metrics accumulator it |
| `nocache` | `goported.com/express/middleware/nocache` | returns middleware that sets the standard set of no-cache headers: |
| `nonce` | `goported.com/express/middleware/nonce` | returns middleware that stores a per-request random nonce via |
| `nosniff` | `goported.com/express/middleware/nosniff` | returns middleware that sets X-Content-Type-Options: nosniff |
| `notfound` | `goported.com/express/middleware/notfound` | returns a terminal handler that always responds 404. It does not call |
| `originagentcluster` | `goported.com/express/middleware/originagentcluster` | returns middleware that sets Origin-Agent-Cluster: ?1 |
| `origincheck` | `goported.com/express/middleware/origincheck` | returns middleware that responds with 403 unless the request's Origin |
| `pagination` | `goported.com/express/middleware/pagination` | returns middleware that reads ?page and ?limit, clamps them to sensible |
| `panicjson` | `goported.com/express/middleware/panicjson` | returns middleware that recovers from panics raised by later handlers |
| `permittedcrossdomain` | `goported.com/express/middleware/permittedcrossdomain` | returns middleware that sets the X-Permitted-Cross-Domain-Policies header |
| `poweredby` | `goported.com/express/middleware/poweredby` | returns middleware that sets the X-Powered-By response header. This |
| `querylimit` | `goported.com/express/middleware/querylimit` | returns query-limit middleware configured by opts |
| `querynormalize` | `goported.com/express/middleware/querynormalize` | returns middleware that rewrites req.Raw.URL.RawQuery in normalized form |
| `ratelimit` | `goported.com/express/middleware/ratelimit` | returns rate-limiting middleware configured by opts |
| `rawbody` | `goported.com/express/middleware/rawbody` | returns middleware that buffers the full request body into a []byte and |
| `readiness` | `goported.com/express/middleware/readiness` | returns readiness middleware configured by opts |
| `realip` | `goported.com/express/middleware/realip` | returns middleware that resolves the client IP from forwarding headers |
| `redirectmap` | `goported.com/express/middleware/redirectmap` | returns middleware that redirects any request whose path is present in |
| `referer` | `goported.com/express/middleware/referer` | returns middleware that stores a Referer via req.Set(Key, ref). Both the |
| `referercheck` | `goported.com/express/middleware/referercheck` | returns middleware that responds with 403 unless the request's Referer |
| `referrerpolicy` | `goported.com/express/middleware/referrerpolicy` | returns middleware that sets the Referrer-Policy header |
| `requestcontext` | `goported.com/express/middleware/requestcontext` | returns middleware that attaches a *Ctx via req.Set(Key, ctx) and sets |
| `requestcounter` | `goported.com/express/middleware/requestcounter` | returns request-counting middleware together with an accessor that |
| `requestdump` | `goported.com/express/middleware/requestdump` | returns middleware that records each request into the ring buffer. If |
| `requestid` | `goported.com/express/middleware/requestid` | returns middleware that ensures every request carries an id. If the |
| `requireauth` | `goported.com/express/middleware/requireauth` | returns middleware that responds with 401 unless the configured request |
| `responsecache` | `goported.com/express/middleware/responsecache` | returns middleware that caches successful GET responses in memory for the |
| `responsetime` | `goported.com/express/middleware/responsetime` | returns middleware that records the time spent handling a request and |
| `retryafter` | `goported.com/express/middleware/retryafter` | returns retry-after middleware configured by opts |
| `rewrite` | `goported.com/express/middleware/rewrite` | returns middleware that rewrites req.Raw.URL.Path according to the first |
| `rolecheck` | `goported.com/express/middleware/rolecheck` | returns middleware that responds with 403 unless the request holds at |
| `sanitize` | `goported.com/express/middleware/sanitize` | returns middleware that removes HTML tags from every query-string value |
| `scopecheck` | `goported.com/express/middleware/scopecheck` | returns middleware that responds with 403 unless every required scope is |
| `serveindex` | `goported.com/express/middleware/serveindex` | returns middleware that serves directory listings from Options.Root |
| `servertiming` | `goported.com/express/middleware/servertiming` | returns middleware that installs a Metrics collector on the request and |
| `signedcookies` | `goported.com/express/middleware/signedcookies` | returns middleware that verifies the configured signed cookie. On |
| `slowdown` | `goported.com/express/middleware/slowdown` | returns slow-down middleware configured by opts |
| `slowlog` | `goported.com/express/middleware/slowlog` | returns middleware that measures the time spent handling each request and |
| `spa` | `goported.com/express/middleware/spa` | returns middleware that serves files from Root, falling back to Index |
| `subdomain` | `goported.com/express/middleware/subdomain` | returns middleware that computes the subdomain and stores it via |
| `throttle` | `goported.com/express/middleware/throttle` | returns throttle middleware configured by opts |
| `timeout` | `goported.com/express/middleware/timeout` | returns timeout middleware configured by opts |
| `tokenheader` | `goported.com/express/middleware/tokenheader` | returns middleware that reads the configured header and rejects the |
| `trailingslash` | `goported.com/express/middleware/trailingslash` | returns middleware implementing the configured trailing-slash policy |
| `uptime` | `goported.com/express/middleware/uptime` | returns uptime middleware together with a Since accessor reporting the |
| `useragent` | `goported.com/express/middleware/useragent` | returns middleware that parses the User-Agent header and stores the |
| `useragentblock` | `goported.com/express/middleware/useragentblock` | returns middleware that responds with 403 when the request's User-Agent |
| `vary` | `goported.com/express/middleware/vary` | returns middleware that appends each configured field to the response's |
| `version` | `goported.com/express/middleware/version` | returns version middleware configured by opts |
| `vhost` | `goported.com/express/middleware/vhost` | returns middleware that invokes Options.Handler for requests whose |
| `xssfilter` | `goported.com/express/middleware/xssfilter` | returns middleware that sets the X-XSS-Protection header |
