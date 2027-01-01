# Deliberate API scope and deviations

Does not implement all validator.js functions, locale-specific validators, custom options, email display names/quoted local parts, Unicode email, URL semantics, or locale-specific number parsing. Length counts Unicode runes. Input strings are not coerced.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
