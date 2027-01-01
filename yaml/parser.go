package yaml

import (
	"fmt"
	"strings"
)

// maxFlowDepth bounds nesting of flow collections so that pathological input
// cannot exhaust the goroutine stack.
const maxFlowDepth = 1000

// parser turns YAML source text into a tree of Nodes. It is a hand-written
// recursive-descent parser that works directly on the byte slice, tracking the
// current line and column so that every node and every error can report a
// position.
type parser struct {
	in        []byte
	pos       int
	line      int // 1-based
	lineStart int // index of the first byte of the current line

	anchors     map[string]*Node
	tagHandles  map[string]string
	pendingHead []string

	// flowIndent is the block indentation that content inside the innermost
	// flow collection must exceed.
	flowIndent int
	// noBlockLine is a line number on which a block collection may not start,
	// used for "key: - a" and for the "---" line.
	noBlockLine int
	// deferred holds an error found while skipping whitespace, reported once
	// the surrounding construct has been parsed.
	deferred error
	// yamlDirective records that a %YAML directive was already seen.
	yamlDirective bool
	// tabSepLine is the line on which a tab was used as separation after a
	// block indicator; a block collection may not start there.
	tabSepLine int
}

// requiredIndentIsSpaces reports whether the first n columns of the current
// line are spaces, which is what YAML requires of real indentation.
func (p *parser) requiredIndentIsSpaces(n int) bool {
	for i := 0; i < n; i++ {
		if p.lineStart+i >= len(p.in) || p.in[p.lineStart+i] != ' ' {
			return false
		}
	}
	return true
}

// commentStartsHere reports whether a '#' at the current position legally opens
// a comment, which requires it to be at the start of a line or preceded by
// whitespace.
func (p *parser) commentStartsHere() bool {
	return p.col() == 0 || isSpace(p.in[p.pos-1])
}

// checkSeparation rejects a tab used to separate a block indicator such as "-"
// or ":" from the node that follows it.
func (p *parser) checkSeparation() error {
	tab := false
	i := p.pos
	for ; i < len(p.in); i++ {
		if p.in[i] == ' ' {
			continue
		}
		if p.in[i] == '\t' {
			tab = true
			continue
		}
		break
	}
	if !tab {
		return nil
	}
	p.tabSepLine = p.line
	if i >= len(p.in) {
		return nil
	}
	switch p.in[i] {
	case '-', '?', ':':
		next := byte('\n')
		if i+1 < len(p.in) {
			next = p.in[i+1]
		}
		if isBlankOrEOL(next) {
			return p.errorf("found a tab character where a space is expected")
		}
	}
	return nil
}

// newParser normalizes line endings and strips a leading byte-order mark.
func newParser(in []byte) *parser {
	if len(in) >= 3 && in[0] == 0xEF && in[1] == 0xBB && in[2] == 0xBF {
		in = in[3:]
	}
	if strings.ContainsRune(string(in), '\r') {
		s := strings.ReplaceAll(string(in), "\r\n", "\n")
		s = strings.ReplaceAll(s, "\r", "\n")
		in = []byte(s)
	}
	return &parser{
		in:         in,
		line:       1,
		anchors:    map[string]*Node{},
		tagHandles: map[string]string{"!!": yamlTagPrefix, "!": "!"},
	}
}

// --- low level character access -------------------------------------------

func (p *parser) eof() bool { return p.pos >= len(p.in) }

func (p *parser) peek() byte {
	if p.pos < len(p.in) {
		return p.in[p.pos]
	}
	return 0
}

func (p *parser) peekAt(i int) byte {
	if p.pos+i < len(p.in) {
		return p.in[p.pos+i]
	}
	return 0
}

func (p *parser) advance() {
	if p.pos < len(p.in) {
		if p.in[p.pos] == '\n' {
			p.line++
			p.lineStart = p.pos + 1
		}
		p.pos++
	}
}

// col returns the 0-based column of the current position.
func (p *parser) col() int { return p.pos - p.lineStart }

func (p *parser) errorf(format string, args ...any) error {
	return syntaxErrorf(p.line, p.col()+1, format, args...)
}

func isSpace(c byte) bool { return c == ' ' || c == '\t' }

func isBlankOrEOL(c byte) bool { return c == ' ' || c == '\t' || c == '\n' || c == 0 }

func isFlowIndicator(c byte) bool {
	return c == ',' || c == '[' || c == ']' || c == '{' || c == '}'
}

// skipSpaceOnly consumes spaces and tabs on the current line.
func (p *parser) skipSpaceOnly() {
	for !p.eof() && isSpace(p.peek()) {
		p.advance()
	}
}

// restOfLine returns the text from the current position to the end of the line
// without consuming anything.
func (p *parser) restOfLine() string {
	end := p.pos
	for end < len(p.in) && p.in[end] != '\n' {
		end++
	}
	return string(p.in[p.pos:end])
}

// consumeLine advances past the end of the current line, including the newline.
func (p *parser) consumeLine() {
	for !p.eof() && p.peek() != '\n' {
		p.advance()
	}
	if !p.eof() {
		p.advance()
	}
}

// readComment consumes a comment starting at '#' and returns its text,
// including the leading '#'. The terminating newline is left in place.
func (p *parser) readComment() string {
	start := p.pos
	for !p.eof() && p.peek() != '\n' {
		p.advance()
	}
	return strings.TrimRight(string(p.in[start:p.pos]), " \t")
}

// skipToContent advances to the next piece of content, crossing blank lines and
// whole-line comments and collecting those comments as a pending head comment.
func (p *parser) skipToContent() {
	for !p.eof() {
		switch c := p.peek(); {
		case isSpace(c):
			p.advance()
		case c == '\n':
			p.advance()
		case c == '#':
			if !p.commentStartsHere() && p.deferred == nil {
				p.deferred = p.errorf("comment must be separated from other tokens by whitespace")
			}
			p.pendingHead = append(p.pendingHead, p.readComment())
		default:
			return
		}
	}
}

