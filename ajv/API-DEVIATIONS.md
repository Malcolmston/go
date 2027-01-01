# Deliberate API scope and deviations

Only supported draft-07 keywords are accepted; no references, formats, custom vocabulary, schema dialect negotiation, JavaScript regex extensions, mutation, or Ajv error paths. Inputs normalized as JSON and arithmetic follows Go float64. Unicode strings use code points. No unbounded schema recursion.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
