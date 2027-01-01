# Deliberate API scope and deviations

Does not implement jsdiff word/token extensions, patch generation/application, async callbacks, fuzzy application or custom comparators. Repeated-token ties may produce a different equally short edit alignment. The dynamic-programming matrix is capped at 4,000,000 cells to avoid unbounded quadratic work.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
