# Deliberate API scope and deviations

Named-reference output selection (useNamedReferences), strict mode, attribute-context decoder behavior, and JavaScript lone surrogate handling are outside scope. Inputs are UTF-8 Go strings; this is not an HTML or URL sanitizer or a context-independent XSS defense.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
