# Scope and API deviations

Reference: jsonata@2.2.1, pinned in parity/package-lock.json.

- Only local, finite JSON-compatible data is supported. Input is normalized
  with encoding/json, so numbers use float64 and objects are string-keyed Go
  maps. No external variable bindings, callbacks, function definitions,
  user-provided imports, assignment, or file/network operations are offered.
- The initial language supports named/backtick property steps, $, $$, numeric
  indexes, object and array constructors, selected expressions and functions.
  It does not implement wildcard and descendant traversal, generalized
  predicates, sorting/grouping, transform operators, regex, ranges, control
  flow, pipelines, bindings, recursion, or lambda functions.
- Object constructors require quoted literal keys. Numeric indexes are
  supported, but general boolean/index-sequence filtering is not.
- Operators cover numeric +, -, *, /, unary minus, string concatenation (&),
  and equality/inequality. Full comparison, boolean operators and operator
  syntax/precedence coverage are not claimed. Nonfinite arithmetic is rejected.
- Functions are limited to $exists, $count, $sum, $average, $min, $max, $length,
  $uppercase, $lowercase, $join, $string, $boolean, $not, and $number.
  Conversion rules, optional parameters, exact sequence semantics in
  complicated expressions, error positions/messages, and full JavaScript
  casting behavior are not claimed. The Go Unicode case conversion does not
  expand all multi-codepoint uppercase/lowercase mappings in the same way as
  JavaScript. Stringifying objects uses Go's deterministic key ordering.
- Inputs and expression nesting are bounded for parsing. Unsupported syntax
  produces errors; it is not executed as JavaScript. Each evaluation has
  a shared work/data budget (1,000,000 work units, 16 MiB accounted data,
  8 MiB normalized-input cap, 256 value-depth limit). Exhaustion returns
  the Go port's D9001 diagnostic instead of an unbounded result.
- The harness compares undefined separately from null, defined values as JSON,
  and error codes (rather than upstream message wording).
- The report's 100/100 live matches measure a specific initial corpus, not
  complete JSONata feature coverage. No case is excluded from that corpus.
