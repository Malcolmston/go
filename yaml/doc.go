// Package yaml is a standard-library-only implementation of YAML 1.2: a
// parser, a schema resolver, a reflection-based codec and an emitter.
//
// # Overview
//
// The Go standard library has no YAML support, so almost every project reaches
// for a third-party module. This package fills that gap using nothing but the
// standard library — no cgo, no generated parser, and a go.mod with zero
// require directives. The API deliberately mirrors the shape people already
// know from gopkg.in/yaml.v3 (Marshal, Unmarshal, Encoder, Decoder, Node), so
// migrating is mostly a matter of changing the import path.
//
// # Quick start
//
//	var conf struct {
//	        Name    string   `yaml:"name"`
//	        Ports   []int    `yaml:"ports,flow"`
//	        Verbose bool     `yaml:"verbose,omitempty"`
//	}
//	err := yaml.Unmarshal(data, &conf)
//	out, err := yaml.Marshal(conf)
//
// Streams of several documents are read with Decoder, which returns io.EOF
// after the last document, and written with Encoder, which separates documents
// with "---" and is flushed by Close.
//
// # What the parser supports
//
// Block sequences and mappings (including compact nesting such as "- key: v"),
// flow collections ("[a, b]", "{k: v}"), explicit keys ("? key"), multi-document
// streams ("---" and "..."), %YAML and %TAG directives, anchors and aliases,
// merge keys ("<<"), plain, single-quoted and double-quoted scalars with the
// full escape set (\n \t \" \\ \xNN \uNNNN \UNNNNNNNN), and literal ("|") and
// folded (">") block scalars with strip, clip and keep chomping plus explicit
// indentation indicators. Errors are *SyntaxError values carrying the line and
// column at which the problem was found.
//
// # Schema
//
// Untagged scalars are resolved with the YAML 1.2 core schema:
//
//	null | ~ | (empty)        -> nil
//	true | false              -> bool   (also True/TRUE/False/FALSE)
//	0b1010 is NOT special; 12, 0o14, 0xC -> int
//	1.5, 1e3, .inf, -.inf, .nan          -> float64
//	everything else                      -> string
//
// This is YAML 1.2, not YAML 1.1: "yes", "no", "on" and "off" are ordinary
// strings, and sexagesimal numbers such as "12:30" are strings too. Explicit
// tags (!!str, !!int, !!float, !!bool, !!null, !!seq, !!map, !!binary,
// !!timestamp) override resolution, and unknown or local tags (!custom) are
// preserved on the Node so callers can act on them.
//
// # Nodes
//
// Unmarshal into a *Node to get the document tree rather than Go values. A Node
// keeps its kind, tag, anchor, presentation style, source position and its
// head, line and foot comments, which is what makes comment-preserving
// round-trips possible. Node.Decode converts a subtree into a Go value and
// Node.Encode builds a subtree from one, so custom Marshaler and Unmarshaler
// implementations can work at whatever level they prefer.
//
// # Struct tags
//
// Field names default to the lowercased Go field name. The `yaml` tag supports
// a name plus the options "omitempty" (skip zero values), "flow" (emit this
// field's collections in flow style), "inline" (hoist an embedded struct's
// fields, or collect unmatched keys into a map), and "-" (ignore the field).
// encoding.TextMarshaler and encoding.TextUnmarshaler are honoured for scalars,
// time.Time uses RFC 3339, and time.Duration uses the time.ParseDuration
// spelling.
//
// # Errors
//
// Decoding does not stop at the first field that does not fit: mismatches are
// collected into a *TypeError while every other field is still stored. All
// errors wrap sentinels, so they can be classified with errors.Is:
//
//	errors.Is(err, yaml.ErrSyntax)
//	errors.Is(err, yaml.ErrTypeMismatch)
//	errors.Is(err, yaml.ErrUnknownAnchor)
//	errors.Is(err, yaml.ErrAliasBomb)
//
// # Alias-expansion guard
//
// Aliases make it possible to write a small document that expands to an
// enormous value — the "billion laughs" attack:
//
//	a: &a [x, x, x, x, x, x, x, x, x]
//	b: &b [*a, *a, *a, *a, *a, *a, *a, *a, *a]
//	c: &c [*b, *b, *b, *b, *b, *b, *b, *b, *b]
//	...
//
// Decoding counts the nodes it visits, and a document that would expand past
// the budget fails with an error wrapping ErrAliasBomb instead of exhausting
// memory. Recursive anchors are caught by the same counter.
//
// # Emitting
//
// The emitter indents by four spaces by default (Encoder.SetIndent changes
// that), quotes any scalar whose plain form would be read back as something
// else, writes multi-line strings as literal block scalars when that
// round-trips exactly, and falls back to double quotes when it does not. The
// goal is stability — Unmarshal, Marshal, Unmarshal returns the same value —
// rather than matching another implementation byte for byte.
//
// This package is an independent re-implementation, MIT licensed, and is not
// affiliated with or endorsed by the YAML project, PyYAML or js-yaml.
package yaml
