package jq

// node is a compiled jq expression. The AST is deliberately unexported: the
// public surface of the package is Compile/Eval/Query.
type node interface{ isNode() }

type baseNode struct{}

func (baseNode) isNode() {}

type identityNode struct{ baseNode }

type recurseDefaultNode struct{ baseNode }

type literalNode struct {
	baseNode
	val any
}

// stringNode is a possibly interpolated string literal. format, when non-empty,
// names the @format applied to every interpolated value.
type stringNode struct {
	baseNode
	parts  []stringPart
	format string
}

type stringPart struct {
	lit    string
	expr   node
	isExpr bool
}

// fieldNode is ".name" or "term.name"; index is a general ".[e]".
type fieldNode struct {
	baseNode
	target   node
	name     string
	optional bool
}

type indexNode struct {
	baseNode
	target   node
	index    node
	optional bool
}

type sliceNode struct {
	baseNode
	target   node
	from, to node // either may be nil
	optional bool
}

type iterateNode struct {
	baseNode
	target   node
	optional bool
}

type pipeNode struct {
	baseNode
	left, right node
}

type commaNode struct {
	baseNode
	left, right node
}

type binopNode struct {
	baseNode
	op          string
	left, right node
}

type negNode struct {
	baseNode
	x node
}

type altNode struct {
	baseNode
	left, right node
}

type assignNode struct {
	baseNode
	op       string // "=", "|=", "+=", "-=", "*=", "/=", "%=", "//="
	lhs, rhs node
}

type ifNode struct {
	baseNode
	cond, then, els node // els may be nil, meaning identity
}

type tryNode struct {
	baseNode
	body  node
	catch node // may be nil
	// short marks the postfix "?" form, which discards the error silently.
	short bool
}

type reduceNode struct {
	baseNode
	src          node
	pat          *pattern
	init, update node
}

type foreachNode struct {
	baseNode
	src                   node
	pat                   *pattern
	init, update, extract node // extract may be nil
}

type bindNode struct {
	baseNode
	src  node
	pats []*pattern
	body node
}

type funcDefNode struct {
	baseNode
	name   string
	params []string
	body   node
	next   node
}

type callNode struct {
	baseNode
	name string
	args []node
	off  int
}

type varNode struct {
	baseNode
	name string
	off  int
}

type labelNode struct {
	baseNode
	name string
	body node
}

type breakNode struct {
	baseNode
	name string
	off  int
}

type formatNode struct {
	baseNode
	name string
}

type arrayNode struct {
	baseNode
	body node // nil means the empty array
}

type objectNode struct {
	baseNode
	entries []objEntry
}

type objEntry struct {
	key node
	val node
}

type locNode struct {
	baseNode
	line int
}

// patKind distinguishes the three destructuring forms.
type patKind int

const (
	patVar patKind = iota
	patArray
	patObject
)

type pattern struct {
	kind patKind
	name string     // patVar: the variable name, without '$'
	arr  []*pattern // patArray elements
	obj  []objPatEntry
}

type objPatEntry struct {
	// key is the expression producing the key; for "{$x}" shorthand keyVar
	// holds "x" and val is nil.
	key    node
	keyVar string
	val    *pattern
}

// patternVars lists every variable a pattern binds, in binding order.
func patternVars(p *pattern, out []string) []string {
	switch p.kind {
	case patVar:
		return append(out, p.name)
	case patArray:
		for _, e := range p.arr {
			out = patternVars(e, out)
		}
	case patObject:
		for _, e := range p.obj {
			if e.keyVar != "" {
				out = append(out, e.keyVar)
			}
			if e.val != nil {
				out = patternVars(e.val, out)
			}
		}
	}
	return out
}
