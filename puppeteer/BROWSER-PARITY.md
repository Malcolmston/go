# Real Puppeteer browser parity: scoped results and major gaps

The original investigated here is **puppeteer-core 24.18.0** (the matching
package's `lib/types.d.ts` API declarations and its executable implementation).
The Go package is currently a static HTTP/DOM toolkit, not a browser driver.
The legacy `parity.json` score and cross-language Cheerio HTTP/DOM harness do not
measure Puppeteer's browser API; they must not be read as browser parity.

## Actual differential run

On 2027-01-01, the opt-in `TestLiveBrowserOracle` ran the installed
**Chrome/159.0.8154.113** with puppeteer-core 24.18.0 against an isolated local
HTTP fixture. It then ran the Go backend against exactly the same URL and
HTML, comparing the following outcomes:

| Outcome | Original browser | Go port |
| --- | --- | --- |
| Static page title | Fixture | Fixture |
| Static heading text | Static | Static |
| Class selector count | 1 | 1 |
| URL after replacing HTML | Original URL | Original URL |
| Relative link resolution | Local /next URL | Same local URL |
| Immediate matching selector wait | Found | Found |
| HTML returned by content | Browser-serialized full document | Raw supplied markup |
| Script updates heading text | Dynamic | Static |
| Wait for a JavaScript-inserted element | Found | Not found |

Six shared static checks matched; three browser-scope differences were
reproduced. This intentionally tiny fixture is **not** an API-completeness or
whole-library parity percentage. The test also separately verifies the Go
timeout/cancellation and poll-history regression cases.

Run the real original and port together (requires Node, Go, and an existing
Chrome or Chromium installation; no browser is downloaded):

```sh
(cd parity/browser && npm ci --ignore-scripts --no-audit --no-fund)
PUPPETEER_BROWSER_PARITY=1 \
PUPPETEER_CHROME_PATH=/absolute/path/to/installed/chrome \
go test -v -count=1 -run '^TestLiveBrowserOracle$' .
```

The normal `go test ./...` command skips this opt-in suite.
The dedicated browser-parity CI workflow uses the runner's installed browser.

## Major API gaps checked against the original declaration inventory

| Original area | Current port situation |
| --- | --- |
| Browser launch / connect, DevTools Protocol sessions, targets, isolated BrowserContext instances | Launch constructs an HTTP client and cookie jar, not a Chromium process or CDP session. |
| Page and frame script evaluation, JavaScript handles, injected scripts and browser callbacks | No JS engine/context; scripts are inert markup. |
| Page click, type, keyboard, mouse, touch, file upload, Locator and actionability | Form serialization and static element traversal are available, not native browser actions. |
| Browser-rendered DOM, waitForSelector visibility/hidden mode, shadow roots, text/accessibility/XPath queries | Static CSS selectors; waits poll HTTP responses, not a live document. |
| Screenshot, PDF, viewport/device/media emulation, CSS geometry and computed visibility | No renderer, screen buffer, or layout engine. |
| Frame/worker lifecycle, request interception, asynchronous navigation/network events/dialogs | HTTP fetch, redirects, headers, cookies and refetched history only. |
| Full browser HTML parsing and content serialization | Original Chromium builds and serializes a document; port uses its own static parser and exposes raw Content separately from HTML. |

Other APIs were not exhaustively measured. Upstream scope also includes
non-browser APIs not inventoried here.

## Suggested order for closing the structural gap

1. Preserve the current static backend as a fast, dependency-light option.
2. Introduce a separately selected, real Chromium backend with explicit
   process/connection lifecycle and isolated browser contexts.
3. Implement JavaScript execution, live selectors/navigation, then input
   interactions against that backend; do not emulate them with HTTP fetches.
4. Extend the real-browser differential fixture to rendering, frame lifecycle,
   network behavior, and browser context isolation before claiming parity in
   those areas.

The current change does not introduce a runtime browser dependency into the
Go package. The original Node library is used only during the opt-in test.
