package jq

import (
	"strconv"
	"strings"
)

// Operator precedence levels, lowest binding first.
const (
	precPipe = iota + 1
	precComma
	precAlt
	precAssign
	precOr
	precAnd
	precCmp
	precAdd
	precMul
)

// precAs is the binding strength of the "EXPR as $x | BODY" form. It binds
// looser than arithmetic ("1 + 2 as $x" binds $x to 3) but tighter than the
// comma and pipe operators.
const precAs = precAlt

type opInfo struct {
	prec  int
	right bool
}

var binaryOps = map[string]opInfo{
	"|":   {precPipe, true},
	",":   {precComma, false},
	"//":  {precAlt, true},
	"=":   {precAssign, false},
	"|=":  {precAssign, false},
	"+=":  {precAssign, false},
	"-=":  {precAssign, false},
	"*=":  {precAssign, false},
	"/=":  {precAssign, false},
	"%=":  {precAssign, false},
	"//=": {precAssign, false},
	"==":  {precCmp, false},
	"!=":  {precCmp, false},
	"<":   {precCmp, false},
	"<=":  {precCmp, false},
	">":   {precCmp, false},
	">=":  {precCmp, false},
	"+":   {precAdd, false},
	"-":   {precAdd, false},
	"*":   {precMul, false},
	"/":   {precMul, false},
	"%":   {precMul, false},
}

type parser struct {
	program string
	toks    []token
	pos     int
	base    int
}

func newParser(program string, base int) (*parser, error) {
	l := &lexer{src: program, base: base}
	if err := l.run(); err != nil {
		return nil, err
	}
	return &parser{program: program, toks: l.toks, base: base}, nil
}

func (p *parser) peek() token  { return p.toks[p.pos] }
func (p *parser) next() token  { t := p.toks[p.pos]; p.pos++; return t }
func (p *parser) backup()      { p.pos-- }
func (p *parser) atEOF() bool  { return p.toks[p.pos].kind == tEOF }
func (p *parser) offset() int  { return p.base + p.toks[p.pos].off }
func (p *parser) prevOff() int { return p.base + p.toks[p.pos-1].off }

func (p *parser) errorf(off int, format string, a ...any) error {
	msg := format
	if len(a) > 0 {
		msg = sprintf(format, a...)
	}
	return &CompileError{Offset: off, Msg: msg}
}

func sprintf(format string, a ...any) string {
	var sb strings.Builder
	i := 0
	for j := 0; j < len(format); j++ {
		if format[j] == '%' && j+1 < len(format) && format[j+1] == 's' && i < len(a) {
			sb.WriteString(toStringArg(a[i]))
			i++
			j++
			continue
		}
		sb.WriteByte(format[j])
	}
	return sb.String()
}

func toStringArg(v any) string {
	switch t := v.(type) {
	case string:
		return t
	case int:
		return strconv.Itoa(t)
	}
	return toString(v)
}

func (p *parser) isOp(s string) bool {
	t := p.peek()
	return t.kind == tOp && t.text == s
}

func (p *parser) isIdent(s string) bool {
	t := p.peek()
	return t.kind == tIdent && t.text == s
}

func (p *parser) acceptOp(s string) bool {
	if p.isOp(s) {
		p.pos++
		return true
	}
	return false
}

func (p *parser) acceptIdent(s string) bool {
	if p.isIdent(s) {
		p.pos++
		return true
	}
	return false
}

func (p *parser) expectOp(s string) error {
	if !p.acceptOp(s) {
		return p.errorf(p.offset(), "expected %s", s)
	}
	return nil
}

func (p *parser) expectIdent(s string) error {
	if !p.acceptIdent(s) {
		return p.errorf(p.offset(), "expected %s", s)
	}
	return nil
}

