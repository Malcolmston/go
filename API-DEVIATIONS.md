# Deliberate API scope and deviations

Malformed escapes are errors rather than the npm package’s tolerant repair behavior; only valid UTF-8 is supported. Does not implement other array formats, URL/hash helpers, parseNumbers/parseBooleans modes, type overrides, custom sort or nested object encoding.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
