package markdown

import (
	"strings"
)

// linkRef is a resolved link reference definition.
type linkRef struct {
	destination string
	title       string
}

// blockParser implements the first of the two parsing phases: it turns the
// input into a tree of block nodes, buffering their raw text for the inline
// phase. The algorithm follows the CommonMark reference parser: for every line
// the currently open blocks are matched in turn, then new block starts are
// tried, then the remaining text is added to the deepest open block.
type blockParser struct {
	doc  *Node
	tip  *Node
	opts Options

	oldtip      *Node
	lastMatched *Node
	allClosed   bool

	line                 []byte
	offset               int
	column               int
	nextNonspace         int
	nextNonspaceColumn   int
	indent               int
	indented             bool
	blank                bool
	partiallyConsumedTab bool
	lineNumber           int

	refmap map[string]linkRef
}

type listData struct {
	ordered    bool
	bulletChar byte
	delim      byte
	start      int
	padding    int
	markerOff  int
}

func newBlockParser(opts Options) *blockParser {
	doc := &Node{Type: Document, open: true, startLine: 1}
	p := &blockParser{doc: doc, tip: doc, opts: opts, refmap: map[string]linkRef{}}
	p.allClosed = true
	p.lastMatched = doc
	return p
}

// peekc returns the byte at index i as an int, or -1 past the end of the line.
func (p *blockParser) peekc(i int) int {
	if i < 0 || i >= len(p.line) {
		return -1
	}
	return int(p.line[i])
}

func isSpaceOrTabC(c int) bool { return c == ' ' || c == '\t' }

func (p *blockParser) advanceOffset(count int, columns bool) {
	for count > 0 && p.offset < len(p.line) {
		if p.line[p.offset] == '\t' {
			charsToTab := tabStop - (p.column % tabStop)
			if columns {
				p.partiallyConsumedTab = charsToTab > count
				if charsToTab > count {
					p.column += count
					count = 0
				} else {
					p.column += charsToTab
					count -= charsToTab
					p.offset++
				}
			} else {
				p.partiallyConsumedTab = false
				p.column += charsToTab
				p.offset++
				count--
			}
		} else {
			p.partiallyConsumedTab = false
			p.offset++
			p.column++
			count--
		}
	}
}

func (p *blockParser) advanceNextNonspace() {
	p.offset = p.nextNonspace
	p.column = p.nextNonspaceColumn
	p.partiallyConsumedTab = false
}

func (p *blockParser) findNextNonspace() {
	i := p.offset
	col := p.column
	for i < len(p.line) {
		switch p.line[i] {
		case ' ':
			i++
			col++
			continue
		case '\t':
			i++
			col += tabStop - (col % tabStop)
			continue
		}
		break
	}
	p.blank = i >= len(p.line)
	p.nextNonspace = i
	p.nextNonspaceColumn = col
	p.indent = col - p.column
	p.indented = p.indent >= codeIndent
}

// addLine appends the unconsumed remainder of the current line to the tip's
// text buffer, expanding a partially consumed tab into spaces.
func (p *blockParser) addLine() {
	if p.partiallyConsumedTab {
		p.offset++
		charsToTab := tabStop - (p.column % tabStop)
		for i := 0; i < charsToTab; i++ {
			p.tip.content = append(p.tip.content, ' ')
		}
	}
	if p.offset < len(p.line) {
		p.tip.content = append(p.tip.content, p.line[p.offset:]...)
	}
	p.tip.content = append(p.tip.content, '\n')
}

func canContain(parent, child NodeType) bool {
	switch parent {
	case Document, BlockQuote, Item:
		return child != Item
	case List:
		return child == Item
	}
	return false
}

func acceptsLines(t NodeType) bool {
	return t == Paragraph || t == Heading || t == CodeBlock || t == HTMLBlock
}

func (p *blockParser) addChild(typ NodeType) *Node {
	for !canContain(p.tip.Type, typ) {
		p.finalize(p.tip)
	}
	n := &Node{Type: typ, open: true, startLine: p.lineNumber}
	p.tip.AppendChild(n)
	p.tip = n
	return n
}

func (p *blockParser) closeUnmatchedBlocks() {
	if p.allClosed {
		return
	}
	for p.oldtip != p.lastMatched {
		parent := p.oldtip.parent
		p.finalize(p.oldtip)
		p.oldtip = parent
		if p.oldtip == nil {
			break
		}
	}
	p.allClosed = true
}