// takeHead returns and clears the pending head comment block.
func (p *parser) takeHead() string {
	if len(p.pendingHead) == 0 {
		return ""
	}
	s := strings.Join(p.pendingHead, "\n")
	p.pendingHead = nil
	return s
}

// captureLineComment attaches a trailing comment on the current line to n.
func (p *parser) captureLineComment(n *Node) {
	p.skipSpaceOnly()
	if p.peek() == '#' {
		if !p.commentStartsHere() && p.deferred == nil {
			p.deferred = p.errorf("comment must be separated from other tokens by whitespace")
		}
		c := p.readComment()
		if n != nil {
			n.LineComment = c
		}
	}
}

// atDocMarker reports whether the position is at the start of a line holding a
// "---" or "..." document marker.
func (p *parser) atDocMarker() bool {
	if p.col() != 0 || p.pos+3 > len(p.in) {
		return false
	}
	s := p.in[p.pos : p.pos+3]
	if string(s) != "---" && string(s) != "..." {
		return false
	}
	return isBlankOrEOL(p.peekAt(3))
}

// indentHasTab reports whether the indentation of the current line uses a tab,
// which YAML forbids.
func (p *parser) indentHasTab() bool {
	for i := p.lineStart; i < p.pos && i < len(p.in); i++ {
		switch p.in[i] {
		case '\t':
			return true
		case ' ':
		default:
			return false
		}
	}
	return false
}

// atBlockEntry reports whether the position is at a "-" block sequence entry.
func (p *parser) atBlockEntry() bool {
	return p.peek() == '-' && isBlankOrEOL(p.peekAt(1))
}

// contentOK reports whether the content at the current position belongs to a
// node whose parent requires indentation greater than minIndent. A block
// sequence is allowed to sit at the same indentation as its parent mapping key,
// which seqSameIndent enables.
func (p *parser) contentOK(minIndent int, seqSameIndent bool) bool {
	if p.eof() || p.atDocMarker() {
		return false
	}
	c := p.col()
	if c > minIndent {
		return true
	}
	return seqSameIndent && c == minIndent && p.atBlockEntry()
}

// --- documents -------------------------------------------------------------

// parse reads the whole stream and returns one node per document.
func (p *parser) parse() ([]*Node, error) {
	var docs []*Node
	for {
		p.skipToContent()
		if p.eof() {
			break
		}
		if p.atDocMarker() && p.in[p.pos] == '.' {
			// A document end marker with no document in front of it.
			p.advance()
			p.advance()
			p.advance()
			p.skipSpaceOnly()
			if !p.eof() && p.peek() != '\n' && p.peek() != '#' {
				return nil, p.errorf("unexpected content after document end marker")
			}
			p.consumeLine()
			continue
		}
		doc, err := p.parseDocument()
		if err != nil {
			return nil, err
		}
		if doc != nil {
			docs = append(docs, doc)
		}
	}
	return docs, nil
}

// parseDocument parses directives, an optional "---", the root node and an
// optional "..." terminator.
func (p *parser) parseDocument() (*Node, error) {
	doc := &Node{Kind: DocumentNode, Line: p.line, Column: p.col() + 1}
	directives := false
	for !p.eof() && p.col() == 0 && p.peek() == '%' {
		if err := p.parseDirective(); err != nil {
			return nil, err
		}
		directives = true
		p.skipToContent()
	}
	explicit := false
	if !p.eof() && p.col() == 0 && p.pos+3 <= len(p.in) && string(p.in[p.pos:p.pos+3]) == "---" && isBlankOrEOL(p.peekAt(3)) {
		explicit = true
		p.advance()
		p.advance()
		p.advance()
	} else if directives {
		return nil, p.errorf("expected '---' after directives")
	}
	doc.HeadComment = p.takeHead()

	// An explicit "---" may be followed directly by "..." or by another "---".
	p.skipSpaceOnly()
	if p.peek() == '#' {
		doc.LineComment = p.readComment()
	}

	var root *Node
	var err error
	if explicit {
		savedNoBlock := p.noBlockLine
		p.noBlockLine = p.line
		p.skipToContent()
		if p.eof() || p.atDocMarker() {
			root = p.nullNode()
		} else {
			root, err = p.parseBlockNode(-1, false)
		}
		p.noBlockLine = savedNoBlock
	} else {
		root, err = p.parseBlockNode(-1, false)
	}
	if err != nil {
		return nil, err
	}
	doc.Content = []*Node{root}

	p.skipToContent()
	if !p.eof() && !p.atDocMarker() {
		return nil, p.errorf("unexpected content after document root")
	}
	if !p.eof() && p.in[p.pos] == '.' {
		p.advance()
		p.advance()
		p.advance()
		p.skipSpaceOnly()
		if !p.eof() && p.peek() != '\n' && p.peek() != '#' {
			return nil, p.errorf("unexpected content after document end marker")
		}
		p.consumeLine()
	}
	doc.FootComment = p.takeHead()
	if p.deferred != nil {
		return nil, p.deferred
	}
	p.anchors = map[string]*Node{}
	p.tagHandles = map[string]string{"!!": yamlTagPrefix, "!": "!"}
	p.yamlDirective = false
	return doc, nil
}

// validVersion reports whether s is a "major.minor" YAML version number.
func validVersion(s string) bool {
	major, minor, ok := strings.Cut(s, ".")
	if !ok || major == "" || minor == "" {
		return false
	}
	for _, part := range []string{major, minor} {
		for i := 0; i < len(part); i++ {
			if part[i] < '0' || part[i] > '9' {
				return false
			}
		}
	}
	return true
}

