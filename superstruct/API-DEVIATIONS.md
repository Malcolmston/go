# Deliberate API scope and deviations

Validation only; no coercion, default values, async tests, transformations, schema refs, conditional rules, localization or full error aggregation. Length uses Unicode code points with Go RE2 patterns. Optional only applies to absent object keys, distinct from explicit null. Object rejects extra keys by default; AllowUnknown corresponds to type() behavior. String can be empty. Fields are required by default.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