// processLine incorporates a single input line, which must not contain a line
// ending.
func (p *blockParser) processLine(line []byte) {
	p.line = line
	p.offset = 0
	p.column = 0
	p.blank = false
	p.partiallyConsumedTab = false
	p.lineNumber++
	p.oldtip = p.tip

	container := p.doc
	allMatched := true
	for {
		last := container.LastChild()
		if last == nil || !last.open {
			break
		}
		container = last
		p.findNextNonspace()
		switch p.continueBlock(container) {
		case 0:
			// matched, keep descending
		case 1:
			allMatched = false
		case 2:
			return // fenced code close consumed the line
		}
		if !allMatched {
			container = container.parent
			break
		}
	}

	p.allClosed = container == p.oldtip
	p.lastMatched = container

	matchedLeaf := container.Type != Paragraph && acceptsLines(container.Type)
	for !matchedLeaf {
		p.findNextNonspace()
		res, next := p.tryBlockStarts(container)
		if res == 0 {
			p.advanceNextNonspace()
			break
		}
		container = next
		if res == 2 {
			matchedLeaf = true
		}
	}

	p.setLastLineBlank(container)

	if !p.allClosed && !p.blank && p.tip.Type == Paragraph {
		p.addLine()
		return
	}
	p.closeUnmatchedBlocks()
	if acceptsLines(container.Type) {
		p.addLine()
		if container.Type == HTMLBlock && container.htmlBlockType >= 1 && container.htmlBlockType <= 5 &&
			htmlBlockEnds(container.htmlBlockType, p.line, p.offset) {
			p.finalize(container)
		}
	} else if p.offset < len(p.line) && !p.blank {
		container = p.addChild(Paragraph)
		p.advanceNextNonspace()
		p.addLine()
	}
}

// setLastLineBlank records whether the line just processed was blank, on the
// container it belongs to. The flag drives list tightness: a blank line
// between two blocks of a list makes the list loose.
func (p *blockParser) setLastLineBlank(container *Node) {
	if p.blank {
		if last := container.LastChild(); last != nil {
			last.lastLineBlank = true
		}
	}
	t := container.Type
	container.lastLineBlank = p.blank &&
		t != BlockQuote && t != Heading && t != ThematicBreak &&
		!(t == CodeBlock && container.fenced) &&
		!(t == Item && container.FirstChild() == nil && container.startLine == p.lineNumber)

	for cont := container; cont.parent != nil; cont = cont.parent {
		cont.parent.lastLineBlank = false
	}
}

// continueBlock consumes the line prefix of an open block. It returns 0 when
// the block continues, 1 when it does not, and 2 when the line has been fully
// consumed (a closing code fence).
func (p *blockParser) continueBlock(container *Node) int {
	switch container.Type {
	case Document, List:
		return 0
	case BlockQuote:
		if !p.indented && p.peekc(p.nextNonspace) == '>' {
			p.advanceNextNonspace()
			p.advanceOffset(1, false)
			if isSpaceOrTabC(p.peekc(p.offset)) {
				p.advanceOffset(1, true)
			}
			return 0
		}
		return 1
	case Item:
		if p.blank {
			if container.FirstChild() == nil {
				return 1
			}
			p.advanceNextNonspace()
			return 0
		}
		if p.indent >= container.listMarkerOff+container.listPadding {
			p.advanceOffset(container.listMarkerOff+container.listPadding, true)
			return 0
		}
		return 1
	case CodeBlock:
		if container.fenced {
			if !p.indented && p.peekc(p.nextNonspace) == int(container.fenceChar) {
				if n := scanCloseCodeFence(p.line, p.nextNonspace, container.fenceLength); n > 0 {
					p.finalize(container)
					return 2
				}
			}
			i := container.fenceOffset
			for i > 0 && isSpaceOrTabC(p.peekc(p.offset)) {
				p.advanceOffset(1, true)
				i--
			}
			return 0
		}
		if p.indent >= codeIndent {
			p.advanceOffset(codeIndent, true)
			return 0
		}
		if p.blank {
			p.advanceNextNonspace()
			return 0
		}
		return 1
	case HTMLBlock:
		if p.blank && (container.htmlBlockType == 6 || container.htmlBlockType == 7) {
			return 1
		}
		return 0
	case Paragraph:
		if p.blank {
			return 1
		}
		return 0
	}
	return 1
}