// parseDirective consumes a %YAML or %TAG directive line.
func (p *parser) parseDirective() error {
	line := p.restOfLine()
	if i := strings.Index(line, " #"); i >= 0 {
		line = line[:i]
	} else if i := strings.Index(line, "\t#"); i >= 0 {
		line = line[:i]
	}
	fields := strings.Fields(line)
	switch {
	case len(fields) == 0:
	case fields[0] == "%TAG":
		if len(fields) >= 3 {
			p.tagHandles[fields[1]] = fields[2]
		}
	case fields[0] == "%YAML":
		if p.yamlDirective {
			return p.errorf("duplicate %%YAML directive")
		}
		p.yamlDirective = true
		if len(fields) != 2 || !validVersion(fields[1]) {
			return p.errorf("malformed %%YAML directive")
		}
		if !strings.HasPrefix(fields[1], "1.") {
			return p.errorf("unsupported YAML version %q", fields[1])
		}
	default:
		// Unknown directives are reserved for future use and must be ignored.
	}
	p.consumeLine()
	return nil
}

// --- nodes -----------------------------------------------------------------

func (p *parser) nullNode() *Node {
	return &Node{Kind: ScalarNode, Tag: NullTag, Line: p.line, Column: p.col() + 1}
}

// parseProperties reads an anchor and/or tag prefix, in either order.
func (p *parser) parseProperties() (anchor, tag string, err error) {
	for i := 0; i < 2; i++ {
		switch p.peek() {
		case '&':
			if anchor != "" {
				return "", "", p.errorf("repeated anchor")
			}
			p.advance()
			start := p.pos
			for !p.eof() && !isBlankOrEOL(p.peek()) && !isFlowIndicator(p.peek()) {
				p.advance()
			}
			if p.pos == start {
				return "", "", p.errorf("anchor name is empty")
			}
			anchor = string(p.in[start:p.pos])
		case '!':
			if tag != "" {
				return "", "", p.errorf("repeated tag")
			}
			tag, err = p.parseTag()
			if err != nil {
				return "", "", err
			}
		default:
			return anchor, tag, nil
		}
		// Properties are separated from each other by whitespace.
		if isSpace(p.peek()) {
			p.skipSpaceOnly()
		} else {
			break
		}
	}
	return anchor, tag, nil
}

// parseTag reads a tag property in verbatim, secondary, primary or handle form.
func (p *parser) parseTag() (string, error) {
	start := p.pos
	p.advance() // '!'
	if p.peek() == '<' {
		p.advance()
		s := p.pos
		for !p.eof() && p.peek() != '>' && p.peek() != '\n' {
			p.advance()
		}
		if p.peek() != '>' {
			return "", p.errorf("unterminated verbatim tag")
		}
		v := string(p.in[s:p.pos])
		p.advance()
		if v == "" {
			return "", p.errorf("verbatim tag is empty")
		}
		return shortTag(v), nil
	}
	// handle form: !name, !!name or !handle!name
	for !p.eof() && !isBlankOrEOL(p.peek()) && !isFlowIndicator(p.peek()) {
		p.advance()
	}
	raw := string(p.in[start:p.pos])
	if raw == "!" {
		return "!", nil
	}
	if strings.HasPrefix(raw, "!!") {
		if prefix, ok := p.tagHandles["!!"]; ok && prefix != yamlTagPrefix {
			return shortTag(prefix + raw[2:]), nil
		}
		return "!!" + raw[2:], nil
	}
	if i := strings.Index(raw[1:], "!"); i >= 0 {
		handle := raw[:i+2]
		suffix := raw[i+2:]
		if prefix, ok := p.tagHandles[handle]; ok {
			return shortTag(prefix + suffix), nil
		}
		return "", p.errorf("undefined tag handle %q", handle)
	}
	if prefix, ok := p.tagHandles["!"]; ok && prefix != "!" {
		return shortTag(prefix + raw[1:]), nil
	}
	return raw, nil
}

// applyProps records an anchor and tag on a node and registers the anchor.
func (p *parser) applyProps(n *Node, anchor, tag string) error {
	if anchor == "" && tag == "" {
		return nil
	}
	if n.Kind == AliasNode {
		return p.errorf("an alias node may not carry an anchor or a tag")
	}
	if anchor != "" && n.Anchor != "" {
		return p.errorf("a node may only have one anchor")
	}
	if tag != "" && n.Tag != "" && n.Style&TaggedStyle != 0 {
		return p.errorf("a node may only have one tag")
	}
	if tag != "" {
		n.Tag = tag
		if tag != "!" {
			n.Style |= TaggedStyle
		} else {
			n.Tag = ""
			if n.Kind == ScalarNode {
				n.Tag = StringTag
			}
		}
	}
	if anchor != "" {
		n.Anchor = anchor
		p.anchors[anchor] = n
	}
	return nil
}

