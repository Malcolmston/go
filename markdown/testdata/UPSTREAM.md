# Upstream conformance corpus

`commonmark-spec-0.31.2.json` is the official CommonMark conformance test suite,
vendored verbatim so that `upstream_parity_test.go` measures this port against
the same vectors the reference implementations are measured against.

| | |
| --- | --- |
| Source URL | <https://spec.commonmark.org/0.31.2/spec.json> |
| Specification | CommonMark 0.31.2 |
| Cases | 652 |
| Retrieved | 2026-07-24 |
| Checksum | see `git log` for the commit that introduced the file (byte-for-byte as served) |

Each entry has the fields the spec generator emits:

```json
{
  "markdown": "\tfoo\tbaz\t\tbim\n",
  "html": "<pre><code>foo\tbaz\t\tbim\n</code></pre>\n",
  "example": 1,
  "start_line": 355,
  "end_line": 360,
  "section": "Tabs"
}
```

`markdown` is the input, `html` is the expected HTML fragment, `section` and
`example` locate the case in the published spec (for example, section "Tabs",
example 1, is at <https://spec.commonmark.org/0.31.2/#example-1>).

## License and attribution

The CommonMark specification — and the test suite extracted from it — is
copyright 2014–2024 John MacFarlane and is released under the
**Creative Commons Attribution-ShareAlike 4.0 International licence**
(CC BY-SA 4.0), <https://creativecommons.org/licenses/by-sa/4.0/>. The file is
redistributed here unmodified, for conformance testing, with attribution to its
authors.

The Go port in this repository is an independent re-implementation and is
licensed under the MIT licence (see `LICENSE`). It is not affiliated with,
endorsed by, or derived from the source of markdown-it or any other CommonMark
implementation; only the published test vectors above are reused.
