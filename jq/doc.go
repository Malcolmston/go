// Package jq is a standard-library-only implementation of the jq query
// language (jqlang/jq 1.7 semantics).
//
// # Overview
//
// A jq program is a filter: it takes one JSON value as input and produces a
// stream of zero or more JSON values as output. Every expression in the
// language is such a generator, and the whole evaluator is built around that
// idea — Query.RunFunc pushes each output to a callback as it is produced, so
// "empty" yields nothing, "1,2,3" yields three values, and "first(range(1e9))"
// stops after the first. There are no third-party dependencies and no cgo.
//
// # Values
//
// Values are ordinary Go values: nil for JSON null, bool, float64 for every
// number, string, []any for arrays, and map[string]any for objects. Unmarshal
// decodes JSON into that shape and Marshal encodes it back, using jq's own
// number formatting (integral values print without a trailing ".0") and jq's
// string escaping. Object key order is not preserved; keys are emitted sorted,
// so keys and keys_unsorted return the same thing.
//
// # Running a program
//
//	q, err := jq.Compile(".users[] | select(.age > 30) | .name")
//	out, err := q.Run(input)
//
//	// or, in one call:
//	out, err := jq.Eval(".a.b", map[string]any{"a": map[string]any{"b": 1}})
//
// Query.WithVariables binds values a program can reach as $name, and
// Query.RunFunc streams results, stopping as soon as the callback returns an
// error. A compiled Query is immutable and safe for concurrent use.
//
// # Language support
//
// The implementation covers the core language: identity, field, index, slice
// and iteration (including the optional forms ".a?" and ".[]?"), pipe, comma,
// the alternative operator "//", arithmetic and comparison, and/or/not,
// if/then/elif/else/end, try/catch and the postfix "?", reduce and foreach,
// "as" bindings with array and object destructuring (including the "?//"
// alternative patterns), label/break, user-defined functions with filter
// arguments and closures, string interpolation, the @base64, @base64d, @csv,
// @tsv, @html, @uri, @json, @sh and @text format strings (also usable as
// interpolation prefixes, as in @base64 "x=\(.x)"), object and array
// construction, recursive descent (".." and recurse), path expressions
// (path, getpath, setpath, delpaths, paths, leaf_paths, del) and every
// assignment operator: =, |=, +=, -=, *=, /=, %= and //=.
//
// Path expressions are first class: an expression is evaluated together with
// the location it came from, so "path(.a[0].b)" reports ["a",0,"b"] and
// "(.a,.b) |= .+1" updates both locations. An expression that does not denote a
// location, such as "path(1+1)", fails with a runtime error.
//
// Most builtins that jq itself writes in jq — map, select, recurse, to_entries,
// first, limit, until, walk, paths, del and the rest — are likewise defined in
// jq here (see the package's prelude), which is what makes them behave
// correctly inside path expressions and as generators.
//
// # Regular expressions
//
// test, match, capture, scan, sub, gsub, split/2 and splits use the standard
// library's regexp package, which implements RE2. RE2 guarantees linear-time
// matching, but unlike the Oniguruma engine that jq links against it does not
// support backreferences or lookaround assertions; programs using those
// constructs fail with a runtime error rather than matching. The "g", "i", "x",
// "n", "s", "m" and "p" flags are honoured. This is a deliberate, documented
// parity gap.
//
// # Bounded evaluation
//
// jq programs can diverge — "repeat(.)" and "recurse(.+1)" never terminate. A
// Query therefore carries a step budget (DefaultMaxSteps) and a nesting depth
// limit (DefaultMaxDepth); exceeding either fails with ErrStepLimit, which the
// program's own try/catch cannot intercept. Query.WithMaxSteps raises, lowers
// or disables the budget. A caller that wants full control can instead run with
// no budget and stop iteration from RunFunc.
//
// # Errors
//
// Compile failures are *CompileError and match errors.Is(err, jq.ErrCompile).
// Failures raised while running — type errors from operators and builtins, and
// values raised by the program's own error/0 and error/1 — are *RuntimeError
// and match errors.Is(err, jq.ErrRuntime); type errors additionally match
// jq.ErrType, and RuntimeError.Value returns the raw value carried by error/1.
// A step budget overrun is ErrStepLimit and an escaped break is ErrBreak.
//
// # Known differences from upstream jq
//
//   - Object key order is not preserved (Go maps are unordered).
//   - Numbers are float64 throughout; jq 1.7 preserves the literal text of
//     numbers that pass through a program unchanged, and this port does not.
//   - JSON input must be strict: the non-standard nan, NaN and Infinity
//     literals that jq's own parser accepts are rejected by Unmarshal.
//   - Modules (import, include, modulemeta) and the streaming builtins are not
//     implemented.
//   - Regular expressions are RE2, as described above.
//
// This package is a re-implementation, not a binding, and is not affiliated
// with the jq project.
package jq