// parseBlockNode parses one node in block context. Content must be indented
// more than minIndent to belong to this node; otherwise an empty (null) scalar
// is produced. seqSameIndent permits a block sequence at exactly minIndent,
// which is how "key:\n- a" is written.
func (p *parser) parseBlockNode(minIndent int, seqSameIndent bool) (*Node, error) {
	p.skipToContent()
	if !p.contentOK(minIndent, seqSameIndent) {
		n := p.nullNode()
		n.HeadComment = p.takeHead()
		return n, nil
	}
	tabIndent := p.indentHasTab()
	line, col := p.line, p.col()
	head := p.takeHead()
	anchor, tag, err := p.parseProperties()
	if err != nil {
		return nil, err
	}
	if anchor != "" || tag != "" {
		p.skipSpaceOnly()
		if p.peek() == '#' || p.peek() == '\n' || p.eof() {
			p.skipToContent()
			if !p.contentOK(minIndent, seqSameIndent) {
				n := p.nullNode()
				n.Line, n.Column = line, col+1
				n.HeadComment = head
				if err := p.applyProps(n, anchor, tag); err != nil {
					return nil, err
				}
				if n.Tag == "" {
					n.Tag = NullTag
				}
				return n, nil
			}
			// The properties are on their own line: parse the node they belong
			// to and hang them off the result.
			inner, err := p.parseBlockNode(minIndent, seqSameIndent)
			if err != nil {
				return nil, err
			}
			if inner.HeadComment == "" {
				inner.HeadComment = head
			}
			if err := p.applyProps(inner, anchor, tag); err != nil {
				return nil, err
			}
			return inner, nil
		}
	}
	hasProps := anchor != "" || tag != ""

	finish := func(n *Node) (*Node, error) {
		n.HeadComment = head
		if err := p.applyProps(n, anchor, tag); err != nil {
			return nil, err
		}
		return n, nil
	}

	switch c := p.peek(); {
	case c == '|' || c == '>':
		n, err := p.parseBlockScalar(minIndent)
		if err != nil {
			return nil, err
		}
		n.Line, n.Column = line, col+1
		return finish(n)

	case c == '-' && isBlankOrEOL(p.peekAt(1)):
		if p.line == p.noBlockLine {
			return nil, p.errorf("a block sequence may not start on this line")
		}
		if hasProps {
			return nil, p.errorf("a block sequence may not start on the same line as its properties")
		}
		if p.line == p.tabSepLine {
			return nil, p.errorf("found a tab character where a space is expected")
		}
		if tabIndent {
			return nil, p.errorf("found a tab character where an indentation space is expected")
		}
		n, err := p.parseBlockSequence(col)
		if err != nil {
			return nil, err
		}
		return finish(n)

	case c == '?' && isBlankOrEOL(p.peekAt(1)):
		if p.line == p.noBlockLine {
			return nil, p.errorf("a block mapping may not start on this line")
		}
		if p.line == p.tabSepLine {
			return nil, p.errorf("found a tab character where a space is expected")
		}
		if tabIndent {
			return nil, p.errorf("found a tab character where an indentation space is expected")
		}
		n, err := p.parseBlockMapping(col, nil)
		if err != nil {
			return nil, err
		}
		return finish(n)

	case c == ':' && isBlankOrEOL(p.peekAt(1)):
		if tabIndent {
			return nil, p.errorf("found a tab character where an indentation space is expected")
		}
		n, err := p.parseBlockMapping(col, nil)
		if err != nil {
			return nil, err
		}
		return finish(n)
	}

	candLine := p.line
	cand, jsonLike, sawColon, err := p.parseCandidate(minIndent, false)
	if err != nil {
		return nil, err
	}
	cand.HeadComment = head
	if !sawColon {
		p.skipSpaceOnly()
		if p.peek() == ':' && (jsonLike || isBlankOrEOL(p.peekAt(1))) {
			sawColon = true
		}
	}
	if sawColon {
		if p.line != candLine {
			return nil, p.errorf("implicit mapping keys must be on a single line")
		}
		if p.line == p.noBlockLine {
			return nil, p.errorf("a block mapping may not start on this line")
		}
		if tabIndent {
			return nil, p.errorf("found a tab character where an indentation space is expected")
		}
		if p.line == p.tabSepLine {
			return nil, p.errorf("found a tab character where a space is expected")
		}
		if err := p.applyProps(cand, anchor, tag); err != nil {
			return nil, err
		}
		anchor, tag = "", ""
		m, err := p.parseBlockMapping(col, cand)
		if err != nil {
			return nil, err
		}
		m.HeadComment, cand.HeadComment = cand.HeadComment, ""
		return finish(m)
	}
	if err := p.applyProps(cand, anchor, tag); err != nil {
		return nil, err
	}
	p.captureLineComment(cand)
	return cand, nil
}

// parseCandidate parses a scalar, alias or flow collection: anything that could
// turn out to be either a node in its own right or a mapping key.
func (p *parser) parseCandidate(minIndent int, flow bool) (n *Node, jsonLike, sawColon bool, err error) {
	line, col := p.line, p.col()+1
	switch c := p.peek(); c {
	case '*':
		p.advance()
		start := p.pos
		for !p.eof() && !isBlankOrEOL(p.peek()) && !isFlowIndicator(p.peek()) {
			p.advance()
		}
		name := string(p.in[start:p.pos])
		if name == "" {
			return nil, false, false, p.errorf("alias name is empty")
		}
		target, ok := p.anchors[name]
		if !ok {
			return nil, false, false, fmt.Errorf("yaml: line %d: %w %q", line, ErrUnknownAnchor, name)
		}
		return &Node{Kind: AliasNode, Value: name, Alias: target, Line: line, Column: col}, true, false, nil

	case '\'', '"':
		var v string
		var style Style
		if c == '\'' {
			v, err = p.scanSingleQuoted(minIndent)
			style = SingleQuotedStyle
		} else {
			v, err = p.scanDoubleQuoted(minIndent)
			style = DoubleQuotedStyle
		}
		if err != nil {
			return nil, false, false, err
		}
		return &Node{Kind: ScalarNode, Tag: StringTag, Value: v, Style: style, Line: line, Column: col}, true, false, nil

	case '[', '{':
		if !flow {
			p.flowIndent = minIndent
		}
		nd, err := p.parseFlowCollection(0)
		if err != nil {
			return nil, false, false, err
		}
		return nd, true, false, nil

	case ',', ']', '}':
		return nil, false, false, p.errorf("unexpected %q", string(c))

	case '%', '@', '`':
		return nil, false, false, p.errorf("character %q cannot start a plain scalar", string(c))
	case '-':
		if flow && (isFlowIndicator(p.peekAt(1)) || isBlankOrEOL(p.peekAt(1))) {
			return nil, false, false, p.errorf("'-' cannot start a plain scalar here")
		}
	}

	v, colon, err := p.scanPlain(minIndent, flow)
	if err != nil {
		return nil, false, false, err
	}
	nd := &Node{Kind: ScalarNode, Value: v, Line: line, Column: col}
	if v == "" && !colon && !flow {
		nd.Tag = NullTag
	}
	return nd, false, colon, nil
}

// parseBlockSequence parses a block sequence whose "-" indicators sit at the
// given indentation.
func (p *parser) parseBlockSequence(indent int) (*Node, error) {
	seq := &Node{Kind: SequenceNode, Line: p.line, Column: indent + 1}
	for {
		p.advance() // '-'
		if err := p.checkSeparation(); err != nil {
			return nil, err
		}
		item, err := p.parseBlockNode(indent, false)
		if err != nil {
			return nil, err
		}
		seq.Content = append(seq.Content, item)
		p.skipToContent()
		if p.eof() || p.atDocMarker() || p.col() != indent || !p.atBlockEntry() {
			break
		}
	}
	if c := p.takeHead(); c != "" {
		seq.FootComment = c
	}
	return seq, nil
}

