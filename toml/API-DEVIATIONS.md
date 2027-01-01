# Deliberate differences and unimplemented features

- Initial bounded subset, not a general-purpose TOML conformance implementation.
- Multiline strings and arrays, array-of-tables declarations, date/time literals, infinities and NaNs are unsupported.
- Numbers use signed int64 or finite float64. Python arbitrary-sized integers can exceed Go int64.
- Parse returns map[string]any instead of Python dict. Go exposes line-numbered errors; exact error wording and column data are not scored.
- Limits: 1 MiB input, 64 nested key/value levels, and 100,000 table
  bookkeeping nodes. Table metadata is stored by individual key component
  rather than duplicated paths.
- No writer, formatting preservation or typed struct decoding.
- Inline table/dotted key edge cases and full TOML 1.0 invalid-document corpus remain to be audited.
