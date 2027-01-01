# API deviations from docx.js 9.24.0

This is an independent initial implementation of DOCX file generation, not
a complete port of every document API.

- Go types are explicit, with errors returned by pack/validation. A paragraph
  accepts plain Text or a slice of ordered Runs; direct run italic formatting
  uses Go's Italic field instead of JS's italics option.
- One body/section, default A4 portrait size and margins. User-specified
  sections, page layout and orientation, complex style customization, themes
  and default style inheritance are not implemented.
- The supported run surface includes plain text, breaks, bold, italic, single
  underline, RGB color, font, and size. The supported paragraph surface
  includes standard heading styles, alignment, spacing after, and page break
  before. Other formatting and fields are out of scope.
- Editing/reading existing files, template replacement, tables, images,
  headers, footers, hyperlinks, lists, comments, tracked changes, footnotes,
  embedded objects, equations and charts are not implemented.
- The writer emits its own small heading style definitions. The upstream
  default style inheritance and concrete styling may differ; output layout,
  styles.xml, internal IDs, ZIP ordering, metadata revision and timestamps
  are not byte-identical. Explicit title, creator, description are retained,
  but automatic upstream metadata values are not generated.
- Invalid XML characters and unsupported styles are rejected. Font sizes
  are limited to 1–1638 half-points (0 means unset), spacing after to 0–31680
  twips (0 means unset), and explicit break count to 0–1000.
- The parity harness checks editable text/run/paragraph XML semantics,
  standard heading definitions, explicit metadata and default section layout.
  It does not independently open documents in Microsoft Word or compare
  rendered visual appearance.