// parseBlockMapping parses a block mapping whose keys sit at the given
// indentation. first, when non-nil, is a key already parsed by the caller.
func (p *parser) parseBlockMapping(indent int, first *Node) (*Node, error) {
	m := &Node{Kind: MappingNode, Line: p.line, Column: indent + 1}
	for {
		var key, val *Node
		var err error
		explicitKey := false
		switch {
		case first != nil:
			key, first = first, nil
		case p.peek() == '?' && isBlankOrEOL(p.peekAt(1)):
			explicitKey = true
			p.advance()
			if err := p.checkSeparation(); err != nil {
				return nil, err
			}
			key, err = p.parseBlockNode(indent, true)
			if err != nil {
				return nil, err
			}
		case p.peek() == ':' && isBlankOrEOL(p.peekAt(1)):
			key = p.nullNode()
		default:
			if p.indentHasTab() {
				return nil, p.errorf("found a tab character where an indentation space is expected")
			}
			keyAnchor, keyTag, perr := p.parseProperties()
			if perr != nil {
				return nil, perr
			}
			if keyAnchor != "" || keyTag != "" {
				p.skipSpaceOnly()
			}
			if p.peek() == ':' && isBlankOrEOL(p.peekAt(1)) {
				key = p.nullNode()
				if err := p.applyProps(key, keyAnchor, keyTag); err != nil {
					return nil, err
				}
				break
			}
			var sawColon bool
			var jsonLike bool
			keyLine := p.line
			key, jsonLike, sawColon, err = p.parseCandidate(indent, false)
			if err != nil {
				return nil, err
			}
			if err := p.applyProps(key, keyAnchor, keyTag); err != nil {
				return nil, err
			}
			if !sawColon {
				p.skipSpaceOnly()
				if !(p.peek() == ':' && (jsonLike || isBlankOrEOL(p.peekAt(1)))) {
					return nil, p.errorf("could not find expected ':'")
				}
			}
			if p.line != keyLine {
				return nil, p.errorf("implicit mapping keys must be on a single line")
			}
		}

		if explicitKey {
			p.skipToContent()
			if p.col() == indent && p.peek() == ':' && isBlankOrEOL(p.peekAt(1)) {
				p.advance()
				if err := p.checkSeparation(); err != nil {
					return nil, err
				}
				val, err = p.parseBlockNode(indent, true)
				if err != nil {
					return nil, err
				}
			} else {
				val = &Node{Kind: ScalarNode, Tag: NullTag, Line: p.line, Column: p.col() + 1}
			}
		} else {
			p.skipSpaceOnly()
			if p.peek() != ':' {
				return nil, p.errorf("could not find expected ':'")
			}
			if err := p.checkSeparation(); err != nil {
				return nil, err
			}
			p.advance()
			p.skipSpaceOnly()
			if p.peek() == '#' {
				key.LineComment = p.readComment()
			}
			savedNoBlock := p.noBlockLine
			p.noBlockLine = p.line
			val, err = p.parseBlockNode(indent, true)
			p.noBlockLine = savedNoBlock
			if err != nil {
				return nil, err
			}
		}

		m.Content = append(m.Content, key, val)

		p.skipToContent()
		if p.eof() || p.atDocMarker() || p.col() != indent || p.atBlockEntry() {
			break
		}
	}
	if c := p.takeHead(); c != "" {
		m.FootComment = c
	}
	return m, nil
}

// --- flow collections ------------------------------------------------------

// skipFlowWS skips whitespace, line breaks and comments inside flow context,
// enforcing that continuation lines stay indented past the enclosing block and
// that comments are separated from the preceding token by whitespace.
func (p *parser) skipFlowWS() error {
	crossed := false
	for !p.eof() {
		switch c := p.peek(); {
		case isSpace(c):
			p.advance()
		case c == '\n':
			p.advance()
			crossed = true
		case c == '#':
			if p.col() != 0 && !isSpace(p.in[p.pos-1]) {
				return p.errorf("comment must be separated from other tokens by whitespace")
			}
			p.pendingHead = append(p.pendingHead, p.readComment())
		default:
			if crossed {
				if p.atDocMarker() {
					return p.errorf("document marker is not allowed inside a flow collection")
				}
				if p.col() <= p.flowIndent {
					return p.errorf("insufficient indentation inside flow collection")
				}
				if p.flowIndent >= 0 && !p.requiredIndentIsSpaces(p.flowIndent+1) {
					return p.errorf("found a tab character where an indentation space is expected")
				}
			}
			return nil
		}
	}
	return nil
}

// parseFlowCollection parses a "[...]" sequence or a "{...}" mapping.
func (p *parser) parseFlowCollection(depth int) (*Node, error) {
	if depth > maxFlowDepth {
		return nil, p.errorf("flow collections nested too deeply")
	}
	line, col := p.line, p.col()+1
	open := p.peek()
	p.advance()
	n := &Node{Line: line, Column: col, Style: FlowStyle}
	if open == '[' {
		n.Kind = SequenceNode
	} else {
		n.Kind = MappingNode
	}
	closer := byte(']')
	if open == '{' {
		closer = '}'
	}
	first := true
	for {
		if err := p.skipFlowWS(); err != nil {
			return nil, err
		}
		if p.eof() {
			return nil, p.errorf("unexpected end of input in flow collection")
		}
		if p.peek() == closer {
			p.advance()
			break
		}
		if !first {
			if p.peek() != ',' {
				return nil, p.errorf("expected ',' or %q in flow collection", string(closer))
			}
			p.advance()
			if err := p.skipFlowWS(); err != nil {
				return nil, err
			}
			if p.peek() == closer {
				p.advance()
				break
			}
		}
		first = false
		if p.eof() {
			return nil, p.errorf("unexpected end of input in flow collection")
		}
		if p.peek() == ',' {
			return nil, p.errorf("flow collection entry is empty")
		}
		key, val, pair, err := p.parseFlowPair(depth+1, n.Kind == SequenceNode)
		if err != nil {
			return nil, err
		}
		if n.Kind == MappingNode {
			if val == nil {
				val = &Node{Kind: ScalarNode, Tag: NullTag, Line: key.Line, Column: key.Column}
			}
			n.Content = append(n.Content, key, val)
		} else if pair {
			inner := &Node{Kind: MappingNode, Style: FlowStyle, Line: key.Line, Column: key.Column}
			inner.Content = []*Node{key, val}
			n.Content = append(n.Content, inner)
		} else {
			n.Content = append(n.Content, key)
		}
	}
	return n, nil
}

