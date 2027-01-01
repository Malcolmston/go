# Deliberate API scope and deviations

This is deliberately a non-executable interpolation subset, not an EJS interpreter. No JavaScript expressions, loops, code tags, includes, custom delimiters, file access, reflection or function calls. Raw output is not sanitized. Do not use untrusted data with raw tags. Only named map paths, not arbitrary expressions.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
