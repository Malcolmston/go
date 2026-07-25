package yaml

import (
	"bytes"
	"fmt"
	"strings"
	"unicode/utf8"
)

// defaultIndent is the number of spaces one nesting level adds, matching the
// default used by gopkg.in/yaml.v3.
const defaultIndent = 4

// emitter serializes a node tree back to YAML text.
type emitter struct {
	buf    bytes.Buffer
	indent int
	docs   int
}

func newEmitter() *emitter { return &emitter{indent: defaultIndent} }

func (e *emitter) writeIndent(n int) {
	for i := 0; i < n; i++ {
		e.buf.WriteByte(' ')
	}
}

// writeComment writes a (possibly multi-line) comment block at an indentation.
func (e *emitter) writeComment(text string, indent int) {
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimRight(line, " \t")
		if line == "" {
			e.buf.WriteByte('\n')
			continue
		}
		e.writeIndent(indent)
		if !strings.HasPrefix(line, "#") {
			e.buf.WriteString("# ")
		}
		e.buf.WriteString(line)
		e.buf.WriteByte('\n')
	}
}

// emitDocument writes one document, preceded by "---" when it is not the first.
func (e *emitter) emitDocument(n *Node) error {
	root := n
	var doc *Node
	if n.Kind == DocumentNode {
		doc = n
		if len(n.Content) == 0 {
			root = &Node{Kind: ScalarNode, Tag: NullTag, Value: "null"}
		} else {
			root = n.Content[0]
		}
	}
	if e.docs > 0 {
		e.buf.WriteString("---\n")
	}
	e.docs++
	if doc != nil && doc.HeadComment != "" {
		e.writeComment(doc.HeadComment, 0)
	}
	if root == nil {
		root = &Node{Kind: ScalarNode, Tag: NullTag, Value: "null"}
	}
	if root.HeadComment != "" {
		e.writeComment(root.HeadComment, 0)
	}
	switch {
	case root.Kind == MappingNode && len(root.Content) > 0 && root.Style&FlowStyle == 0:
		if p := e.props(root); p != "" {
			e.buf.WriteString(p)
			e.buf.WriteString("\n")
		}
		if err := e.emitMapping(root, 0, false); err != nil {
			return err
		}
	case root.Kind == SequenceNode && len(root.Content) > 0 && root.Style&FlowStyle == 0:
		if p := e.props(root); p != "" {
			e.buf.WriteString(p)
			e.buf.WriteString("\n")
		}
		if err := e.emitSequence(root, 0, false); err != nil {
			return err
		}
	default:
		// Scalars, aliases, flow collections and empty collections all fit on
		// a single line at column zero.
		s, block, err := e.inlineValue(root, 0)
		if err != nil {
			return err
		}
		if block {
			e.buf.WriteString(s)
		} else {
			e.buf.WriteString(strings.TrimPrefix(s, " "))
			e.buf.WriteByte('\n')
		}
	}
	if root.FootComment != "" {
		e.writeComment(root.FootComment, 0)
	}
	if doc != nil && doc.FootComment != "" {
		e.writeComment(doc.FootComment, 0)
	}
	return nil
}

// props renders the anchor and tag prefix of a node, if any.
func (e *emitter) props(n *Node) string {
	var parts []string
	if n.Anchor != "" {
		parts = append(parts, "&"+n.Anchor)
	}
	if tag := e.emitTag(n); tag != "" {
		parts = append(parts, tag)
	}
	return strings.Join(parts, " ")
}

// emitTag decides whether a node's tag has to be written out.
func (e *emitter) emitTag(n *Node) string {
	tag := n.Tag
	if tag == "" || tag == "!" {
		return ""
	}
	switch n.Kind {
	case SequenceNode:
		if tag == SequenceTag {
			return ""
		}
	case MappingNode:
		if tag == MappingTag {
			return ""
		}
	case ScalarNode:
		switch tag {
		case StringTag, TimestampTag:
			return ""
		case NullTag, BoolTag, IntTag, FloatTag:
			if rt, _ := resolvePlain(n.Value); rt == tag && n.Style&TaggedStyle == 0 {
				return ""
			}
			if n.Style&TaggedStyle == 0 {
				return ""
			}
		}
	case AliasNode:
		return ""
	}
	return tag
}

