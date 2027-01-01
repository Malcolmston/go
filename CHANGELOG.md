# Changelog

## v0.2.0

- Move the Go module and imports to `goported.com/markdown`. Existing GitHub-path releases remain unchanged.

All notable changes to this project are documented in this file. The format is
loosely based on [Keep a Changelog](https://keepachangelog.com/), and the
project aims to follow semantic versioning.

## [0.1.0] - 2026-07-24

### Added

- Initial release: a CommonMark 0.31.2 renderer built entirely on the Go
  standard library — no third-party modules, no cgo, no `require` directives.
- `Render` / `RenderTo` render CommonMark source to an HTML fragment, with
  CommonMark-strict defaults (raw HTML enabled, no typographer, no forced line
  breaks).
- `New(Options)` returns a configurable `*Markdown` renderer with `HTML`,
  `Typographer`, `LineBreaks`, and `LinkTarget` knobs, and the same
  `Render` / `RenderTo` pair as methods.
- `Parse` exposes the document AST as a `*Node` tree (`NodeType`, `Literal`,
  `Level`, `Destination`, `Title`, `Info`, `Tight`, `Children`) for callers that
  want to walk or transform a document instead of rendering it.
- Block parsing: ATX and setext headings, paragraphs, indented and fenced code
  blocks, block quotes, bullet and ordered lists (including tightness), thematic
  breaks, HTML blocks, and link reference definitions.
- Inline parsing: emphasis and strong emphasis (full delimiter-run rules), code
  spans, inline and reference links and images, autolinks, raw inline HTML,
  entity and numeric character references, backslash escapes, and hard/soft line
  breaks.

### Testing

- Vendored the official CommonMark 0.31.2 conformance corpus (652 cases) at
  `testdata/commonmark-spec-0.31.2.json`; `upstream_parity_test.go` runs every
  case as a named subtest and logs a per-section parity summary. See
  `testdata/UPSTREAM.md` for provenance and the corpus's CC BY-SA 4.0
  attribution.
- Measured parity at release: **652/652 = 100.0%** of the CommonMark 0.31.2
  conformance suite. `parityFloor` in the parity suite is pinned at 1.0 so a
  regression fails CI. See the README's Parity section for the honest scope of
  that number — GFM/markdown-it extensions, the plugin chain, and source
  positions are out of scope.
