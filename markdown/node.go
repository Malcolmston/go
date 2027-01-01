package markdown

import "strconv"

// NodeType identifies the kind of a [Node] in the CommonMark AST.
type NodeType int

// The node types produced by [Parse]. The first nine are block-level nodes;
// the remainder are inline nodes and may only appear inside a Paragraph,
// Heading, Link or Image (or nested inline) node.
const (
	// Document is the root node of a parsed CommonMark document.
	Document NodeType = iota
	// Paragraph is a run of inline content rendered as <p>.
	Paragraph
	// Heading is an ATX or setext heading; Level holds 1-6.
	Heading
	// BlockQuote is a "> " quoted region.
	BlockQuote
	// List is a bullet or ordered list; see Info, Level and Tight.
	List
	// Item is a single list item.
	Item
	// CodeBlock is an indented or fenced code block; Literal holds the code
	// and Info the fenced info string.
	CodeBlock
	// HTMLBlock is a run of raw HTML at block level; Literal holds it verbatim.
	HTMLBlock
	// ThematicBreak is a horizontal rule.
	ThematicBreak
	// Text is a literal run of text.
	Text
	// Emph is emphasized inline content, rendered as <em>.
	Emph
	// Strong is strongly emphasized inline content, rendered as <strong>.
	Strong
	// Link is a hyperlink; see Destination and Title.
	Link
	// Image is an image reference; see Destination and Title.
	Image
	// Code is an inline code span; Literal holds its contents.
	Code
	// HTMLInline is a raw inline HTML tag; Literal holds it verbatim.
	HTMLInline
	// SoftBreak is a line ending inside a paragraph.
	SoftBreak
	// HardBreak is an explicit line break, rendered as <br />.
	HardBreak
)

// String returns the CommonMark name of the node type, for example "paragraph"
// or "block_quote". Unknown values render as "NodeType(n)".
func (t NodeType) String() string {
	switch t {
	case Document:
		return "document"
	case Paragraph:
		return "paragraph"
	case Heading:
		return "heading"
	case BlockQuote:
		return "block_quote"
	case List:
		return "list"
	case Item:
		return "item"
	case CodeBlock:
		return "code_block"
	case HTMLBlock:
		return "html_block"
	case ThematicBreak:
		return "thematic_break"
	case Text:
		return "text"
	case Emph:
		return "emph"
	case Strong:
		return "strong"
	case Link:
		return "link"
	case Image:
		return "image"
	case Code:
		return "code"
	case HTMLInline:
		return "html_inline"
	case SoftBreak:
		return "softbreak"
	case HardBreak:
		return "linebreak"
	}
	return "NodeType(" + strconv.Itoa(int(t)) + ")"
}

// IsBlock reports whether the node type is a block-level (container or leaf
// block) type rather than an inline type.
func (t NodeType) IsBlock() bool { return t >= Document && t <= ThematicBreak }

// Node is a node in the CommonMark AST.
//
// Which fields carry meaning depends on Type:
//
//	Heading      Level is 1-6.
//	List         Info is "bullet" or "ordered", Literal is the bullet or
//	             delimiter character ("-", "*", "+", "." or ")"), Level is
//	             the start number of an ordered list, Tight reports list
//	             tightness.
//	Item         Literal and Info mirror the parent list's fields.
//	CodeBlock    Literal is the code, Info the fenced info string (empty for
//	             indented code blocks).
//	HTMLBlock    Literal is the raw HTML.
//	Text, Code,
//	HTMLInline   Literal is the content.
//	Link, Image  Destination and Title hold the target and title.
//
// Children holds the child nodes in document order.
type Node struct {
	Type        NodeType
	Literal     string
	Level       int    // heading level, or ordered-list start number
	Destination string // link/image target
	Title       string
	Info        string // fenced code info string, or list kind
	Tight       bool   // list tightness
	Children    []*Node

	// parser bookkeeping (block phase)
	parent        *Node
	open          bool
	lastLineBlank bool
	startLine     int
	content       []byte

	// list data
	listOrdered    bool
	listBulletChar byte
	listDelim      byte
	listStart      int
	listPadding    int
	listMarkerOff  int

	// fenced code data
	fenced      bool
	fenceChar   byte
	fenceLength int
	fenceOffset int
	setext      bool

	// html block data
	htmlBlockType int

	// inline phase: a doubly linked sibling list is used while emphasis and
	// links are being resolved; materializeInlines converts it to Children.
	inlPrev, inlNext  *Node
	inlFirst, inlLast *Node
	inlParent         *Node
}

func (n *Node) inlAppend(c *Node) {
	c.inlUnlink()
	c.inlParent = n
	if n.inlLast != nil {
		n.inlLast.inlNext = c
		c.inlPrev = n.inlLast
		n.inlLast = c
	} else {
		n.inlFirst = c
		n.inlLast = c
	}
}

func (n *Node) inlUnlink() {
	if n.inlPrev != nil {
		n.inlPrev.inlNext = n.inlNext
	} else if n.inlParent != nil {
		n.inlParent.inlFirst = n.inlNext
	}
	if n.inlNext != nil {
		n.inlNext.inlPrev = n.inlPrev
	} else if n.inlParent != nil {
		n.inlParent.inlLast = n.inlPrev
	}
	n.inlPrev = nil
	n.inlNext = nil
	n.inlParent = nil
}

// inlInsertAfter inserts s immediately after n in n's sibling list.
func (n *Node) inlInsertAfter(s *Node) {
	s.inlUnlink()
	s.inlNext = n.inlNext
	if s.inlNext != nil {
		s.inlNext.inlPrev = s
	}
	s.inlPrev = n
	n.inlNext = s
	s.inlParent = n.inlParent
	if s.inlParent != nil && s.inlParent.inlLast == n {
		s.inlParent.inlLast = s
	}
}

// materializeInlines converts the linked sibling lists built during inline
// parsing into the exported Children slices.
func materializeInlines(n *Node) {
	if n.inlFirst != nil {
		n.Children = n.Children[:0]
		for c := n.inlFirst; c != nil; c = c.inlNext {
			c.parent = n
			n.Children = append(n.Children, c)
		}
	}
	for _, c := range n.Children {
		materializeInlines(c)
		c.inlPrev, c.inlNext, c.inlFirst, c.inlLast, c.inlParent = nil, nil, nil, nil, nil
	}
	n.inlFirst, n.inlLast = nil, nil
}

// AppendChild appends c to n's children and records n as its parent.
func (n *Node) AppendChild(c *Node) {
	c.parent = n
	n.Children = append(n.Children, c)
}

// FirstChild returns n's first child, or nil when n has no children.
func (n *Node) FirstChild() *Node {
	if len(n.Children) == 0 {
		return nil
	}
	return n.Children[0]
}

// LastChild returns n's last child, or nil when n has no children.
func (n *Node) LastChild() *Node {
	if len(n.Children) == 0 {
		return nil
	}
	return n.Children[len(n.Children)-1]
}

// Parent returns n's parent node, or nil for the document root and for nodes
// that are not attached to a tree.
func (n *Node) Parent() *Node { return n.parent }

// Walk calls fn for n and, depth first, for every descendant of n. Returning
// false from fn skips that node's children.
func (n *Node) Walk(fn func(*Node) bool) {
	if n == nil || !fn(n) {
		return
	}
	for _, c := range n.Children {
		c.Walk(fn)
	}
}

func (n *Node) removeChild(c *Node) {
	for i, x := range n.Children {
		if x == c {
			n.Children = append(n.Children[:i], n.Children[i+1:]...)
			c.parent = nil
			return
		}
	}
}