func (e *emitter) emitMapping(n *Node, indent int, compact bool) error {
	if len(n.Content)%2 != 0 {
		return fmt.Errorf("%w: mapping node has an odd number of children", ErrUnsupportedType)
	}
	for i := 0; i+1 < len(n.Content); i += 2 {
		k, v := n.Content[i], n.Content[i+1]
		first := i == 0
		if k.HeadComment != "" && !(first && compact) {
			e.writeComment(k.HeadComment, indent)
		}
		if !(first && compact) {
			e.writeIndent(indent)
		}
		if e.isComplexKey(k) {
			e.buf.WriteString("? ")
			s, _, err := e.inlineValue(k, indent)
			if err != nil {
				return err
			}
			e.buf.WriteString(strings.TrimPrefix(s, " "))
			e.buf.WriteByte('\n')
			e.writeIndent(indent)
			e.buf.WriteString(":")
		} else {
			s, _, err := e.inlineValue(k, indent)
			if err != nil {
				return err
			}
			e.buf.WriteString(strings.TrimPrefix(s, " "))
			e.buf.WriteString(":")
		}
		if k.LineComment != "" {
			// A comment on the key line has to come after the value, so it is
			// only emitted when the value moves to its own line.
			if isBlockCollection(v) {
				e.buf.WriteString(" ")
				e.buf.WriteString(k.LineComment)
			}
		}
		if err := e.writeValue(v, indent, false); err != nil {
			return err
		}
		if k.FootComment != "" {
			e.writeComment(k.FootComment, indent)
		}
	}
	if n.FootComment != "" {
		e.writeComment(n.FootComment, indent)
	}
	return nil
}

func (e *emitter) emitSequence(n *Node, indent int, compact bool) error {
	for i, item := range n.Content {
		first := i == 0
		if item.HeadComment != "" && !(first && compact) {
			e.writeComment(item.HeadComment, indent)
		}
		if !(first && compact) {
			e.writeIndent(indent)
		}
		e.buf.WriteString("-")
		if err := e.writeValue(item, indent, true); err != nil {
			return err
		}
	}
	if n.FootComment != "" {
		e.writeComment(n.FootComment, indent)
	}
	return nil
}

// isBlockCollection reports whether a node will be written as an indented block.
func isBlockCollection(n *Node) bool {
	return n != nil && (n.Kind == MappingNode || n.Kind == SequenceNode) &&
		len(n.Content) > 0 && n.Style&FlowStyle == 0
}

// isComplexKey reports whether a key needs the explicit "? " form.
func (e *emitter) isComplexKey(n *Node) bool {
	if n.Kind == MappingNode || n.Kind == SequenceNode {
		return len(n.Content) > 0
	}
	if n.Kind == ScalarNode && strings.Contains(n.Value, "\n") {
		return true
	}
	return false
}

// writeValue writes the value part of a mapping entry or sequence item. The
// caller has already written the ":" or "-" indicator.
func (e *emitter) writeValue(v *Node, indent int, seqItem bool) error {
	child := indent + e.indent
	if isBlockCollection(v) {
		if p := e.props(v); p != "" {
			e.buf.WriteString(" ")
			e.buf.WriteString(p)
		}
		if seqItem {
			pad := e.indent - 1
			if pad < 1 {
				pad = 1
			}
			if p := e.props(v); p != "" {
				e.buf.WriteByte('\n')
				e.writeIndent(child)
			} else {
				e.writeIndent(pad)
			}
			if v.Kind == MappingNode {
				return e.emitMapping(v, child, true)
			}
			return e.emitSequence(v, child, true)
		}
		e.buf.WriteByte('\n')
		if v.Kind == MappingNode {
			return e.emitMapping(v, child, false)
		}
		return e.emitSequence(v, child, false)
	}
	s, block, err := e.inlineValue(v, indent)
	if err != nil {
		return err
	}
	if block {
		e.buf.WriteString(s)
		return nil
	}
	e.buf.WriteString(s)
	if v.LineComment != "" {
		e.buf.WriteString(" ")
		e.buf.WriteString(v.LineComment)
	}
	e.buf.WriteByte('\n')
	return nil
}

