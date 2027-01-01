# Deliberate API scope and deviations

Non-finite Infinity and NaN are rejected intentionally because the Go output and strict JSON consumers cannot represent them; unquoted escaped identifiers are outside scope. Parser nesting is limited to 256 levels. Marshal uses standard JSON, not JSON5.stringify formatting/replacers.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
