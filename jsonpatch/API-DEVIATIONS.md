# API deviations from fast-json-patch@3.1.1

The project targets the JSON-only semantics of fast-json-patch, not
JavaScript runtime mechanics. Deviations are intentional unless described
as unsupported. The measured report lists only exercised, differing cases.

## Deliberate differences

- **Copy by default:** ApplyPatch defaults to non-mutating input and validates
  all operations. Pass Options{MutateDocument: true} to mutate maps/slices.
  The returned document must still be used for root replacements and Go slice
  resize operations. Upstream defaults to mutable input and optional
  validation; validation is not bypassable here.
- **Patch value ownership and snapshots:** A patch never lends its object
  values by reference to the result. Copy operations clone; snapshots in
  PatchResult.Results are independent of subsequent edits. Upstream may expose
  mutable references. Snapshots cost memory proportional to patch length and
  document size; this initial version prioritizes correctness and clarity.
- **Error reporting:** Go returns errors instead of throwing. Error messages
  differ. Our index identifies the actual failing patch operation; for
  unresolved later array paths upstream reports zero even for the second
  operation. Twenty generated variants in the current measured corpus exercise
  this difference (one underlying behavior). Malformed typed fields can fail
  during Go JSON decoding rather than during operation validation.
- **Strict pointers:** Malformed tilde escapes are rejected; the measured
  strict-escape case differs from permissive upstream behavior. Array indices
  must use canonical non-negative decimal form; missing or malformed targets
  may have different detailed error names in corner cases.
- **Restricted keys:** The guarded-key policy rejects traversal through
  disallowed prototype-related path segments by default, including pointer
  reads. Ordinary Go maps have no JavaScript prototypes. There is no option
  to disable this guard; its error category can differ from upstream's JS
  exceptions.
- **Compare order:** Go maps have no insertion order, so Compare uses
  deterministic lexicographic key sorting and array index order.
  The generated patch can have a different order of independent object edits
  from upstream; applying it produces the same result. The measured
  compare-key-order case exercises this difference. Root scalar and
  container-type replacement are supported as direct replacement operations.
- **Numeric semantics:** Accepted Go JSON numbers are compared using exact
  serialized decimal representations without expanding huge powers, including
  json.Number. JavaScript operates on IEEE-754 JavaScript numbers and can
  lose precision; extreme numeric inputs are not part of the measured JS corpus.

## Not yet implemented or intentionally out of scope

- JavaScript object observation, proxy hooks, observe/generate/unobserve.
- Custom validator callbacks and disabling validation.
- Raw JavaScript undefined, functions, prototypes and other non-JSON values.
- Optimized persistent data structures, patch compression, and incremental
  change detection.
- Complete RFC 6902 community conformance suite and exhaustive upstream API
  coverage. The finite parity corpus is not a guarantee for every input.

See also [parity/COVERAGE.md](parity/COVERAGE.md) for the comparator contract.
