# Initial API scope and deviations

Upstream: zod@4.6.7. The API is Go-native, independently implemented.

- Parse returns (any, error) instead of throwing; SafeParse returns Result. TypeScript static type inference and compile-time schema generics have no equivalent here.
- Object fields are a Go map; the order of issues and unknown keys is deterministic (sorted) rather than based on JavaScript property insertion order.
- Inputs are JSON-compatible Go values; typed slices and string-key maps are accepted. Struct reflection, JavaScript undefined as a public value, symbols, functions, promises and arbitrary JS object types are not supported.
- Strings are counted in Unicode code points to match the pinned upstream tested release. RE2 is not JavaScript's regexp engine; email and Unicode case/whitespace handling are a scoped approximation.
- Numeric inputs use float64 JSON semantics. Excess precision and arbitrary precision integers are not preserved. Int enforces the JS safe integer range.
- Schema construction is immutable. Object shape modifiers require a direct object schema. Custom callbacks execute synchronously; user callback panics are not recovered.
- Error messages and ancillary issue metadata are not byte-exact. Unions return a flat invalid_union issue rather than branch-specific errors; refinements and transformations do not reproduce every upstream issue-aggregation or execution-order edge case.
- No support yet for tuples, discriminated unions, records, intersections, coercion, JSON Schema export, async parsing, codecs, recursive schemas, lazy schemas, error maps/localization or full Zod 4 format inventory.
- Only the checked-in live parity cases are scored (acceptance, normalized parsed value, issue codes/paths/unknown keys). No expected upstream answers are hand-written; failures are reported instead of silently excluded.
