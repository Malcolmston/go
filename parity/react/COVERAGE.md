# React parity coverage

## Current verification — 2027-01-01

The shared renderer corpus calls the original **React 19.2.7 / ReactDOM 19.2.7** and the Go implementation (`goported.com/react`, replaced by the checked-out React submodule). Both run the same JSON cases; see [the generated report](parity.json).

| Scope | Total | Exact matches | Unexpected mismatches | Documented deviations | Exact agreement |
| --- | ---: | ---: | ---: | ---: | ---: |
| All rendering cases | 483 | 481 | 0 | 2 | 99.59% |
| SSR core (excluding SVG) | 299 | 297 | 0 | 2 | 99.33% |
| SVG | 184 | 184 | 0 | 0 | 100% |

Reproduced with `GOWORK=off go test -count=1 .` and original npm packages installed. The two documented deviations are `order-insertion` (Go map property order) and `void-img-src` (React image preload markup). The report excludes documented deviations when computing its parityPct. None of these percentages measure full React API coverage.

### Additional live feature coverage

The React repository contains independent live tests against exact React 19.2.7 or 19.2.9 upstream packages (19.2.8 was the original modernization verification baseline; the Flight package set was upgraded to the patched 19.2.9 release). These are separate from the 483-case corpus and are not added to its score. The React repository's live parity CI requires all eight named original-runtime comparisons to pass rather than silently skipping them.

