# Deliberate API scope and deviations

No custom delimiters, lambdas, partials, dynamic template loading, arbitrary object property reflection, or JS execution. Use map[string]any and []any as nested data. Raw tags are intentional unescaped output. Render bounds template bytes, nesting and output size.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
