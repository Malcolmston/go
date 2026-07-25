# API deviations and documented behaviour

Every signature in the shared contract (`Marshal`, `Unmarshal`, `Decoder`,
`Encoder`, `Node`, `Kind`, `Style`, `Node.Decode`, `Node.Encode`, `TypeError`)
is implemented exactly as specified. This file records the additions the
implementation makes on top of the contract, and the behavioural choices that a
reader might otherwise expect to go the other way.

## Additions (nothing in the contract changed)

| Symbol | Why |
| --- | --- |
| `Parse(data []byte) ([]*Node, error)` | The contract exposes `Node` but no way to obtain one for a whole stream without going through `Unmarshal`. `Parse` returns one `DocumentNode` per document. |
| `Marshaler` / `Unmarshaler` interfaces | Required by the task ("custom `Marshaler`/`Unmarshaler` interfaces taking a `*Node`"). `Unmarshaler` takes `*Node`; `Marshaler` returns `any`, which may itself be a `*Node`. |
| `SyntaxError{Line, Column, Msg}` | The task requires errors that carry line and column. Wraps `ErrSyntax`. |
| Sentinel errors `ErrSyntax`, `ErrUnknownAnchor`, `ErrAliasBomb`, `ErrTypeMismatch`, `ErrUnsupportedType`, `ErrInvalidUnmarshal`, `ErrClosed` | Family rule: wrapped sentinels usable with `errors.Is`. |
| Tag constants `NullTag`, `BoolTag`, `IntTag`, `FloatTag`, `StringTag`, `SequenceTag`, `MappingTag`, `BinaryTag`, `TimestampTag`, `MergeTag` | Avoids stringly-typed comparisons against `Node.Tag`. |
| `Style` constants `TaggedStyle`, `DoubleQuotedStyle`, `SingleQuotedStyle`, `LiteralStyle`, `FoldedStyle`, `FlowStyle` | The contract declares `type Style uint32` but no values; these match the bit order used by gopkg.in/yaml.v3. |
| `Kind.String`, `Node.IsZero`, `Node.ShortTag`, `Node.LongTag`, `Node.SetString` | Small conveniences with the same names and semantics as yaml.v3. |

## Behavioural choices

### Booleans are YAML 1.2, not YAML 1.1

Only `true`/`false` (and the `True`/`TRUE`/`False`/`FALSE` spellings) resolve to
`!!bool`. `yes`, `no`, `on`, `off`, `y` and `n` are ordinary strings, as the
YAML 1.2 core schema requires. This is the single most common source of
surprise when moving from a YAML 1.1 parser, and it is deliberate: the contract
specifies the YAML 1.2 core schema. Sexagesimal integers (`12:30`) and
underscore-separated numbers (`1_000`) are 1.1 features and are likewise
strings. Integers are decimal, `0x` hex and `0o` octal only — a leading zero
(`017`) is decimal, not octal.

### Alias-expansion budget

`Decode` counts the nodes it visits and fails with an error wrapping
`ErrAliasBomb` past `1 << 21` nodes. The budget is a package constant rather
than an exported knob, so that no caller can accidentally disable the guard;
legitimate documents cannot exceed it, because without alias expansion the
visited-node count is bounded by the size of the input. The same counter
terminates recursive anchors.

### `!!binary` is decoded

`!!binary` scalars are base64-decoded when stored into `[]byte`, `string` or
`any`, matching PyYAML and gopkg.in/yaml.v3. The `yaml/yaml-test-suite` case
`565N` expects the *undecoded* base64 text in its JSON, so that one case is a
known, documented parity gap rather than a bug — it is the only case in the
suite this port does not match.

### Emitter output is not byte-identical to yaml.v3

The emitter aims for round-trip stability (`Unmarshal` -> `Marshal` ->
`Unmarshal` yields an identical value, and `Marshal` is idempotent), not for
byte-for-byte agreement with another implementation. Concretely:

* the default indent is 4 spaces, as in yaml.v3, and `Encoder.SetIndent` changes it;
* strings whose plain form would read back as null/bool/int/float are double
  quoted, other strings needing quotes are single quoted;
* multi-line strings use a literal block scalar when that is exact, and a
  double-quoted scalar otherwise;
* long lines are not wrapped. Folding a plain scalar across lines is legal but
  changes nothing semantically while making round-trip diffs noisier, so it is
  not done.

### Comments

`HeadComment`, `LineComment` and `FootComment` are populated on a best-effort
basis: a comment block before a node becomes its head comment (a block before
the first node of a document attaches to the `DocumentNode`), a comment trailing
a value on its own line becomes that value's line comment, and comments left
over when a block collection ends become the collection's foot comment. This
matches yaml.v3 closely but not exactly for deeply nested edge cases.
