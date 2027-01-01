# Deliberate API scope and deviations

This is a common-tag subset, not a full Turndown rule/plugin engine. DOM inputs, rule customization, reference links, every whitespace edge case, arbitrary malformed HTML and full Markdown extension compatibility are not guaranteed. Not an HTML sanitizer or URL validator; handle untrusted output according to renderer policy.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