// parseProgram parses a whole program and requires that it consume all input.
func (p *parser) parseProgram() (node, error) {
	// A program may be nothing but definitions, in which case jq appends an
	// implicit identity.
	n, err := p.parseExp(precPipe)
	if err != nil {
		return nil, err
	}
	if !p.atEOF() {
		return nil, p.errorf(p.offset(), "unexpected token")
	}
	return n, nil
}

func (p *parser) parseExp(min int) (node, error) {
	lhs, err := p.parsePrefix(min)
	if err != nil {
		return nil, err
	}
	for {
		t := p.peek()
		if t.kind == tIdent && t.text == "as" {
			if precAs < min {
				break
			}
			p.pos++
			pats, err := p.parsePatterns()
			if err != nil {
				return nil, err
			}
			if err := p.expectOp("|"); err != nil {
				return nil, err
			}
			body, err := p.parseExp(precPipe)
			if err != nil {
				return nil, err
			}
			lhs = &bindNode{src: lhs, pats: pats, body: body}
			continue
		}
		var info opInfo
		var ok bool
		switch {
		case t.kind == tOp:
			info, ok = binaryOps[t.text]
		case t.kind == tIdent && t.text == "and":
			info, ok = opInfo{precAnd, false}, true
		case t.kind == tIdent && t.text == "or":
			info, ok = opInfo{precOr, false}, true
		}
		if !ok || info.prec < min {
			break
		}
		op := t.text
		p.pos++
		nextMin := info.prec + 1
		if info.right {
			nextMin = info.prec
		}
		rhs, err := p.parseExp(nextMin)
		if err != nil {
			return nil, err
		}
		switch op {
		case "|":
			lhs = &pipeNode{left: lhs, right: rhs}
		case ",":
			lhs = &commaNode{left: lhs, right: rhs}
		case "//":
			lhs = &altNode{left: lhs, right: rhs}
		case "=", "|=", "+=", "-=", "*=", "/=", "%=", "//=":
			lhs = &assignNode{op: op, lhs: lhs, rhs: rhs}
		default:
			lhs = &binopNode{op: op, left: lhs, right: rhs}
		}
	}
	return lhs, nil
}

func (p *parser) parsePrefix(min int) (node, error) {
	t := p.peek()
	if t.kind == tOp && t.text == "-" {
		p.pos++
		x, err := p.parsePostfix()
		if err != nil {
			return nil, err
		}
		return &negNode{x: x}, nil
	}
	if t.kind == tIdent && t.text == "def" {
		return p.parseFuncDef(min)
	}
	return p.parsePostfix()
}

func (p *parser) parseFuncDef(min int) (node, error) {
	p.pos++ // def
	nameTok := p.next()
	if nameTok.kind != tIdent {
		return nil, p.errorf(p.prevOff(), "expected a function name after def")
	}
	var params []string
	var valueParams []string
	if p.acceptOp("(") {
		for {
			t := p.next()
			switch t.kind {
			case tIdent:
				params = append(params, t.text)
			case tVar:
				params = append(params, t.text)
				valueParams = append(valueParams, t.text)
			default:
				return nil, p.errorf(p.prevOff(), "expected a parameter name")
			}
			if p.acceptOp(";") {
				continue
			}
			if err := p.expectOp(")"); err != nil {
				return nil, err
			}
			break
		}
	}
	if err := p.expectOp(":"); err != nil {
		return nil, err
	}
	body, err := p.parseExp(precPipe)
	if err != nil {
		return nil, err
	}
	if err := p.expectOp(";"); err != nil {
		return nil, err
	}
	// "def f($a): B" is sugar for "def f(a): a as $a | B".
	for i := len(valueParams) - 1; i >= 0; i-- {
		name := valueParams[i]
		body = &bindNode{
			src:  &callNode{name: name},
			pats: []*pattern{{kind: patVar, name: name}},
			body: body,
		}
	}
	var next node
	if p.atEOF() {
		next = &identityNode{}
	} else {
		next, err = p.parseExp(min)
		if err != nil {
			return nil, err
		}
	}
	return &funcDefNode{name: nameTok.text, params: params, body: body, next: next}, nil
}