// parseFlowPair parses one entry of a flow collection, which may be a bare node
// or a "key: value" pair.
func (p *parser) parseFlowPair(depth int, inSeq bool) (key, val *Node, pair bool, err error) {
	if err := p.skipFlowWS(); err != nil {
		return nil, nil, false, err
	}
	if p.peek() == '?' && (isBlankOrEOL(p.peekAt(1)) || isFlowIndicator(p.peekAt(1))) {
		p.advance()
		if err := p.skipFlowWS(); err != nil {
			return nil, nil, false, err
		}
		if isFlowIndicator(p.peek()) && p.peek() != '[' && p.peek() != '{' {
			key = p.nullNode()
		} else {
			key, err = p.parseFlowNode(depth)
			if err != nil {
				return nil, nil, false, err
			}
		}
		if err := p.skipFlowWS(); err != nil {
			return nil, nil, false, err
		}
		if p.peek() == ':' {
			p.advance()
			val, err = p.parseFlowValue(depth)
			if err != nil {
				return nil, nil, false, err
			}
		} else {
			val = p.nullNode()
		}
		return key, val, true, nil
	}
	if p.peek() == ':' && (isBlankOrEOL(p.peekAt(1)) || isFlowIndicator(p.peekAt(1))) {
		key = p.nullNode()
		p.advance()
		val, err = p.parseFlowValue(depth)
		if err != nil {
			return nil, nil, false, err
		}
		return key, val, true, nil
	}
	keyLine := p.line
	n, jsonLike, sawColon, err := p.parseCandidateFlow(depth)
	if err != nil {
		return nil, nil, false, err
	}
	if !sawColon {
		if err := p.skipFlowWS(); err != nil {
			return nil, nil, false, err
		}
		if p.peek() == ':' && (jsonLike || isBlankOrEOL(p.peekAt(1)) || isFlowIndicator(p.peekAt(1))) {
			sawColon = true
		}
	}
	if !sawColon {
		return n, nil, false, nil
	}
	if inSeq && p.line != keyLine {
		return nil, nil, false, p.errorf("implicit mapping keys must be on a single line")
	}
	p.advance() // ':'
	val, err = p.parseFlowValue(depth)
	if err != nil {
		return nil, nil, false, err
	}
	return n, val, true, nil
}

// parseFlowValue parses the value half of a flow pair, allowing it to be empty.
func (p *parser) parseFlowValue(depth int) (*Node, error) {
	if err := p.skipFlowWS(); err != nil {
		return nil, err
	}
	if p.eof() || (isFlowIndicator(p.peek()) && p.peek() != '[' && p.peek() != '{') {
		return p.nullNode(), nil
	}
	return p.parseFlowNode(depth)
}

// parseFlowNode parses a single node inside flow context.
func (p *parser) parseFlowNode(depth int) (*Node, error) {
	n, _, _, err := p.parseCandidateFlow(depth)
	return n, err
}

// parseCandidateFlow parses a flow-context node including its properties.
func (p *parser) parseCandidateFlow(depth int) (*Node, bool, bool, error) {
	if depth > maxFlowDepth {
		return nil, false, false, p.errorf("flow collections nested too deeply")
	}
	if err := p.skipFlowWS(); err != nil {
		return nil, false, false, err
	}
	head := p.takeHead()
	anchor, tag, err := p.parseProperties()
	if err != nil {
		return nil, false, false, err
	}
	if anchor != "" || tag != "" {
		if err := p.skipFlowWS(); err != nil {
			return nil, false, false, err
		}
	}
	var n *Node
	var jsonLike, sawColon bool
	hasProps := anchor != "" || tag != ""
	if hasProps && (p.eof() || (isFlowIndicator(p.peek()) && p.peek() != '[' && p.peek() != '{') ||
		(p.peek() == ':' && (isBlankOrEOL(p.peekAt(1)) || isFlowIndicator(p.peekAt(1))))) {
		n = p.nullNode()
		if err := p.applyProps(n, anchor, tag); err != nil {
			return nil, false, false, err
		}
		n.HeadComment = head
		return n, true, false, nil
	}
	if p.peek() == '[' || p.peek() == '{' {
		n, err = p.parseFlowCollection(depth)
		jsonLike = true
	} else {
		n, jsonLike, sawColon, err = p.parseCandidate(p.flowIndent, true)
	}
	if err != nil {
		return nil, false, false, err
	}
	n.HeadComment = head
	if err := p.applyProps(n, anchor, tag); err != nil {
		return nil, false, false, err
	}
	return n, jsonLike, sawColon, nil
}

// --- scalars ---------------------------------------------------------------