// tryBlockStarts attempts each block start rule in CommonMark precedence
// order. It returns 0 when no rule matched, 1 when a container block was
// started, and 2 when a leaf block was started; the second result is the new
// current container.
func (p *blockParser) tryBlockStarts(container *Node) (int, *Node) {
	// block quote
	if !p.indented && p.peekc(p.nextNonspace) == '>' {
		p.advanceNextNonspace()
		p.advanceOffset(1, false)
		if isSpaceOrTabC(p.peekc(p.offset)) {
			p.advanceOffset(1, true)
		}
		p.closeUnmatchedBlocks()
		p.addChild(BlockQuote)
		return 1, p.tip
	}

	// ATX heading
	if !p.indented {
		if m := scanATXHeadingStart(p.line, p.nextNonspace); m > 0 {
			level := 0
			for p.peekc(p.nextNonspace+level) == '#' {
				level++
			}
			p.advanceNextNonspace()
			p.advanceOffset(m, false)
			p.closeUnmatchedBlocks()
			h := p.addChild(Heading)
			h.Level = level
			h.content = []byte(trimATXClosing(string(p.line[p.offset:])))
			p.advanceOffset(len(p.line)-p.offset, false)
			return 2, h
		}
	}

	// fenced code block
	if !p.indented {
		if n := scanOpenCodeFence(p.line, p.nextNonspace); n > 0 {
			fc := p.line[p.nextNonspace]
			p.closeUnmatchedBlocks()
			c := p.addChild(CodeBlock)
			c.fenced = true
			c.fenceLength = n
			c.fenceChar = fc
			c.fenceOffset = p.indent
			p.advanceNextNonspace()
			p.advanceOffset(n, false)
			return 2, c
		}
	}

	// HTML block
	if !p.indented && p.peekc(p.nextNonspace) == '<' {
		typ := scanHTMLBlockStart(p.line, p.nextNonspace)
		if typ == 0 && container.Type != Paragraph &&
			!(!p.allClosed && !p.blank && p.tip.Type == Paragraph) {
			typ = scanHTMLBlockStart7(p.line, p.nextNonspace)
		}
		if typ > 0 {
			p.closeUnmatchedBlocks()
			b := p.addChild(HTMLBlock)
			b.htmlBlockType = typ
			return 2, b
		}
	}

	// setext heading
	if !p.indented && container.Type == Paragraph {
		if lev := scanSetextHeadingLine(p.line, p.nextNonspace); lev > 0 {
			p.closeUnmatchedBlocks()
			for len(container.content) > 0 && container.content[0] == '[' {
				n := p.parseReference(container.content)
				if n == 0 {
					break
				}
				container.content = container.content[n:]
			}
			if len(container.content) > 0 {
				container.Type = Heading
				container.Level = lev
				container.setext = true
				p.tip = container
				p.advanceOffset(len(p.line)-p.offset, false)
				return 2, container
			}
		}
	}

	// thematic break
	if !p.indented && scanThematicBreak(p.line, p.nextNonspace) > 0 {
		p.closeUnmatchedBlocks()
		tb := p.addChild(ThematicBreak)
		p.advanceOffset(len(p.line)-p.offset, false)
		return 2, tb
	}

	// list item
	if !p.indented || container.Type == List {
		if data := p.parseListMarker(container); data != nil {
			p.closeUnmatchedBlocks()
			if p.tip.Type != List || !listsMatch(p.tip, data) {
				l := p.addChild(List)
				applyListData(l, data)
			}
			it := p.addChild(Item)
			applyListData(it, data)
			return 1, it
		}
	}

	// indented code block
	if p.indented && p.tip.Type != Paragraph && !p.blank {
		p.advanceOffset(codeIndent, true)
		p.closeUnmatchedBlocks()
		c := p.addChild(CodeBlock)
		return 2, c
	}

	return 0, container
}

// trimATXClosing removes the optional closing sequence of hashes from an ATX
// heading's text.
func trimATXClosing(s string) string {
	t := strings.TrimRight(s, " \t")
	end := len(t)
	for end > 0 && t[end-1] == '#' {
		end--
	}
	if end == len(t) {
		return t
	}
	if end == 0 {
		return ""
	}
	if t[end-1] == ' ' || t[end-1] == '\t' {
		return strings.TrimRight(t[:end], " \t")
	}
	return t
}

func applyListData(n *Node, d *listData) {
	n.listOrdered = d.ordered
	n.listBulletChar = d.bulletChar
	n.listDelim = d.delim
	n.listStart = d.start
	n.listPadding = d.padding
	n.listMarkerOff = d.markerOff
	if d.ordered {
		n.Info = "ordered"
		n.Level = d.start
		n.Literal = string(d.delim)
	} else {
		n.Info = "bullet"
		n.Literal = string(d.bulletChar)
	}
}

func listsMatch(list *Node, d *listData) bool {
	return list.listOrdered == d.ordered &&
		list.listDelim == d.delim &&
		list.listBulletChar == d.bulletChar
}