// inlineValue renders a node that fits after an indicator on the current line.
// The returned string starts with a space unless block is true, in which case
// the string is a complete block scalar including its trailing newline.
func (e *emitter) inlineValue(n *Node, indent int) (string, bool, error) {
	if n == nil {
		return " null", false, nil
	}
	props := e.props(n)
	switch n.Kind {
	case AliasNode:
		return " *" + n.Value, false, nil
	case ScalarNode:
		if txt, ok := e.blockScalar(n, indent, props); ok {
			return txt, true, nil
		}
		s := formatScalar(n)
		if props != "" {
			return " " + props + " " + s, false, nil
		}
		return " " + s, false, nil
	case SequenceNode, MappingNode:
		s, err := e.flow(n, 0)
		if err != nil {
			return "", false, err
		}
		if props != "" {
			return " " + props + " " + s, false, nil
		}
		return " " + s, false, nil
	case DocumentNode:
		if len(n.Content) > 0 {
			return e.inlineValue(n.Content[0], indent)
		}
		return " null", false, nil
	}
	return " null", false, nil
}

// blockScalar renders a multi-line string as a literal block scalar when that
// is safe, returning false when the value must be quoted instead.
func (e *emitter) blockScalar(n *Node, indent int, props string) (string, bool) {
	v := n.Value
	if !strings.Contains(v, "\n") {
		return "", false
	}
	if n.Tag != "" && n.Tag != StringTag {
		return "", false
	}
	if n.Style&(SingleQuotedStyle|DoubleQuotedStyle) != 0 {
		return "", false
	}
	if !literalSafe(v) {
		return "", false
	}
	body := v
	header := "|"
	switch {
	case !strings.HasSuffix(body, "\n"):
		header = "|-"
	case strings.HasSuffix(body, "\n\n"):
		header = "|+"
	}
	body = strings.TrimRight(body, "\n")
	child := indent + e.indent
	var b strings.Builder
	b.WriteString(" ")
	if props != "" {
		b.WriteString(props)
		b.WriteString(" ")
	}
	b.WriteString(header)
	if n.LineComment != "" {
		b.WriteString(" ")
		b.WriteString(n.LineComment)
	}
	b.WriteString("\n")
	for _, line := range strings.Split(body, "\n") {
		if line == "" {
			b.WriteString("\n")
			continue
		}
		b.WriteString(strings.Repeat(" ", child))
		b.WriteString(line)
		b.WriteString("\n")
	}
	if header == "|+" {
		// Keep the extra trailing blank lines beyond the first.
		extra := len(v) - len(strings.TrimRight(v, "\n"))
		for i := 1; i < extra; i++ {
			b.WriteString("\n")
		}
	}
	return b.String(), true
}

// literalSafe reports whether a value can be written as a literal block scalar
// without changing its meaning.
func literalSafe(v string) bool {
	if v == "" || strings.HasPrefix(v, " ") || strings.HasPrefix(v, "\t") {
		return false
	}
	for _, line := range strings.Split(v, "\n") {
		if line != strings.TrimRight(line, " \t") {
			return false
		}
	}
	for _, r := range v {
		if r == '\n' {
			continue
		}
		if r < 0x20 || r == 0x7f || r == '\r' {
			return false
		}
	}
	return true
}

// formatScalar renders a scalar on one line, quoting it whenever a plain scalar
// would be ambiguous or illegal.
func formatScalar(n *Node) string {
	v := n.Value
	switch {
	case n.Style&DoubleQuotedStyle != 0:
		return quoteDouble(v)
	case n.Style&SingleQuotedStyle != 0 && singleQuotable(v):
		return quoteSingle(v)
	}
	if n.Tag == NullTag && v == "" {
		return "null"
	}
	// A scalar that is known to be a string but whose plain form would be read
	// back as null, a bool or a number has to be quoted.
	ambiguous := n.Tag == StringTag && plainResolvesElsewhere(v)
	if plainSafe(v) && !ambiguous {
		return v
	}
	if ambiguous {
		return quoteDouble(v)
	}
	if singleQuotable(v) {
		return quoteSingle(v)
	}
	return quoteDouble(v)
}

