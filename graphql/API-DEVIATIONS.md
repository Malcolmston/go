# Scope and API deviations

Reference: graphql@16.11.0 pinned by parity/package-lock.json.

- The Go API is a bounded local engine, not a complete GraphQL runtime.
  It handles one query operation without variables or arguments, fragments,
  directives, mutation operations, subscriptions or multiple-operation
  documents. Unsupported syntax is rejected. There are no network operations,
  resolver callbacks, side effects, execution extensions or dynamic scripting.
- Schema SDL support is intentionally limited to object types, built-in
  scalar references, list/non-null wrappers, and the root query declaration.
  It does not support schema directives, interfaces, unions, enums, inputs,
  custom scalars, complex descriptions or the full GraphQL validation rule set.
- The static resolver uses string-keyed maps for objects and Go slices/arrays
  for lists. Full introspection is not supported; __typename works for known
  object types.
- Validation includes field existence, scalar/object selection rules and
  same-level basic alias conflicts. Typo suggestions, all overlapping field
  merge conflicts, variable/argument checking and fragment rules are absent.
  Parsing and execution are bounded to ordinary finite JSON-like input. The
  implementation limits nesting and merges repeated selections using
  independently owned, amortized-linear sequence storage; all complete GraphQL language/validation
  errors and exact formatting are not claimed.
- Built-in scalar coercion and non-null propagation cover the committed
  ordinary cases. Non-standard Go numeric objects/edge-case JavaScript
  conversions and all invalid object/list types are not claimed equivalent.
- The 45/45 report is measured behavior for a selected initial corpus, not
  full upstream API coverage or specification conformance.

No fixture is skipped. Expand the corpus for each new capability and
document any intentional differences.
