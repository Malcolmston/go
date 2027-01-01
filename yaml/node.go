package yaml

// Kind identifies what a Node represents. Kinds are distinct bits so that they
// can be tested with a mask, mirroring the layout used by gopkg.in/yaml.v3.
type Kind uint32

const (
	// DocumentNode is a single document in a stream. It has exactly one child,
	// the document's root node.
	DocumentNode Kind = 1 << iota
	// SequenceNode is a YAML sequence; Content holds its items in order.
	SequenceNode
	// MappingNode is a YAML mapping; Content holds alternating keys and values.
	MappingNode
	// ScalarNode is a YAML scalar; Value holds its (unquoted, unfolded) text.
	ScalarNode
	// AliasNode is an alias (*name); Alias points at the anchored node.
	AliasNode
)

// String returns the kind's name, such as "mapping" or "scalar".
func (k Kind) String() string {
	switch k {
	case DocumentNode:
		return "document"
	case SequenceNode:
		return "sequence"
	case MappingNode:
		return "mapping"
	case ScalarNode:
		return "scalar"
	case AliasNode:
		return "alias"
	}
	return "unknown"
}

// Style is a bit set recording how a node was written in the source, and how it
// should be written back out by the emitter. The zero Style means "let the
// emitter choose".
type Style uint32

const (
	// TaggedStyle forces the node's tag to be emitted even when the core schema
	// would resolve the value to that tag anyway.
	TaggedStyle Style = 1 << iota
	// DoubleQuotedStyle emits a scalar inside double quotes, with escapes.
	DoubleQuotedStyle
	// SingleQuotedStyle emits a scalar inside single quotes.
	SingleQuotedStyle
	// LiteralStyle emits a scalar as a literal block scalar ("|").
	LiteralStyle
	// FoldedStyle emits a scalar as a folded block scalar (">").
	FoldedStyle
	// FlowStyle emits a collection in flow form ("[a, b]" or "{a: b}").
	FlowStyle
)

// Standard tags of the YAML 1.2 core schema, in the short "!!name" form used by
// Node.Tag.
const (
	// NullTag is the tag of the null value.
	NullTag = "!!null"
	// BoolTag is the tag of true and false.
	BoolTag = "!!bool"
	// IntTag is the tag of integers.
	IntTag = "!!int"
	// FloatTag is the tag of floating-point numbers.
	FloatTag = "!!float"
	// StringTag is the tag of strings.
	StringTag = "!!str"
	// SequenceTag is the tag of sequences.
	SequenceTag = "!!seq"
	// MappingTag is the tag of mappings.
	MappingTag = "!!map"
	// BinaryTag is the tag of base64-encoded binary data.
	BinaryTag = "!!binary"
	// TimestampTag is the tag of timestamps.
	TimestampTag = "!!timestamp"
	// MergeTag is the tag of the merge key ("<<").
	MergeTag = "!!merge"
)

// Node is a single node of a YAML document tree. It preserves everything that
// is needed to write a document back out unchanged in spirit: the node's kind,
// its resolved or explicit tag, its scalar text, its anchor, its presentation
// style, its source position, and the comments attached to it.
//
// Unmarshal into a *Node (or a struct field of type Node) to obtain the tree
// instead of Go values; Node.Decode then converts a subtree into a Go value on
// demand, and Node.Encode builds a subtree from one.
type Node struct {
	// Kind is what this node is: document, sequence, mapping, scalar or alias.
	Kind Kind

	// Tag is the node's tag, either explicit in the source or resolved by the
	// core schema, in short form (for example "!!str" or "!custom").
	Tag string

	// Value is the scalar's text with quoting removed, escapes decoded and
	// block-scalar folding applied. It is empty for collections.
	Value string

	// Anchor is the anchor name attached to this node ("&name"), without the
	// leading ampersand.
	Anchor string

	// Alias points at the anchored node this alias refers to. It is non-nil
	// only when Kind is AliasNode.
	Alias *Node

	// Content holds a document's single child, a sequence's items, or a
	// mapping's alternating keys and values.
	Content []*Node

	// Style records how the node was written, and how it should be emitted.
	Style Style

	// Line is the 1-based line the node starts on.
	Line int
	// Column is the 1-based column the node starts at.
	Column int

	// HeadComment holds the comment block that precedes the node.
	HeadComment string
	// LineComment holds the comment that trails the node on its own line.
	LineComment string
	// FootComment holds the comment block that follows the node.
	FootComment string
}

// IsZero reports whether the node holds no information at all, which is how an
// omitted document or an absent value is represented.
func (n *Node) IsZero() bool {
	return n.Kind == 0 && n.Tag == "" && n.Value == "" && n.Anchor == "" &&
		n.Alias == nil && n.Content == nil && n.Style == 0 &&
		n.Line == 0 && n.Column == 0 &&
		n.HeadComment == "" && n.LineComment == "" && n.FootComment == ""
}

// ShortTag returns the node's tag in short form, resolving it from the value
// through the YAML 1.2 core schema when the source carried no explicit tag.
func (n *Node) ShortTag() string {
	if n.Tag != "" {
		return shortTag(n.Tag)
	}
	switch n.Kind {
	case DocumentNode:
		return ""
	case SequenceNode:
		return SequenceTag
	case MappingNode:
		return MappingTag
	case ScalarNode:
		tag, _ := resolveScalar(n.Value, n.Style)
		return tag
	case AliasNode:
		if n.Alias != nil {
			return n.Alias.ShortTag()
		}
	}
	return ""
}

// LongTag returns the node's tag in the fully expanded form, so "!!str" becomes
// "tag:yaml.org,2002:str". Non-specific and local tags are returned unchanged.
func (n *Node) LongTag() string { return longTag(n.ShortTag()) }

// SetString configures the node as a plain (or, when necessary, literal) string
// scalar holding s.
func (n *Node) SetString(s string) {
	n.Kind = ScalarNode
	n.Tag = StringTag
	n.Value = s
	if containsNewline(s) {
		n.Style = LiteralStyle
	} else {
		n.Style = 0
	}
}

func containsNewline(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] == '\n' {
			return true
		}
	}
	return false
}

// resolvedNode follows an alias chain to the node that actually carries data.
func (n *Node) resolved() *Node {
	seen := 0
	for n != nil && n.Kind == AliasNode {
		if n.Alias == nil {
			return n
		}
		n = n.Alias
		seen++
		if seen > 1000 {
			return n
		}
	}
	return n
}
