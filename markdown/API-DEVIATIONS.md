# API deviations from CONTRACTS.md §1 (markdown)

Every signature in the contract is implemented exactly as written. The notes
below record the places where the contract was ambiguous or incomplete and the
implementation had to make a choice, plus the additions made on top of it.

## 1. List metadata mapping

The contract's `Node` has no field for a list's ordered/bullet kind, its bullet
or delimiter character, or an ordered list's start number — all of which are
required to render `<ul>` vs `<ol start="N">` and to decide whether a change of
bullet character starts a new list. These are carried on the existing fields:

| Field         | List node                                   | Item node        |
| ------------- | ------------------------------------------- | ---------------- |
| `Info`        | `"bullet"` or `"ordered"`                   | same as parent   |
| `Literal`     | bullet char (`-`, `*`, `+`) or delimiter (`.`, `)`) | same as parent |
| `Level`       | start number of an ordered list             | same as parent   |
| `Tight`       | list tightness                              | —                |

The contract comments `Level` as "heading level / list depth". List depth is
derivable from the tree, so `Level` is used for the start number instead, which
is not otherwise representable.

## 2. `Options.HTML == false`

The contract describes `HTML` as "allow raw HTML blocks/inline". When it is
false this implementation *escapes* the raw HTML (the markdown-it behaviour)
rather than dropping it or substituting a placeholder comment (the cmark
behaviour). `Render`, `RenderTo` and `DefaultOptions` all set `HTML: true`, so
the CommonMark-strict path is unaffected.

## 3. Additions

These are supersets of the contract; nothing in it was changed or removed.

- `DefaultOptions() Options` — reports the configuration used by the
  package-level `Render`/`RenderTo`/`Parse` (`Options{HTML: true}`).
- `(*Markdown).Parse(src string) *Node` — the contract only has a package-level
  `Parse`; the method form lets an options-configured renderer expose its AST.
- `NodeType.String() string` and `NodeType.IsBlock() bool`.
- `(*Node).AppendChild`, `.FirstChild`, `.LastChild`, `.Parent`, `.Walk` —
  the contract's `Node` has no parent pointer in its exported field list, so
  `Parent()` is a method over an unexported field.
- `ErrMarkdown` and `ErrWrite` — the family requires wrapped sentinel errors
  usable with `errors.Is`. `RenderTo` is the only fallible entry point; its
  error wraps `ErrWrite` (which wraps `ErrMarkdown`) *and* the underlying
  writer error, so all three match with `errors.Is`.
