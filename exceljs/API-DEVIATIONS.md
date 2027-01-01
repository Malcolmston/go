# API deviations from ExcelJS 4.4.0

The pinned upstream parity harness overrides the transitive unzipper dependency
to 0.12.5 for its security fix; the ExcelJS reference stays at 4.4.0.

- Go methods return errors and use an explicit workbook/worksheet API instead
  of overloaded JavaScript calls. Values are ordinary Go types; numerics are
  stored as binary64, as in Excel's usual numeric cell representation.
- The initial library supports worksheet creation, A1 access, row appending,
  cell values, scalar formula caches and nonstreaming XLSX reading/writing.
  It does not evaluate formulas or support shared/array formulas.
- Styles, typed dates, column widths, row heights, rich-text styling, merged
  cells, hyperlinks, charts, images, CSV, streaming APIs, comments, named
  ranges, sheet visibility, VBA and calculation chains are not preserved.
  Rich-text shared and inline strings are read as plain text.
- Unsupported cell types fail rather than silently inventing values.
  Reading and rewriting a workbook with features outside this scope is not
  lossless. Workbook input is bounded to 64 MiB compressed, 32 MiB per XML
  part and 128 MiB total extracted XML. Decoded shared strings are validated
  once, and logical cell/formula text is capped at 128 MiB across a read.
  Worksheets are limited to 4,096 per workbook; reading checks names with
  a single Unicode case-folded identity index. Invalid coordinates and names
  are rejected.
- Output ZIP layout, styles, internal XML IDs, and metadata are not expected to
  be byte-identical to upstream. The intended compatibility contract is the
  supported worksheet/cell model. No independent Microsoft Excel application
  rendering is performed by the parity harness.