| Area | Verified behavior | Pull request |
| --- | --- | --- |
| Children and elements | 18 comparison groups; callback slot counts, nested keys, map/array flattening, children-only, create/clone | [react#3](https://github.com/Malcolmston/react/pull/3) |
| Hooks | Effect Event latest committed values, effect order on mount/update, layout handles, dependency snapshots | [react#4](https://github.com/Malcolmston/react/pull/4) |
| Flight / RSC | Escaped strings, BigInt, module references and typed model, original encoder/decoder | [react#5](https://github.com/Malcolmston/react/pull/5) |
| SSR streaming | 15 completed-tree cases against both original pipeable/readable stream APIs (30 comparisons) | [react#6](https://github.com/Malcolmston/react/pull/6) |
| Error boundaries | 7 sticky fallback, reset and callback comparisons | [react#7](https://github.com/Malcolmston/react/pull/7) |

### Major remaining gaps

- The Go renderer is not ReactDOM's full client reconciler, event system or hydration/resume runtime.
- Concurrent scheduling, complete StrictMode effect replay and transition semantics require more work.
- The streaming APIs support all-ready output; early shell, out-of-order Suspense patches and partial prerender/resume are not implemented.
- Flight support is a bounded model, not full streaming thenables, Server Actions or arbitrary graph identity.
- Error-boundary support is render-phase only; full class and commit-phase boundary semantics remain incomplete.

The inventory and divergence sections farther down describe the original August 2026 baseline, **not** the current working implementation. They are retained as historical context.

## How to run it

The vitest suite is the gate. It renders every case with real `react-dom/server`
in-process, streams the same cases through the Go runner over the JSON-Lines
contract in [`../HARNESS.md`](../HARNESS.md), and rewrites `parity.json`:

```sh
cd parity/react/node
npm install          # installs the pinned oracle + vitest
npx vitest run       # one test per case; prints the score
```

The same corpus is reachable from Go, for a checkout that has the Go toolchain
but not the Node one. It shells out to `node/run.mjs` as the oracle and skips —
never fails — when `node` or `node_modules/react-dom` is absent:

```sh
cd parity/react && GOWORK=off go test .
```

Both producers write the identical `parity.json`. `GOWORK=off` is required: the
harness is deliberately outside the workspace so the `replace` directive, not
`go.work`, decides which react it measures.

Case files are generated so that one invariant is mechanical rather than
remembered — see [Attribute order](#attribute-order):

```sh
cd parity/react/node && node ../cases/generate.mjs
```

## The tree encoding

Cases have to be language-agnostic, so a case does not contain JSX or Go; it
contains a JSON description of a tree that both runners build. The two builders,
[`node/tree.mjs`](node/tree.mjs) and [`go/run.go`](go/run.go), are the normative
statement of the encoding; it is:

| JSON | node | Go |
| --- | --- | --- |
| `null`, `true`, `false` | renders nothing | renders nothing |
| `"text"` | text child | text child |
| `12.5` | text child | text child |
| `[node, …]` | array child, spliced | `[]react.Node`, spliced |
| `{"type":…, "props":…, "children":[…]}` | `React.createElement` | `react.CreateElement` |
| `{"$undefined":true}` | JS `undefined` | Go `nil` |

`type` is an HTML/SVG tag name or one of two reserved pseudo-types:

| pseudo-type | node | Go |
| --- | --- | --- |
| `"#fragment"` | `React.Fragment` | `react.Fragment` |
| `"#component"` | a function component returning exactly its children | `react.Component` doing the same |

Prop values are JSON values, plus two wrappers: `{"$undefined":true}` for
`undefined`/`nil`, and `{"$html":"…"}` for the `dangerouslySetInnerHTML` payload
(`{__html}` in JS, `react.DangerousHTML` in Go). The `style` prop takes a plain
JSON object whose values are strings, numbers, `null` or `{"$undefined":true}`.

A case names the function under test in `fn` — `renderToStaticMarkup` or
`renderToString` — and the answer compared is the HTML string, byte for byte. A
throw or a returned error is an answer too: `{"ok":false}` on both sides is a
match, and a port that renders where React throws is a mismatch.

### Attribute order

React emits attributes in the JavaScript object's insertion order. The port sorts
prop names, because Go maps have no order and sorting is the only way one tree
renders to the same bytes twice (`react/ssr.go`). Left alone, that difference
would be re-measured by every multi-prop case and would drown out everything
else, so [`cases/generate.mjs`](cases/generate.mjs) writes prop keys in ascending
byte order — which is exactly the port's order — and one case, `order-insertion`,
opts out and records the difference as a deviation. React's `<input>`/`<option>`
serializers additionally reorder (`type` first, `value`/`checked`/`selected`
last) regardless of prop order; `av-input-type-order` and `av-option-value-order`
record that.

## Upstream API inventory

**Historical baseline (August 2026).** Symbol statuses and divergence evidence below predate later fixes; use the current verification above and the live React feature tests for the updated results.

Derived mechanically, in `parity/react/node/`:

```sh
node -e "const R=require('react'),S=require('react-dom/server'),D=require('react-dom');
  console.log(Object.keys(R).sort().join(' '));
  console.log(Object.keys(S).sort().join(' '));
  console.log(Object.keys(D).sort().join(' '))"
```

which on react@19.2.7 prints 44 `react` exports, 7 `react-dom/server` exports and
14 `react-dom` exports. The Go side of each row comes from
`cd react && GOWORK=off go doc -all .`

### `react-dom/server` — 7 exports

| upstream symbol | Go symbol | status | cases | note |
| --- | --- | --- | --- | --- |
| `renderToStaticMarkup` | `react.RenderToStaticMarkup` | differs | 281 cases (every group) | the port's output diverges in three formatting classes below |
| `renderToString` | `react.RenderToString` | differs | `rts-*` (7) | the port makes it an exact alias of RenderToStaticMarkup; React inserts `<!-- -->` between adjacent text nodes for hydration |
| `renderToPipeableStream` | — | missing | — | no streaming renderer; `react.RenderToWriter` writes eagerly to an `io.Writer` but has no shell/suspense boundaries |
| `renderToReadableStream` | — | missing | — | web-streams variant of the above |
| `resume` | — | missing | — | prerender/resume (partial pre-rendering) is not ported |
| `resumeToPipeableStream` | — | missing | — | ditto |
| `version` | `react.Version` | untested | — | the port reports `19.2.8`, a port version, not the React version it tracks; nothing compares them |
| — | `react.RenderToWriter` | extra | — | streaming-to-`io.Writer` primitive the other two are built on |
| — | `react.MustRenderToString` | extra | — | panicking convenience wrapper |
| — | `react.RenderPortalsToString` | extra | — | returns portal subtrees separately; React has no server equivalent |
| — | `react.AttributeName` | extra | `an-*` (51) | exported prop→attribute mapping |
| — | `react.FormatStyle` | extra | `st-*` (51) | exported style-object serializer |

### `react` — the 44 exports, SSR-relevant ones first

| upstream symbol | Go symbol | status | cases | note |
| --- | --- | --- | --- | --- |
| `createElement` | `react.CreateElement` / `react.H` | match | `el-*` (40) | children model, keys, arrays, falsy children |
| `Fragment` | `react.Fragment` | match | `el-fragment-*` (4) | |
| `isValidElement` | `react.IsValidElement` | untested | — | no serialized answer to compare |
| `cloneElement` | `react.CloneElement` | untested | — | not reachable through the tree encoding |
| `Children` | `react.ChildrenCount`, `ChildrenForEach`, … | untested | — | React's `Children.map/toArray/only` are split into functions; not serialization |
| `Suspense` | `react.Suspense` | untested | — | server behaviour needs streaming to be meaningful |
| `StrictMode` | `react.StrictMode` | untested | — | no server-visible output |
| `Profiler` | `react.Profiler` | untested | — | no server-visible output |
| `Activity` | — | missing | — | React 19.2 Activity/offscreen |
| `Component`, `PureComponent` | — | missing | — | class components are deliberately not ported (API-DEVIATIONS.md) |
| `createContext` | `react.CreateContext` | untested | — | transparent to the serializer |
| `forwardRef` | `react.ForwardRef` | untested | — | refs mean nothing server-side |
| `createRef` | `react.CreateRef` | untested | — | |
| `memo` | `react.Memo` / `react.MemoWith` | untested | — | transparent to the serializer |
| `lazy` | `react.Lazy` | untested | — | |
| `use` | `react.Use` | untested | — | |
| `cache`, `cacheSignal` | `react.Cache`, `react.NewCache` | untested | — | no `cacheSignal` equivalent |
| `act` | `react.Act` | untested | — | client-side test helper |
| `startTransition` | `react.StartTransition` | untested | — | |
| `useState` | `react.UseState` | untested | — | hooks run during SSR but are covered by the port's own unit tests, not by this corpus |
| `useReducer` | `react.UseReducer`, `UseReducerInit` | untested | — | |
| `useEffect` | `react.UseEffect`, `UseEffectFn` | untested | — | |
| `useLayoutEffect` | `react.UseLayoutEffect`, `UseLayoutEffectFn` | untested | — | |
| `useInsertionEffect` | `react.UseInsertionEffect` | untested | — | |
| `useMemo` | `react.UseMemo` | untested | — | |
| `useCallback` | `react.UseCallback` | untested | — | |
| `useRef` | `react.UseRef` | untested | — | |
| `useContext` | `react.UseContext` | untested | — | |
| `useImperativeHandle` | `react.UseImperativeHandle` | untested | — | |
| `useDebugValue` | `react.UseDebugValue`, `UseDebugValueFn` | untested | — | |
| `useId` | `react.UseId` | untested | — | React's ids are hydration-stable (`«R…»`); the port's scheme is its own |
| `useDeferredValue` | `react.UseDeferredValue`, `UseDeferredValueInitial` | untested | — | |
| `useTransition` | `react.UseTransition` | untested | — | |
| `useOptimistic` | `react.UseOptimistic` | untested | — | |
| `useActionState` | `react.UseActionState` | untested | — | |
| `useSyncExternalStore` | `react.UseSyncExternalStore` | untested | — | |
| `useEffectEvent` | — | missing | — | React 19.2 |
| `unstable_useCacheRefresh` | — | missing | — | unstable |
| `captureOwnerStack` | — | missing | — | dev-only owner stacks |
| `version` | `react.Version` | untested | — | see above |
| `__CLIENT_INTERNALS_…`, `__COMPILER_RUNTIME` | — | missing | — | private |

### `react-dom` — 14 exports

| upstream symbol | Go symbol | status | cases | note |
| --- | --- | --- | --- | --- |
| `createPortal` | `react.CreatePortal` | untested | — | the port emits portal subtrees separately (`RenderPortalsToString`); React's server renderer drops them |
| `flushSync` | `react.FlushSync`, `FlushSyncValue` | untested | — | not serialization |
| `unstable_batchedUpdates` | `react.Batch` | untested | — | |
| `useFormStatus` | — | missing | — | |
| `useFormState` | `react.UseFormState` | untested | — | |
| `requestFormReset` | — | missing | — | |
| `preload`, `preloadModule`, `preinit`, `preinitModule`, `preconnect`, `prefetchDNS` | — | missing | `void-img-src`, `void-meta` | React 19 Float: these hoist `<link>`/`<meta>`/`<title>` into the head and emit preloads for `img[src]`. The port has no resource hoisting at all, which is observable in the output — recorded as deviations |
| `__DOM_INTERNALS_…` | — | missing | — | private |

### Counts

Over the three upstream modules: 65 exported symbols, of which

- **match**: 2 (`createElement`, `Fragment`)
- **differs**: 2 (`renderToStaticMarkup`, `renderToString`)
- **missing**: 22
- **untested**: 39
- **extra** (Go-only): 6 listed above

Symbol-level parity is not the interesting number for this port and is quoted
only for completeness: 4 of 65 upstream symbols are exercised by a case, because
a *server renderer* has exactly two entry points and everything else reaches the
output through them. The honest measure is the case corpus — 210/291 = 72.16 % —
and the 39 `untested` rows are the backlog: hooks, context, memo and Suspense all
run during a server render, and none of them is currently compared against React.

## Divergence classes

**Historical baseline:** these counts describe the first 2026 corpus run, not the current report.

Quantified by re-comparing every mismatch after mechanically undoing one
formatting choice at a time.

### 1. Style declaration spacing — 46 mismatches

React writes `style="color:red;font-size:12px"`. The port writes
`style="color: red; font-size: 12px"` (`react/ssr_attr.go`,
`ssrFormatStyleMap`: `name+": "+val` joined with `"; "`). Both are valid CSS and
identical to a browser; neither is identical to the other, which is what a
parity corpus measures. This single choice is 78 % of all remaining mismatches
and the whole reason the `style` group scores 2/51.

**Owner: `react/ssr_attr.go`, `ssrFormatStyleMap`.** Changing `": "` → `":"` and
`"; "` → `";"` moves this corpus from 79.73 % to roughly 95 %; with the
apostrophe below it reaches 96.9 %.

### 2. Boolean attributes: bare name vs `=""` — 22 mismatches, since fixed

**Resolved while this harness was being written** — it is kept here because it is
the clearest evidence of what the corpus is for: 22 cases, none of which any
hand-written test had noticed.

React emits `<input disabled=""/>`; the port emitted `<input disabled/>`
(`ssrAttrValue` returning `ssrAttrBare`, written by `ssr.go`). Same class:
`readOnly`, `required`, `multiple`, `hidden`, `open`, `async`, `defer`,
`autofocus`, `autoPlay`, `loop`, `muted`, `controls`, `noValidate`,
`formNoValidate`, `allowFullScreen`, `playsInline`, `itemScope`, `reversed`,
`checked`, `selected`, `noModule`.

Two cases in this class are more than formatting: React keeps a *list* of
boolean attributes and coerces any truthy value on one of them to `""`, so
`disabled="disabled"` renders as `disabled=""` (`av-disabled-string`) and
`hidden="until-found"` renders as `hidden=""` (`av-hidden-string`). Both now
match as well. Note that this cuts the other way for `contentEditable`, `draggable` and
`spellCheck`, where React's *enumerated* list stringifies `true`/`false` to
`"true"`/`"false"`: the port already matches React there, and those cases pass.

**Owner: `react/ssr_attr.go` (agent A4).**

### 3. Apostrophe escape — 4 mismatches

React's `escapeTextForBrowser` emits `&#x27;` for `U+0027`; the port emits
`&#39;` (`ssrEscapeHTML`, whose comment explains the choice of a numeric
reference but picks the decimal form). Semantically identical, bytes different.

**Owner: `react/ssr_attr.go` (agent A4).**

### 4. The remaining 9

| case | React | port | verdict |
| --- | --- | --- | --- |
| `esc-text-script-inside-script` | `<script>var a = 1 < 2;</script>` | `<script>var a = 1 &lt; 2;</script>` | **port bug.** `<script>`, `<style>` and the other raw-text elements have no character references; escaping their content corrupts it, and a `<` inside inline JS is common. React special-cases raw-text elements. Owner: `react/ssr.go` text emission + a raw-text-element set. |
| `esc-attr-javascript-url` | replaces the URL with `javascript:throw new Error('React has blocked a javascript: URL as a security precaution')` | emits the `javascript:` URL verbatim | **the port is less defended than React.** React 19 blocks `javascript:` URLs in `href`/`src`/`action`/`formAction` as a deliberate XSS precaution. The port has no scheme filter, so an attacker-controlled href renders as a live `javascript:` URL. Not a vulnerability in the port's own code path, but a missing mitigation React users are entitled to assume. Owner: `react/ssr_attr.go`. |
| `el-child-exponent`, `av-number-exponent` | `1e+21` | `1000000000000000000000` | **port bug (cosmetic).** JS `Number#toString` switches to exponent form at ≥1e21 and below 1e-7; `strconv.FormatFloat(v,'f',-1,64)` never does. Owner: `react/types.go` `textOf`. |
| `st-custom-property-number` | `--count:3` | `--count: 3px` | **port bug.** React never appends `px` to a custom property. The port's `ssrStyleValue` appends `px` to any number whose property is not in the unitless table, and `--count` is not. Owner: `react/ssr_attr.go`. |
| `st-unitless-lineclamp` | `-webkit-line-clamp:3` | `-webkit-line-clamp: 3px` | **port bug.** The unitless table is keyed by hyphenated name and contains `line-clamp`, but the name it is looked up with is the vendor-prefixed `-webkit-line-clamp`, so the lookup misses. Owner: `react/ssr_attr.go`. |
| `st-value-bool` | drops the declaration | returns an error | port is stricter; arguably better, but it is a difference and `RenderToString` fails a tree React renders. |
| `st-string-value` | throws | accepts the string as a pre-formatted declaration list | port is laxer. `FormatStyle` documents the string form as an escape hatch; React refuses it outright. |
| `doc-form` | — | — | composite: boolean `=""` plus React's `<input>` attribute reordering. |

## Documented deviations (8)

**Historical list:** the current report has only the two documented cases identified above.

Counted separately from mismatches, reported by both runners, and each asserted
to *still* differ — a deviation that starts matching fails the suite so the
marker cannot rot.

| case | why |
| --- | --- |
| `order-insertion` | attribute output order: insertion vs sorted |
| `av-input-type-order` | React's `<input>` serializer puts `type` first |
| `av-option-value-order` | React's `<option>` serializer puts `selected` last |
| `rts-adjacent-text`, `rts-adjacent-numbers`, `rts-fragment-texts` | `renderToString` inserts `<!-- -->` between adjacent text nodes for hydration; the port has no client, so `RenderToString` is an alias of `RenderToStaticMarkup` |
| `void-meta` | React 19 hoists a nested `<meta>` into the head |
| `void-img-src` | React 19 emits a `<link rel="preload" as="image">` for `img[src]` |

## What this corpus does not cover

This section describes the shared JSON rendering corpus, not the independent React feature oracle suites above.

Named so the 72.16 % is not read as a claim about more than it measures:

- **Streaming**: `renderToPipeableStream`/`renderToReadableStream`, suspense
  boundaries flushing out of order, selective hydration. The port has no
  streaming renderer, so there is nothing to diff.
- **Hydration**: markers, `useId` values, `suppressHydrationWarning`.
- **Hooks during SSR**: state, effects (which must *not* run), context, memo,
  Suspense fallbacks. All exist in the port and all are currently `untested`
  here — the next corpus to write.
- **Server Components / server actions** (`rsc/`), and the router (`router/`).
- **Class components**, refs, and the event system, which the port does not have.
