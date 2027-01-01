# API deviations from fast-xml-parser@5.12.2

This is an initial, independently implemented subset of the upstream API, not an exhaustive JavaScript drop-in replacement.

## Explicit compared deviations

The upstream parity harness contains a case for each of the following differences.

1. **One document element.** The Go parser and builder reject multiple top-level root elements instead of allowing XML fragments.
2. **No DTD or directive support.** All XML directives, including a DOCTYPE with no custom entities, are rejected. There is no external resource resolution.
3. **Numeric character references.** The Go parser decodes XML numeric character references using the standard XML rules; the pinned upstream default retains them in the tested example.
4. **Processing instruction contents.** Non-declaration processing instructions are represented by their target name and empty content; pseudo-attributes/text within the processing instruction are not retained.
5. **Deterministic map order.** Go maps are sorted lexically when built, unlike JavaScript object's insertion order; preserve-order data provides explicit sibling ordering.
6. **Prefixed grouped attributes.** Grouped attribute names accept raw or prefixed keys; the Go builder strips the prefix in either case rather than producing invalid attribute names.
7. **Invalid XML output names.** The Go builder rejects an invalid XML name rather than emitting malformed XML.

## Other scope restrictions

- Parser/build/validation APIs return Go values and errors, not JavaScript throws or validation result objects. Error messages are not upstream-identical.
- Parsing is always strict: there is no equivalent of the upstream optional validation flag. There is no fragment input, HTML parsing, unpaired tag support, or loose attribute syntax.
- Attribute and text customization supports fixed keys; empty string for those keys means the default, not an empty prefix.
- Namespace prefix handling is lexical, not URI-aware namespace validation. Removing prefixes that would collide on an attribute returns an error.
- Numeric conversion is a finite IEEE-754 float64 subset. strnum options, numeric formatting, whitespace details, and unusual numeric cases may differ outside the measured corpus.
- Comments are discarded. CDATA is treated as text; comment/CDATA property-name customization and separate markers are not available.
- Only UTF-8 XML 1.0 declarations are supported. The builder accepts valid declaration attributes; arbitrary processing instruction data is unsupported.
- XML declaration metadata cannot round-trip if its attributes were ignored; parse with attributes included or ignore the declaration entirely.
- Array forcing uses exact element paths (ArrayPaths) instead of upstream callbacks, matchers or attribute paths.
- Callback-based custom value/name processors, stop nodes, HTML entities, entity APIs, name sanitization settings, and parser/builder plugins are out of scope.
- Non-order-preserving mode loses interleaving and positions of text among children; multiple text segments are joined. Formatting mixed content omits extra indentation instead of inserting new whitespace into the text.
- The builder accepts map[string]any, []any, strings, booleans, numerical scalar types and nil. Non-JSON objects, nested repeated-element arrays and unsupported scalar data are rejected.
- Empty/invalid XML documents and names, cyclic values and duplicate normalized attributes either fail validation or hit bounded limits. No partial XML or partial parsed result is returned on error.
- Bounds on input/output size, nesting and token/node counts intentionally constrain the implementation.
- The scoped parity percentage excludes declared deviations and measures the checked-in corpus only; it does not establish full upstream conformance or production readiness.
