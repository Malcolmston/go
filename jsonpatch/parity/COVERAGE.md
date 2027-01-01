# Upstream coverage

Reference: pinned npm dependency fast-json-patch@3.1.1, installed with
`npm ci`. The Go runner imports the local module, and returns structured
outcomes for the same input cases. No expected answers are manually embedded.

| Upstream surface | Go surface | Compared |
|---|---|---|
| applyPatch | ApplyPatch | final document, original input, removed/test/index metadata, failure category/index |
| applyOperation | ApplyOperation | final document, original input, removed/test/index |
| compare | Compare | exact operation list and resulting document |
| validate | Validate | success or failure category/index |
| getValueByPointer | GetValueByPointer | resolved JSON value |
| deepClone | DeepClone | Go unit tests; copy ownership also exercised indirectly |
| escape helper | EscapePointerSegment | Go unit tests and escaped pointer cases |
| observe/generate/unobserve | Not supported | Excluded |

The harness canonicalizes JSON object property order before comparisons; array
order and operation order are preserved. Intermediate document snapshots are
not compared because the upstream results hold mutable references; see
API-DEVIATIONS.md. Declared deviations are accepted only when their specific
expected structural difference is observed. All other mismatches fail the run.

Run from this directory:

```sh
npm ci
npm run parity
```

The resulting parity.json includes counts, groups, mismatch identifiers and
declared deviation identifiers. The percentage is matches divided by matches
plus unexpected mismatches; declared deviations are reported separately and
not included in that denominator.
