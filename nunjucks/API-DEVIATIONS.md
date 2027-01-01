# Deliberate API scope and deviations

No arbitrary expressions, operators, functions, method calls, custom filters, reflection, includes, file access, imports, inheritance, macros or template-driven side effects. JSON-compatible Go map/slice data, simple identifiers, string/number/boolean literals and quote-delimited filter arguments only. Trim-marker syntax, escaping inside literals, exotic Unicode casing, loop variants and full runtime semantics not guaranteed. Output and rendering steps are bounded. Only use raw output where intended.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