func (p *parser) parseIf() (node, error) {
	p.pos++ // if / elif
	cond, err := p.parseExp(precPipe)
	if err != nil {
		return nil, err
	}
	if err := p.expectIdent("then"); err != nil {
		return nil, err
	}
	then, err := p.parseExp(precPipe)
	if err != nil {
		return nil, err
	}
	n := &ifNode{cond: cond, then: then}
	switch {
	case p.isIdent("elif"):
		els, err := p.parseIf()
		if err != nil {
			return nil, err
		}
		n.els = els
		return n, nil
	case p.acceptIdent("else"):
		els, err := p.parseExp(precPipe)
		if err != nil {
			return nil, err
		}
		n.els = els
	}
	if err := p.expectIdent("end"); err != nil {
		return nil, err
	}
	return n, nil
}

func (p *parser) parseReduceForeach() (node, error) {
	kind := p.next().text
	src, err := p.parseTryOperand()
	if err != nil {
		return nil, err
	}
	if err := p.expectIdent("as"); err != nil {
		return nil, err
	}
	pats, err := p.parsePatterns()
	if err != nil {
		return nil, err
	}
	if err := p.expectOp("("); err != nil {
		return nil, err
	}
	init, err := p.parseExp(precPipe)
	if err != nil {
		return nil, err
	}
	if err := p.expectOp(";"); err != nil {
		return nil, err
	}
	update, err := p.parseExp(precPipe)
	if err != nil {
		return nil, err
	}
	var extract node
	if p.acceptOp(";") {
		extract, err = p.parseExp(precPipe)
		if err != nil {
			return nil, err
		}
	}
	if err := p.expectOp(")"); err != nil {
		return nil, err
	}
	if kind == "reduce" {
		if extract != nil {
			return nil, p.errorf(p.prevOff(), "reduce takes exactly two arguments")
		}
		return &reduceNode{src: src, pat: pats[0], init: init, update: update}, nil
	}
	return &foreachNode{src: src, pat: pats[0], init: init, update: update, extract: extract}, nil
}

func (p *parser) parsePatterns() ([]*pattern, error) {
	var out []*pattern
	for {
		pat, err := p.parsePattern()
		if err != nil {
			return nil, err
		}
		out = append(out, pat)
		if !p.acceptOp("?//") {
			return out, nil
		}
	}
}

func (p *parser) parsePattern() (*pattern, error) {
	t := p.next()
	switch {
	case t.kind == tVar:
		return &pattern{kind: patVar, name: t.text}, nil
	case t.kind == tOp && t.text == "[":
		pat := &pattern{kind: patArray}
		if p.isOp("]") {
			return nil, p.errorf(p.offset(), "empty array destructuring pattern")
		}
		for {
			e, err := p.parsePattern()
			if err != nil {
				return nil, err
			}
			pat.arr = append(pat.arr, e)
			if p.acceptOp(",") {
				continue
			}
			if err := p.expectOp("]"); err != nil {
				return nil, err
			}
			return pat, nil
		}
	case t.kind == tOp && t.text == "{":
		pat := &pattern{kind: patObject}
		if p.isOp("}") {
			return nil, p.errorf(p.offset(), "empty object destructuring pattern")
		}
		for {
			e, err := p.parseObjPattern()
			if err != nil {
				return nil, err
			}
			pat.obj = append(pat.obj, e)
			if p.acceptOp(",") {
				continue
			}
			if err := p.expectOp("}"); err != nil {
				return nil, err
			}
			return pat, nil
		}
	}
	return nil, p.errorf(p.prevOff(), "expected a destructuring pattern")
}