// scanPlain scans a plain (unquoted) scalar, including any folded continuation
// lines. It reports whether scanning stopped at a ':' that makes the scalar an
// implicit mapping key.
func (p *parser) scanPlain(minIndent int, flow bool) (string, bool, error) {
	text, colon, stopped := p.scanPlainLine(flow)
	lines := []string{text}
	if !colon && !stopped {
		for p.peek() == '\n' {
			saved := *p
			empties := 0
			for {
				p.advance() // newline
				p.skipSpaceOnly()
				if p.peek() == '\n' {
					empties++
					continue
				}
				break
			}
			if p.eof() || p.atDocMarker() || p.col() <= minIndent || p.peek() == '#' {
				*p = saved
				break
			}
			if flow && isFlowIndicator(p.peek()) {
				*p = saved
				break
			}
			more, colon2, stop2 := p.scanPlainLine(flow)
			if colon2 && !flow {
				*p = saved
				break
			}
			if colon2 && more == "" {
				colon = true
				break
			}
			for i := 0; i < empties; i++ {
				lines = append(lines, "")
			}
			lines = append(lines, more)
			if colon2 {
				colon = true
				break
			}
			if stop2 {
				break
			}
		}
	}
	if len(lines) == 1 {
		return lines[0], colon, nil
	}
	return foldLines(lines), colon, nil
}

// scanPlainLine scans the plain-scalar characters remaining on the current line.
func (p *parser) scanPlainLine(flow bool) (text string, colon bool, stopped bool) {
	start := p.pos
	for !p.eof() {
		c := p.peek()
		if c == '\n' {
			break
		}
		if c == '#' && p.pos > start && isSpace(p.in[p.pos-1]) {
			stopped = true
			break
		}
		if c == '#' && p.pos == start {
			stopped = true
			break
		}
		if c == ':' {
			nxt := p.peekAt(1)
			if nxt == 0 || nxt == ' ' || nxt == '\t' || nxt == '\n' || (flow && isFlowIndicator(nxt)) {
				colon = true
				break
			}
		}
		if flow && isFlowIndicator(c) {
			stopped = true
			break
		}
		p.advance()
	}
	return strings.TrimRight(string(p.in[start:p.pos]), " \t"), colon, stopped
}

// checkQuotedContinuation validates the start of a continuation line inside a
// quoted scalar.
func (p *parser) checkQuotedContinuation(minIndent int) error {
	if p.eof() || p.peek() == '\n' {
		return nil
	}
	if p.atDocMarker() {
		return p.errorf("document marker is not allowed inside a quoted scalar")
	}
	if p.col() <= minIndent {
		return p.errorf("quoted scalar continuation is not indented enough")
	}
	if minIndent >= 0 && !p.requiredIndentIsSpaces(minIndent+1) {
		return p.errorf("found a tab character where an indentation space is expected")
	}
	return nil
}

// scanSingleQuoted scans a single-quoted scalar, in which a doubled quote is an
// escaped quote and line breaks fold.
func (p *parser) scanSingleQuoted(minIndent int) (string, error) {
	startLine := p.line
	p.advance() // opening quote
	var lines []string
	var cur strings.Builder
	for {
		if p.eof() {
			return "", syntaxErrorf(startLine, 1, "unterminated single-quoted scalar")
		}
		c := p.peek()
		switch {
		case c == '\'':
			if p.peekAt(1) == '\'' {
				cur.WriteByte('\'')
				p.advance()
				p.advance()
				continue
			}
			p.advance()
			lines = append(lines, cur.String())
			if len(lines) == 1 {
				return lines[0], nil
			}
			return foldLines(lines), nil
		case c == '\n':
			lines = append(lines, strings.TrimRight(cur.String(), " \t"))
			cur.Reset()
			p.advance()
			p.skipSpaceOnly()
			if err := p.checkQuotedContinuation(minIndent); err != nil {
				return "", err
			}
		default:
			cur.WriteByte(c)
			p.advance()
		}
	}
}

// scanDoubleQuoted scans a double-quoted scalar, decoding escape sequences and
// folding line breaks. A backslash at the end of a line escapes the break.
func (p *parser) scanDoubleQuoted(minIndent int) (string, error) {
	startLine := p.line
	p.advance() // opening quote
	var lines []string
	var cur strings.Builder
	// protected is the length of cur that ends in an escape sequence and so
	// must survive trailing-whitespace stripping at a line break.
	protected := 0
	trimLine := func() string {
		text := cur.String()
		if protected >= len(text) {
			return text
		}
		return text[:protected] + strings.TrimRight(text[protected:], " \t")
	}
	for {
		if p.eof() {
			return "", syntaxErrorf(startLine, 1, "unterminated double-quoted scalar")
		}
		c := p.peek()
		switch c {
		case '"':
			p.advance()
			lines = append(lines, cur.String())
			if len(lines) == 1 {
				return lines[0], nil
			}
			return foldLines(lines), nil
		case '\n':
			lines = append(lines, trimLine())
			cur.Reset()
			protected = 0
			p.advance()
			p.skipSpaceOnly()
			if err := p.checkQuotedContinuation(minIndent); err != nil {
				return "", err
			}
		case '\\':
			p.advance()
			if p.peek() == '\n' {
				// Escaped line break: the break itself disappears.
				p.advance()
				p.skipSpaceOnly()
				continue
			}
			s, err := p.scanEscape()
			if err != nil {
				return "", err
			}
			cur.WriteString(s)
			protected = cur.Len()
		default:
			cur.WriteByte(c)
			p.advance()
		}
	}
}

// scanEscape decodes one escape sequence, with the backslash already consumed.
func (p *parser) scanEscape() (string, error) {
	c := p.peek()
	p.advance()
	switch c {
	case '0':
		return "\x00", nil
	case 'a':
		return "\a", nil
	case 'b':
		return "\b", nil
	case 't', '\t':
		return "\t", nil
	case 'n':
		return "\n", nil
	case 'v':
		return "\v", nil
	case 'f':
		return "\f", nil
	case 'r':
		return "\r", nil
	case 'e':
		return "\x1b", nil
	case ' ':
		return " ", nil
	case '"':
		return "\"", nil
	case '/':
		return "/", nil
	case '\\':
		return "\\", nil
	case 'N':
		return "", nil
	case '_':
		return " ", nil
	case 'L':
		return " ", nil
	case 'P':
		return " ", nil
	case 'x':
		return p.scanHexEscape(2)
	case 'u':
		return p.scanHexEscape(4)
	case 'U':
		return p.scanHexEscape(8)
	}
	return "", p.errorf("unknown escape character %q", string(c))
}