// parseListMarker parses a bullet or ordered list marker at the next non-space
// position, advancing past the marker and its padding on success.
func (p *blockParser) parseListMarker(container *Node) *listData {
	if p.indent >= codeIndent {
		return nil
	}
	d := &listData{markerOff: p.indent}
	pos := p.nextNonspace
	c := p.peekc(pos)
	markerLen := 0
	switch {
	case c == '*' || c == '-' || c == '+':
		d.ordered = false
		d.bulletChar = byte(c)
		markerLen = 1
	case c >= '0' && c <= '9':
		digits := 0
		n := 0
		for digits < 9 && p.peekc(pos+digits) >= '0' && p.peekc(pos+digits) <= '9' {
			n = n*10 + (p.peekc(pos+digits) - '0')
			digits++
		}
		delim := p.peekc(pos + digits)
		if delim != '.' && delim != ')' {
			return nil
		}
		if container.Type == Paragraph && n != 1 {
			return nil
		}
		d.ordered = true
		d.start = n
		d.delim = byte(delim)
		markerLen = digits + 1
	default:
		return nil
	}

	nextc := p.peekc(pos + markerLen)
	if !(nextc == -1 || nextc == '\t' || nextc == ' ') {
		return nil
	}
	// A list can only interrupt a paragraph if the first line is non-blank.
	if container.Type == Paragraph {
		rest := p.line[min(pos+markerLen, len(p.line)):]
		if strings.TrimLeft(string(rest), " \t") == "" {
			return nil
		}
	}

	p.advanceNextNonspace()
	p.advanceOffset(markerLen, true)
	spacesStartCol := p.column
	spacesStartOffset := p.offset
	for {
		p.advanceOffset(1, true)
		nextc = p.peekc(p.offset)
		if !(p.column-spacesStartCol < 5 && isSpaceOrTabC(nextc)) {
			break
		}
	}
	blankItem := p.peekc(p.offset) == -1
	spacesAfterMarker := p.column - spacesStartCol
	if spacesAfterMarker >= 5 || spacesAfterMarker < 1 || blankItem {
		d.padding = markerLen + 1
		p.column = spacesStartCol
		p.offset = spacesStartOffset
		p.partiallyConsumedTab = false
		if isSpaceOrTabC(p.peekc(p.offset)) {
			p.advanceOffset(1, true)
		}
	} else {
		d.padding = markerLen + spacesAfterMarker
	}
	return d
}

func (p *blockParser) finalize(b *Node) {
	above := b.parent
	b.open = false

	switch b.Type {
	case Paragraph:
		hasRefs := false
		for len(b.content) > 0 && b.content[0] == '[' {
			n := p.parseReference(b.content)
			if n == 0 {
				break
			}
			b.content = b.content[n:]
			hasRefs = true
		}
		if hasRefs && isBlankText(b.content) {
			if above != nil {
				above.removeChild(b)
			}
		}
	case CodeBlock:
		if b.fenced {
			content := string(b.content)
			i := strings.IndexByte(content, '\n')
			first, rest := content, ""
			if i >= 0 {
				first, rest = content[:i], content[i+1:]
			}
			b.Info = unescapeString(strings.TrimSpace(first))
			b.Literal = rest
		} else {
			b.Literal = trimTrailingBlankLines(string(b.content)) + "\n"
		}
		b.content = nil
	case HTMLBlock:
		b.Literal = trimTrailingBlankLines(string(b.content))
		b.content = nil
	case List:
		b.Tight = computeTight(b)
	}
	p.tip = above
}

// trimTrailingBlankLines removes trailing runs of "\n" followed by spaces,
// matching the reference implementation's /(\n *)+$/ replacement.
func trimTrailingBlankLines(s string) string {
	end := len(s)
	for {
		i := end
		for i > 0 && s[i-1] == ' ' {
			i--
		}
		if i > 0 && s[i-1] == '\n' {
			end = i - 1
			continue
		}
		break
	}
	return s[:end]
}

func isBlankText(b []byte) bool {
	for _, c := range b {
		switch c {
		case ' ', '\t', '\n', '\r', '\v', '\f':
		default:
			return false
		}
	}
	return true
}

// computeTight decides list tightness: a list is loose when any constituent
// list item is directly followed by a blank line, or when any of its items
// contains two block-level children separated by a blank line.
func computeTight(list *Node) bool {
	for i, item := range list.Children {
		if item.lastLineBlank && i < len(list.Children)-1 {
			return false
		}
		for j, sub := range item.Children {
			if (i < len(list.Children)-1 || j < len(item.Children)-1) && endsWithBlankLine(sub) {
				return false
			}
		}
	}
	return true
}

func endsWithBlankLine(block *Node) bool {
	for block != nil {
		if block.lastLineBlank {
			return true
		}
		if block.Type == List || block.Type == Item {
			block = block.LastChild()
			continue
		}
		return false
	}
	return false
}

func (p *blockParser) finish() *Node {
	for p.tip != nil {
		p.finalize(p.tip)
	}
	return p.doc
}