func (p *parser) parseObjPattern() (objPatEntry, error) {
	t := p.next()
	var e objPatEntry
	switch {
	case t.kind == tVar:
		e.keyVar = t.text
		e.key = &literalNode{val: t.text}
		if p.acceptOp(":") {
			v, err := p.parsePattern()
			if err != nil {
				return e, err
			}
			e.val = v
		}
		return e, nil
	case t.kind == tIdent:
		e.key = &literalNode{val: t.text}
	case t.kind == tString:
		s, err := p.stringNodeFrom(t, "")
		if err != nil {
			return e, err
		}
		e.key = s
	case t.kind == tOp && t.text == "(":
		k, err := p.parseExp(precPipe)
		if err != nil {
			return e, err
		}
		if err := p.expectOp(")"); err != nil {
			return e, err
		}
		e.key = k
	default:
		return e, p.errorf(p.prevOff(), "expected an object pattern key")
	}
	if err := p.expectOp(":"); err != nil {
		return e, err
	}
	v, err := p.parsePattern()
	if err != nil {
		return e, err
	}
	e.val = v
	return e, nil
}

func (p *parser) parsePostfix() (node, error) {
	term, err := p.parsePrimary()
	if err != nil {
		return nil, err
	}
	for {
		t := p.peek()
		switch {
		case t.kind == tField:
			p.pos++
			n := &fieldNode{target: term, name: t.text}
			n.optional = p.acceptOp("?")
			term = n
		case t.kind == tOp && t.text == "." && p.toks[p.pos+1].kind == tString:
			p.pos++
			st := p.next()
			s, err := p.stringNodeFrom(st, "")
			if err != nil {
				return nil, err
			}
			n := &indexNode{target: term, index: s}
			n.optional = p.acceptOp("?")
			term = n
		case t.kind == tOp && t.text == "." && p.toks[p.pos+1].kind == tOp && p.toks[p.pos+1].text == "[":
			p.pos++
		case t.kind == tOp && t.text == "[":
			p.pos++
			term, err = p.parseBracket(term)
			if err != nil {
				return nil, err
			}
		case t.kind == tOp && t.text == "?":
			p.pos++
			term = &tryNode{body: term, short: true}
		default:
			return term, nil
		}
	}
}

// parseTryOperand parses the body or handler of a try expression: a postfix
// term, optionally negated.
func (p *parser) parseTryOperand() (node, error) {
	if p.acceptOp("-") {
		x, err := p.parsePostfix()
		if err != nil {
			return nil, err
		}
		return &negNode{x: x}, nil
	}
	return p.parsePostfix()
}

func (p *parser) parseBracket(target node) (node, error) {
	if p.acceptOp("]") {
		n := &iterateNode{target: target}
		n.optional = p.acceptOp("?")
		return n, nil
	}
	if p.acceptOp(":") {
		to, err := p.parseExp(precPipe)
		if err != nil {
			return nil, err
		}
		if err := p.expectOp("]"); err != nil {
			return nil, err
		}
		n := &sliceNode{target: target, to: to}
		n.optional = p.acceptOp("?")
		return n, nil
	}
	idx, err := p.parseExp(precPipe)
	if err != nil {
		return nil, err
	}
	if p.acceptOp(":") {
		if p.acceptOp("]") {
			n := &sliceNode{target: target, from: idx}
			n.optional = p.acceptOp("?")
			return n, nil
		}
		to, err := p.parseExp(precPipe)
		if err != nil {
			return nil, err
		}
		if err := p.expectOp("]"); err != nil {
			return nil, err
		}
		n := &sliceNode{target: target, from: idx, to: to}
		n.optional = p.acceptOp("?")
		return n, nil
	}
	if err := p.expectOp("]"); err != nil {
		return nil, err
	}
	n := &indexNode{target: target, index: idx}
	n.optional = p.acceptOp("?")
	return n, nil
}

var keywordLiterals = map[string]any{"true": true, "false": false, "null": nil}