// scanHexEscape reads n hexadecimal digits and returns the encoded rune.
func (p *parser) scanHexEscape(n int) (string, error) {
	var v rune
	for i := 0; i < n; i++ {
		d := digitVal(p.peek())
		if d >= 16 {
			return "", p.errorf("invalid hexadecimal escape")
		}
		v = v<<4 | rune(d)
		p.advance()
	}
	if n == 2 {
		// \xNN denotes a single byte value below 0x100, encoded as that rune.
		return string(v), nil
	}
	if v > 0x10FFFF || (v >= 0xD800 && v <= 0xDFFF) {
		return "", p.errorf("invalid unicode escape")
	}
	return string(v), nil
}

// foldLines applies YAML flow folding: a single line break between two lines
// becomes a space, and n+1 consecutive breaks become n newlines.
func foldLines(lines []string) string {
	if len(lines) == 0 {
		return ""
	}
	var b strings.Builder
	b.WriteString(lines[0])
	i := 1
	for i < len(lines) {
		j := i
		for j < len(lines) && lines[j] == "" {
			j++
		}
		n := j - i
		if j >= len(lines) {
			if n == 1 {
				b.WriteString(" ")
			} else {
				b.WriteString(strings.Repeat("\n", n-1))
			}
			break
		}
		if n == 0 {
			b.WriteString(" ")
		} else {
			b.WriteString(strings.Repeat("\n", n))
		}
		b.WriteString(lines[j])
		i = j + 1
	}
	return b.String()
}

// parseBlockScalar parses a literal ("|") or folded (">") block scalar.
func (p *parser) parseBlockScalar(parentIndent int) (*Node, error) {
	style := LiteralStyle
	if p.peek() == '>' {
		style = FoldedStyle
	}
	line, col := p.line, p.col()+1
	p.advance()

	chomp := 0 // 0 clip, -1 strip, +1 keep
	explicit := 0
	for {
		c := p.peek()
		switch {
		case c == '-' && chomp == 0:
			chomp = -1
			p.advance()
			continue
		case c == '+' && chomp == 0:
			chomp = 1
			p.advance()
			continue
		case c >= '1' && c <= '9' && explicit == 0:
			explicit = int(c - '0')
			p.advance()
			continue
		}
		break
	}
	p.skipSpaceOnly()
	if p.peek() == '#' {
		if !p.commentStartsHere() {
			return nil, p.errorf("comment must be separated from other tokens by whitespace")
		}
		p.readComment()
	}
	if !p.eof() && p.peek() != '\n' {
		return nil, p.errorf("invalid block scalar header")
	}
	if !p.eof() {
		p.advance()
	}

	base := parentIndent
	indicatorBase := base
	if indicatorBase < 0 {
		indicatorBase = 0
	}
	blockIndent := 0
	detected := false
	if explicit > 0 {
		blockIndent = indicatorBase + explicit
		detected = true
	}

	var lines []string
	maxBlank := 0
	for !p.eof() {
		if p.atDocMarker() {
			break
		}
		text := p.restOfLine()
		indent := len(text) - len(strings.TrimLeft(text, " "))
		if indent == len(text) {
			// A line holding nothing but spaces.
			switch {
			case !detected:
				if indent > maxBlank {
					maxBlank = indent
				}
				lines = append(lines, "")
			case len(text) > blockIndent:
				lines = append(lines, text[blockIndent:])
			default:
				lines = append(lines, "")
			}
			p.consumeLine()
			continue
		}
		if !detected {
			if indent <= base {
				if text[indent] == '\t' {
					return nil, p.errorf("found a tab character where an indentation space is expected")
				}
				break
			}
			blockIndent = indent
			detected = true
			if maxBlank > blockIndent {
				return nil, p.errorf("block scalar has a line more indented than its first content line")
			}
		}
		if indent < blockIndent {
			break
		}
		lines = append(lines, text[blockIndent:])
		p.consumeLine()
	}

	value := assembleBlockScalar(lines, style == FoldedStyle, chomp)
	n := &Node{Kind: ScalarNode, Tag: StringTag, Value: value, Style: style, Line: line, Column: col}
	return n, nil
}

// assembleBlockScalar joins block scalar content lines, applying folding for
// ">" and the requested chomping mode.
func assembleBlockScalar(lines []string, folded bool, chomp int) string {
	last := -1
	for i, l := range lines {
		if l != "" {
			last = i
		}
	}
	if last < 0 {
		if chomp == 1 {
			return strings.Repeat("\n", len(lines))
		}
		return ""
	}
	content := lines[:last+1]
	trailing := len(lines) - last - 1

	var b strings.Builder
	if !folded {
		b.WriteString(strings.Join(content, "\n"))
	} else {
		isMore := func(s string) bool { return len(s) > 0 && (s[0] == ' ' || s[0] == '\t') }
		start := 0
		for start < len(content) && content[start] == "" {
			start++
		}
		if start > 0 {
			b.WriteString(strings.Repeat("\n", start))
		}
		b.WriteString(content[start])
		prevMore := isMore(content[start])
		i := start + 1
		for i < len(content) {
			j := i
			for j < len(content) && content[j] == "" {
				j++
			}
			n := j - i
			cur := content[j]
			curMore := isMore(cur)
			switch {
			case n == 0:
				if prevMore || curMore {
					b.WriteByte('\n')
				} else {
					b.WriteByte(' ')
				}
			default:
				if prevMore || curMore {
					b.WriteString(strings.Repeat("\n", n+1))
				} else {
					b.WriteString(strings.Repeat("\n", n))
				}
			}
			b.WriteString(cur)
			prevMore = curMore
			i = j + 1
		}
	}
	switch chomp {
	case -1:
		return b.String()
	case 1:
		return b.String() + "\n" + strings.Repeat("\n", trailing)
	default:
		return b.String() + "\n"
	}
}