// plainResolvesElsewhere reports whether the plain form of a string would be
// read back as something other than a string.
func plainResolvesElsewhere(v string) bool {
	tag, _ := resolvePlain(v)
	return tag != StringTag
}

// plainSafe reports whether a value can be written without quotes.
func plainSafe(v string) bool {
	if v == "" {
		return false
	}
	if v != strings.TrimSpace(v) {
		return false
	}
	if strings.ContainsAny(v, "\n\r\t") {
		return false
	}
	for _, r := range v {
		if r < 0x20 || r == 0x7f {
			return false
		}
		if r == utf8.RuneError {
			return false
		}
	}
	switch v[0] {
	case '-', '?', ':', ',', '[', ']', '{', '}', '#', '&', '*', '!', '|', '>', '\'', '"', '%', '@', '`':
		// A leading indicator is only safe for "-", "?" and ":" when not
		// followed by a space, and never for the rest.
		switch v[0] {
		case '-', '?', ':':
			if len(v) > 1 && v[1] != ' ' {
				break
			}
			return false
		default:
			return false
		}
	}
	if strings.Contains(v, ": ") || strings.HasSuffix(v, ":") {
		return false
	}
	if strings.Contains(v, " #") {
		return false
	}
	if v == "<<" {
		return false
	}
	return true
}

// singleQuotable reports whether single quotes are enough for a value.
func singleQuotable(v string) bool {
	if strings.ContainsAny(v, "\n\r") {
		return false
	}
	for _, r := range v {
		if r < 0x20 || r == 0x7f {
			return false
		}
	}
	return !strings.HasPrefix(v, " ") && !strings.HasSuffix(v, " ")
}

func quoteSingle(v string) string {
	return "'" + strings.ReplaceAll(v, "'", "''") + "'"
}

func quoteDouble(v string) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, r := range v {
		switch r {
		case '"':
			b.WriteString(`\"`)
		case '\\':
			b.WriteString(`\\`)
		case '\n':
			b.WriteString(`\n`)
		case '\t':
			b.WriteString(`\t`)
		case '\r':
			b.WriteString(`\r`)
		case 0:
			b.WriteString(`\0`)
		case 0x07:
			b.WriteString(`\a`)
		case 0x08:
			b.WriteString(`\b`)
		case 0x0b:
			b.WriteString(`\v`)
		case 0x0c:
			b.WriteString(`\f`)
		case 0x1b:
			b.WriteString(`\e`)
		default:
			if r < 0x20 || r == 0x7f {
				fmt.Fprintf(&b, `\x%02x`, r)
			} else {
				b.WriteRune(r)
			}
		}
	}
	b.WriteByte('"')
	return b.String()
}

// flow renders a collection in flow style, recursively.
func (e *emitter) flow(n *Node, depth int) (string, error) {
	if depth > maxFlowDepth {
		return "", fmt.Errorf("%w: flow collection nested too deeply", ErrUnsupportedType)
	}
	switch n.Kind {
	case AliasNode:
		return "*" + n.Value, nil
	case ScalarNode:
		s := formatScalar(n)
		if p := e.props(n); p != "" {
			return p + " " + s, nil
		}
		return s, nil
	case SequenceNode:
		parts := make([]string, 0, len(n.Content))
		for _, c := range n.Content {
			s, err := e.flow(c, depth+1)
			if err != nil {
				return "", err
			}
			parts = append(parts, s)
		}
		out := "[" + strings.Join(parts, ", ") + "]"
		if p := e.props(n); p != "" {
			out = p + " " + out
		}
		return out, nil
	case MappingNode:
		parts := make([]string, 0, len(n.Content)/2)
		for i := 0; i+1 < len(n.Content); i += 2 {
			k, err := e.flow(n.Content[i], depth+1)
			if err != nil {
				return "", err
			}
			v, err := e.flow(n.Content[i+1], depth+1)
			if err != nil {
				return "", err
			}
			parts = append(parts, k+": "+v)
		}
		out := "{" + strings.Join(parts, ", ") + "}"
		if p := e.props(n); p != "" {
			out = p + " " + out
		}
		return out, nil
	case DocumentNode:
		if len(n.Content) > 0 {
			return e.flow(n.Content[0], depth)
		}
	}
	return "null", nil
}