func (p *parser) parsePrimary() (node, error) {
	t := p.next()
	switch t.kind {
	case tNum:
		return &literalNode{val: t.num}, nil
	case tString:
		return p.stringNodeFrom(t, "")
	case tFormat:
		if p.peek().kind == tString {
			st := p.next()
			return p.stringNodeFrom(st, t.text)
		}
		return &formatNode{name: t.text}, nil
	case tField:
		return &fieldNode{target: &identityNode{}, name: t.text}, nil
	case tVar:
		if t.text == "__loc__" {
			return &locNode{line: p.lineOf(p.base + t.off)}, nil
		}
		return &varNode{name: t.text, off: p.base + t.off}, nil
	case tIdent:
		if v, ok := keywordLiterals[t.text]; ok {
			return &literalNode{val: v}, nil
		}
		switch t.text {
		case "if":
			p.pos--
			return p.parseIf()
		case "reduce", "foreach":
			p.pos--
			return p.parseReduceForeach()
		case "try":
			body, err := p.parseTryOperand()
			if err != nil {
				return nil, err
			}
			n := &tryNode{body: body}
			if p.acceptIdent("catch") {
				c, err := p.parseTryOperand()
				if err != nil {
					return nil, err
				}
				n.catch = c
			}
			return n, nil
		case "label":
			v := p.next()
			if v.kind != tVar {
				return nil, p.errorf(p.prevOff(), "expected $name after label")
			}
			if err := p.expectOp("|"); err != nil {
				return nil, err
			}
			body, err := p.parseExp(precPipe)
			if err != nil {
				return nil, err
			}
			return &labelNode{name: v.text, body: body}, nil
		}
		if t.text == "break" {
			v := p.next()
			if v.kind != tVar {
				return nil, p.errorf(p.prevOff(), "expected $name after break")
			}
			return &breakNode{name: v.text, off: p.base + t.off}, nil
		}
		if isReservedWord(t.text) {
			return nil, p.errorf(p.base+t.off, "unexpected keyword %s", t.text)
		}
		call := &callNode{name: t.text, off: p.base + t.off}
		if p.acceptOp("(") {
			for {
				a, err := p.parseExp(precPipe)
				if err != nil {
					return nil, err
				}
				call.args = append(call.args, a)
				if p.acceptOp(";") {
					continue
				}
				if err := p.expectOp(")"); err != nil {
					return nil, err
				}
				break
			}
		}
		return call, nil
	case tOp:
		switch t.text {
		case ".":
			if p.peek().kind == tString {
				st := p.next()
				s, err := p.stringNodeFrom(st, "")
				if err != nil {
					return nil, err
				}
				n := &indexNode{target: &identityNode{}, index: s}
				n.optional = p.acceptOp("?")
				return n, nil
			}
			return &identityNode{}, nil
		case "..":
			return &recurseDefaultNode{}, nil
		case "(":
			n, err := p.parseExp(precPipe)
			if err != nil {
				return nil, err
			}
			if err := p.expectOp(")"); err != nil {
				return nil, err
			}
			return n, nil
		case "[":
			if p.acceptOp("]") {
				return &arrayNode{}, nil
			}
			body, err := p.parseExp(precPipe)
			if err != nil {
				return nil, err
			}
			if err := p.expectOp("]"); err != nil {
				return nil, err
			}
			return &arrayNode{body: body}, nil
		case "{":
			return p.parseObject()
		}
	}
	return nil, p.errorf(p.base+t.off, "unexpected token")
}

var reservedWords = map[string]bool{
	"if": true, "then": true, "elif": true, "else": true, "end": true,
	"as": true, "def": true, "reduce": true, "foreach": true, "try": true,
	"catch": true, "label": true, "import": true, "include": true, "__loc__": true,
}

func isReservedWord(s string) bool { return reservedWords[s] }

func (p *parser) parseObject() (node, error) {
	obj := &objectNode{}
	if p.acceptOp("}") {
		return obj, nil
	}
	for {
		e, err := p.parseObjEntry()
		if err != nil {
			return nil, err
		}
		obj.entries = append(obj.entries, e)
		if p.acceptOp(",") {
			if p.acceptOp("}") {
				return obj, nil
			}
			continue
		}
		if err := p.expectOp("}"); err != nil {
			return nil, err
		}
		return obj, nil
	}
}

