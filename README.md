# markdown

A CommonMark renderer for Go, implementing the
[CommonMark 0.31.2](https://spec.commonmark.org/0.31.2/) specification — the
same grammar `markdown-it` and `cmark` implement. It parses Markdown source into
a document AST and renders it to an HTML fragment, and it is built entirely on
the Go standard library: no third-party modules, no cgo, no `require`
directives.

## Features

- **One-call rendering**: `Render(src)` returns an HTML fragment with
  CommonMark-strict defaults; `RenderTo(w, src)` streams the same output to any
  `io.Writer`.
- **Configurable renderer**: `New(Options{...})` returns a reusable `*Markdown`
  with `HTML` (allow raw HTML blocks and inline HTML, CommonMark default true),
  `Typographer` (smart quotes and dashes), `LineBreaks` (render `"\n"` inside a
  paragraph as `<br>`), and `LinkTarget` (add a `target` attribute to generated
  links).
- **Blocks**: ATX and setext headings, paragraphs, indented and fenced code
  blocks (with info strings), block quotes, bullet and ordered lists with
  CommonMark tightness rules, thematic breaks, HTML blocks (all seven types),
  and link reference definitions.
- **Inlines**: emphasis and strong emphasis under the full left/right-flanking
  delimiter-run rules, code spans, inline links and images, reference links
  (full, collapsed, and shortcut), autolinks, raw inline HTML, HTML entity and
  numeric character references, backslash escapes, and hard and soft line
  breaks.
- **AST access**: `Parse(src)` returns the `*Node` tree (`Type`, `Literal`,
  `Level`, `Destination`, `Title`, `Info`, `Tight`, `Children`) so documents can
  be inspected or transformed instead of rendered.
- **Correct escaping** of text, attribute values, and URL destinations, matching
  the spec's reference output byte for byte.
- **Link sanitizing by default**: `javascript:`, `vbscript:`, `file:` and
  `data:` destinations are rejected (see **Security** below), with the policy
  overridable via `Options.ValidateLink`.
- Wrapped sentinel errors for use with `errors.Is`.
- Verified against the upstream CommonMark conformance suite — all 652 spec
  examples are vendored and executed on every run (see **Parity** below).

## Install

```sh
go get github.com/malcolmston/markdown
```

Requires Go 1.24 or newer.

## Usage

### Render a document

```go
package main

import (
    "fmt"

    "github.com/malcolmston/markdown"
)

func main() {
    src := "# Title\n\nSome *emphasis*, some `code`, and a [link](https://example.com).\n"
    fmt.Print(markdown.Render(src))
}
```

```html
<h1>Title</h1>
<p>Some <em>emphasis</em>, some <code>code</code>, and a <a href="https://example.com">link</a>.</p>
```

### Stream to a writer

```go
if err := markdown.RenderTo(os.Stdout, src); err != nil {
    log.Fatal(err)
}
```

`RenderTo` returns only the underlying writer's error; Markdown itself has no
parse errors — every input is a valid document.

### Configure the renderer

```go
md := markdown.New(markdown.Options{
    HTML:        false,           // escape raw HTML instead of passing it through
    Typographer: true,            // "quotes" -> curly quotes, --- -> em dash
    LineBreaks:  true,            // a newline inside a paragraph becomes <br>
    LinkTarget:  "_blank",        // add target="_blank" to generated links
})

fmt.Print(md.Render("line one\nline two\n"))
// <p>line one<br>
// line two</p>
```

A `*Markdown` is safe to reuse for many documents.

### Walk the AST

```go
doc := markdown.Parse("# Title\n\n- one\n- two\n")

var walk func(*markdown.Node)
walk = func(n *markdown.Node) {
    if n.Type == markdown.Heading {
        fmt.Printf("h%d\n", n.Level)
    }
    for _, c := range n.Children {
        walk(c)
    }
}
walk(doc)
```

`Node.Type` is one of `Document`, `Paragraph`, `Heading`, `BlockQuote`, `List`,
`Item`, `CodeBlock`, `HTMLBlock`, `ThematicBreak`, `Text`, `Emph`, `Strong`,
`Link`, `Image`, `Code`, `HTMLInline`, `SoftBreak`, or `HardBreak`.

## Security

Rendering untrusted Markdown produces untrusted HTML. What this library does and
does not defend against:

### Link and image destinations are sanitized

`ValidateLink` is the Go form of markdown-it's `md.validateLink`. It rejects the
`javascript:`, `vbscript:`, `file:` and `data:` schemes — `data:` is allowed back
only for the four inert image payloads (`data:image/gif;`, `png;`, `jpeg;`,
`webp;`) that cannot carry script. A rejected destination is replaced with the
empty string, so the link or image still renders, with `href=""` / `src=""`,
exactly as markdown-it does.

```go
markdown.Render("[click](javascript:alert(1))")
// <p><a href="">click</a></p>
```

Matching is case-insensitive and ignores ASCII control characters and spaces
anywhere in the scheme, and character references in a destination are decoded
before validation, so all of these are caught:

| Input | Result |
| --- | --- |
| `[x](JaVaScRiPt:alert(1))` | `href=""` |
| `[x](  javascript:alert(1))` | `href=""` |
| `[x](<javascript:alert(1)>)` | `href=""` |
| `[x](&#x6a;avascript:alert&lpar;1&rpar;)` | `href=""` |
| `[x](java&#x09;script:alert(1))` | `href=""` |
| `[x]: vbscript:x` + `[x]` | `href=""` |
| `<javascript:alert(1)>` (autolink) | `href=""` |
| `![x](data:text/html,<script>…)` | `src=""` |
| `![x](data:image/png;base64,…)` | allowed |

(The control-character stripping is *stricter* than markdown-it, which only
trims the ends of the string. Browsers strip tabs and newlines from a URL before
resolving its scheme, so a renderer must too.)

Sanitizing happens at parse time, so `Parse` returns an AST whose `Destination`
fields are already safe — a caller that renders the tree itself cannot
reintroduce the payload. Override the policy per renderer:

```go
md := markdown.New(markdown.Options{
    HTML: false,
    ValidateLink: func(u string) bool { return strings.HasPrefix(u, "https://") },
})
```

Passing `func(string) bool { return true }` disables sanitizing entirely, for
input that is already trusted.

### Attribute values are escaped

Titles, image `alt` text, the fenced-code info string's `language-` class, and
`LinkTarget` are all HTML-escaped, and destinations are percent-encoded, so no
part of a document can break out of the attribute it is rendered into.

### Raw HTML is off by default

`Render`, `RenderTo` and `Parse` use `DefaultOptions()`, which sets
`HTML: false`: raw HTML in the source is **escaped**, so `<script>alert(1)</script>`
renders as text. This mirrors markdown-it, whose `default` preset also sets
`html: false`. These entry points are safe to hand untrusted input.

CommonMark *requires* raw HTML to pass through, so full spec conformance needs
`New(CommonMarkOptions())` — markdown-it's `commonmark` preset. That
configuration emits `<script>` and any other markup verbatim, so use it only for
source you trust, or sanitize its output downstream.

```go
markdown.Render(userInput)                    // safe: raw HTML escaped
markdown.New(markdown.CommonMarkOptions()).   // spec-conformant: raw HTML passes
    Render(trustedInput)
```

The conformance suite is measured against `CommonMarkOptions()` and still scores
652/652 (100%); the safe default costs nothing there because the two presets are
tested separately.

### Resource limits

Parentheses in a bare link destination may nest 32 deep (the same limit `cmark`
applies); beyond that the destination is not a link. Without this an input of
`strings.Repeat("[a](", n)` cost O(n²) — 800 KB took over two minutes. There is
no other depth limit: deeply nested block quotes, lists, brackets and emphasis
are handled recursively and rely on Go's growable goroutine stacks;
`fuzz_test.go` renders 50,000-deep versions of each on every run, plus a
`FuzzRender` target.

## Parity

The official CommonMark 0.31.2 conformance corpus — all 652 examples from
<https://spec.commonmark.org/0.31.2/spec.json> — is vendored at
`testdata/commonmark-spec-0.31.2.json` and executed by
`upstream_parity_test.go`, one named subtest per spec example. The corpus is
redistributed unmodified under CC BY-SA 4.0; see `testdata/UPSTREAM.md` for full
provenance and attribution.

**Measured score: 652 / 652 = 100.0%** of the CommonMark 0.31.2 conformance
suite, as of 2026-07-24. Every section — Tabs, Backslash escapes, Entity and
numeric character references, Precedence, Thematic breaks, ATX headings, Setext
headings, Indented code blocks, Fenced code blocks, HTML blocks, Link reference
definitions, Paragraphs, Blank lines, Block quotes, List items, Lists, Inlines,
Code spans, Emphasis and strong emphasis, Links, Images, Autolinks, Raw HTML,
Hard line breaks, Soft line breaks, and Textual content — is at 100%.

Run the suite yourself and read the per-section breakdown:

```sh
go test -run TestUpstreamParitySummary -v ./...
```

The number above is measured, not estimated: it is the fraction of the 652
upstream examples whose rendered output matches the spec's expected HTML byte
for byte. The `knownGaps` allowlist in `upstream_parity_test.go` — the mechanism
for recording a case that is compared but not yet enforced — is consequently
empty, and `parityFloor` is pinned at 1.0 so any regression fails CI.

### Honest scope of that number

100% here means 100% of the *CommonMark specification*, which is what this
library implements. It is not a claim of full `markdown-it` parity, and the
following are genuine, deliberate gaps:

- **No GFM or markdown-it extensions.** Tables, strikethrough, task lists,
  footnotes, definition lists, and `~~`/`==` inline syntax are outside
  CommonMark and are not implemented. The spec suite does not test them.
- **No plugin or rule architecture.** `markdown-it`'s rule chain,
  `md.use(plugin)`, `md.enable(...)` / `md.disable(...)`, the `commonmark` /
  `default` / `zero` presets, and `md.renderer.rules.<token> = fn` overrides all
  have no equivalent. `Options.ValidateLink` is the one markdown-it hook that is
  implemented; the AST from `Parse` is the extension point for everything else.
  Note also that `DefaultOptions()` corresponds to markdown-it's **`commonmark`**
  preset (`html: true`), not its `default` preset (`html: false`).
- **No `linkify`.** Bare URLs in text are not auto-linked; only CommonMark
  `<...>` autolinks are.
- **`Typographer` is an approximation.** Smart quotes and dashes are outside the
  spec, so there are no upstream vectors for them; the implementation follows
  markdown-it's documented behaviour but is not vector-verified.
- **`LineBreaks` and `LinkTarget`** likewise sit outside the spec and are
  therefore covered only by this repository's own unit tests.
- **No source-position mapping** on AST nodes.

## License

MIT — see [LICENSE](LICENSE).

This is an independent re-implementation of the CommonMark specification from
its published text and conformance suite. It is not affiliated with, endorsed
by, or derived from the source code of `markdown-it`, `cmark`, or the CommonMark
project.