func (p *parser) parseObjEntry() (objEntry, error) {
	t := p.next()
	var e objEntry
	switch {
	case t.kind == tVar:
		if t.text == "__loc__" {
			e.key = &literalNode{val: "__loc__"}
			e.val = &locNode{line: p.lineOf(p.base + t.off)}
			return e, nil
		}
		if p.acceptOp(":") {
			e.key = &varNode{name: t.text, off: p.base + t.off}
			v, err := p.parseObjVal()
			if err != nil {
				return e, err
			}
			e.val = v
			return e, nil
		}
		e.key = &literalNode{val: t.text}
		e.val = &varNode{name: t.text, off: p.base + t.off}
		return e, nil
	case t.kind == tIdent:
		e.key = &literalNode{val: t.text}
		if !p.acceptOp(":") {
			e.val = &fieldNode{target: &identityNode{}, name: t.text}
			return e, nil
		}
	case t.kind == tString:
		s, err := p.stringNodeFrom(t, "")
		if err != nil {
			return e, err
		}
		e.key = s
		if !p.acceptOp(":") {
			e.val = &indexNode{target: &identityNode{}, index: s}
			return e, nil
		}
	case t.kind == tFormat:
		if p.peek().kind != tString {
			return e, p.errorf(p.offset(), "expected a string after %s", t.text)
		}
		st := p.next()
		s, err := p.stringNodeFrom(st, t.text)
		if err != nil {
			return e, err
		}
		e.key = s
		if err := p.expectOp(":"); err != nil {
			return e, err
		}
	case t.kind == tOp && t.text == "(":
		k, err := p.parseExp(precPipe)
		if err != nil {
			return e, err
		}
		if err := p.expectOp(")"); err != nil {
			return e, err
		}
		e.key = k
		if err := p.expectOp(":"); err != nil {
			return e, err
		}
	case t.kind == tNum:
		e.key = &literalNode{val: t.num}
		if err := p.expectOp(":"); err != nil {
			return e, err
		}
	default:
		return e, p.errorf(p.prevOff(), "expected an object key")
	}
	v, err := p.parseObjVal()
	if err != nil {
		return e, err
	}
	e.val = v
	return e, nil
}

// parseObjVal parses an object value: like a normal expression but stopping at
// a comma, while still allowing pipes.
func (p *parser) parseObjVal() (node, error) {
	v, err := p.parseExp(precAlt)
	if err != nil {
		return nil, err
	}
	for p.acceptOp("|") {
		r, err := p.parseExp(precAlt)
		if err != nil {
			return nil, err
		}
		v = &pipeNode{left: v, right: r}
	}
	return v, nil
}

func (p *parser) stringNodeFrom(t token, format string) (node, error) {
	n := &stringNode{format: format}
	for _, part := range t.parts {
		if !part.isExpr {
			n.parts = append(n.parts, stringPart{lit: part.lit})
			continue
		}
		sub, err := newParser(part.interp, part.off)
		if err != nil {
			return nil, err
		}
		e, err := sub.parseProgram()
		if err != nil {
			return nil, err
		}
		n.parts = append(n.parts, stringPart{expr: e, isExpr: true})
	}
	if len(n.parts) == 1 && !n.parts[0].isExpr && format == "" {
		return &literalNode{val: n.parts[0].lit}, nil
	}
	return n, nil
}

// lineOf reports the 1-based line number of a byte offset in the program that
// this parser was created from.
func (p *parser) lineOf(off int) int {
	off -= p.base
	if off > len(p.program) {
		off = len(p.program)
	}
	if off < 0 {
		off = 0
	}
	return 1 + strings.Count(p.program[:off], "\n")
}
