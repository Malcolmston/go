// Package toml parses a bounded subset of TOML 1.0 into Go values.
// It uses only the standard library and is inspired by Python's tomllib.
package toml

import (
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

// MaxDocumentBytes limits parser resource use.
const MaxDocumentBytes = 1 << 20
const maxDepth = 64
const maxTableNodes = 100_000

// ParseError identifies a malformed or unsupported construct.
type ParseError struct {
	Line    int
	Message string
}

func (e *ParseError) Error() string { return fmt.Sprintf("toml line %d: %s", e.Line, e.Message) }

// Parse translates a UTF-8 document into maps, arrays and scalar values.
func Parse(input string) (map[string]any, error) {
	if len(input) > MaxDocumentBytes || !utf8.ValidString(input) {
		return nil, &ParseError{1, "invalid or oversized UTF-8 document"}
	}
	root := map[string]any{}
	current := root
	rootState := &tableState{}
	currentState := rootState
	baseDepth := 0
	remainingNodes := maxTableNodes
	for i, raw := range strings.Split(strings.ReplaceAll(input, "\r\n", "\n"), "\n") {
		line := strings.Trim(stripComment(raw), " \t")
		if line == "" {
			continue
		}
		fail := func(e error) (map[string]any, error) { return nil, &ParseError{i + 1, e.Error()} }
		if strings.HasPrefix(line, "[") {
			if !strings.HasSuffix(line, "]") || strings.HasPrefix(line, "[[") {
				return fail(fmt.Errorf("unsupported or invalid table header"))
			}
			ks, err := keys(strings.TrimSpace(line[1 : len(line)-1]))
			if err != nil {
				return fail(err)
			}
			cur, state, err := table(root, rootState, ks, false, 0, &remainingNodes)
			if err != nil {
				return fail(err)
			}
			if state.explicit || state.sealed {
				return fail(fmt.Errorf("duplicate or sealed table"))
			}
			current, currentState = cur, state
			baseDepth = len(ks)
			state.explicit = true
			continue
		}
		p := newParser(line)
		p.tableBudget = &remainingNodes
		ks, err := p.keyPath('=')
		if err != nil {
			return fail(err)
		}
		if !p.eat('=') {
			return fail(fmt.Errorf("expected ="))
		}
		val, err := p.value(0)
		if err != nil {
			return fail(err)
		}
		p.space()
		if p.i != len(p.s) {
			return fail(fmt.Errorf("trailing characters"))
		}
		if baseDepth+len(ks) > maxDepth {
			return fail(fmt.Errorf("table depth exceeded"))
		}
		parent, state, err := table(current, currentState, ks[:len(ks)-1], true, baseDepth, &remainingNodes)
		if err != nil {
			return fail(err)
		}
		k := ks[len(ks)-1]
		if _, exists := parent[k]; exists {
			return fail(fmt.Errorf("duplicate key %q", k))
		}
		parent[k] = val
		if _, isMap := val.(map[string]any); isMap {
			child, err := state.child(k, &remainingNodes)
			if err != nil {
				return fail(err)
			}
			child.sealed = true
		}
	}
	return root, nil
}

// Keep table metadata by component instead of copying full path prefixes.
// Each unique segment is stored only once, including quoted keys with dots.
type tableState struct {
	explicit, sealed bool
	children         map[string]*tableState
}

func (s *tableState) child(key string, remaining *int) (*tableState, error) {
	if existing := s.children[key]; existing != nil {
		return existing, nil
	}
	if *remaining <= 0 {
		return nil, fmt.Errorf("table node limit exceeded")
	}
	*remaining--
	if s.children == nil {
		s.children = make(map[string]*tableState)
	}
	child := &tableState{}
	s.children[key] = child
	return child, nil
}

func table(root map[string]any, state *tableState, parts []string, markExplicit bool, baseDepth int, remaining *int) (map[string]any, *tableState, error) {
	if len(parts)+baseDepth > maxDepth {
		return nil, nil, fmt.Errorf("table depth exceeded")
	}
	cur := root
	for _, key := range parts {
		child, err := state.child(key, remaining)
		if err != nil {
			return nil, nil, err
		}
		if child.sealed {
			return nil, nil, fmt.Errorf("inline table is sealed")
		}
		if markExplicit {
			child.explicit = true
		}
		old, exists := cur[key]
		if !exists {
			next := map[string]any{}
			cur[key] = next
			cur, state = next, child
			continue
		}
		next, ok := old.(map[string]any)
		if !ok {
			return nil, nil, fmt.Errorf("key %q is not a table", key)
		}
		cur, state = next, child
	}
	return cur, state, nil
}
func stripComment(s string) string {
	var q byte
	esc := false
	for i := 0; i < len(s); i++ {
		c := s[i]
		if q == '"' && esc {
			esc = false
			continue
		}
		if q == '"' && c == '\\' {
			esc = true
			continue
		}
		if q != 0 {
			if c == q {
				q = 0
			}
			continue
		}
		if c == '"' || c == '\'' {
			q = c
		} else if c == '#' {
			return s[:i]
		}
	}
	return s
}
func keys(s string) ([]string, error) {
	p := newParser(s)
	k, e := p.keyPath(0)
	if e != nil {
		return nil, e
	}
	p.space()
	if p.i != len(s) {
		return nil, fmt.Errorf("invalid table name")
	}
	return k, nil
}

type parser struct {
	s           string
	i           int
	tableBudget *int
}

func newParser(s string) *parser {
	remaining := maxTableNodes
	return &parser{s: s, tableBudget: &remaining}
}
func (p *parser) space() {
	for p.i < len(p.s) && (p.s[p.i] == ' ' || p.s[p.i] == '\t') {
		p.i++
	}
}
func (p *parser) eat(c byte) bool {
	p.space()
	if p.i < len(p.s) && p.s[p.i] == c {
		p.i++
		return true
	}
	return false
}
func bare(c byte) bool {
	return c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '_' || c == '-'
}
func (p *parser) keyPath(stop byte) ([]string, error) {
	var out []string
	for {
		p.space()
		if p.i >= len(p.s) {
			return nil, fmt.Errorf("missing key")
		}
		var k string
		var e error
		if p.s[p.i] == '"' || p.s[p.i] == '\'' {
			k, e = p.str()
			if e != nil {
				return nil, e
			}
		} else {
			start := p.i
			for p.i < len(p.s) && bare(p.s[p.i]) {
				p.i++
			}
			if start == p.i {
				return nil, fmt.Errorf("invalid key")
			}
			k = p.s[start:p.i]
		}
		out = append(out, k)
		if len(out) > maxDepth {
			return nil, fmt.Errorf("key depth exceeded")
		}
		if !p.eat('.') {
			break
		}
	}
	p.space()
	if stop != 0 && (p.i == len(p.s) || p.s[p.i] != stop) {
		return nil, fmt.Errorf("expected %c", stop)
	}
	return out, nil
}
func (p *parser) str() (string, error) {
	q := p.s[p.i]
	p.i++
	var b strings.Builder
	for p.i < len(p.s) {
		c := p.s[p.i]
		p.i++
		if c == q {
			return b.String(), nil
		}
		if c < 0x20 && c != '\t' || c == 0x7f {
			return "", fmt.Errorf("control character in string")
		}
		if q == '"' && c == '\\' {
			if p.i >= len(p.s) {
				return "", fmt.Errorf("unterminated escape")
			}
			e := p.s[p.i]
			p.i++
			switch e {
			case '"', '\\':
				b.WriteByte(e)
			case 'b':
				b.WriteByte('\b')
			case 't':
				b.WriteByte('\t')
			case 'n':
				b.WriteByte('\n')
			case 'f':
				b.WriteByte('\f')
			case 'r':
				b.WriteByte('\r')
			case 'u', 'U':
				n := 4
				if e == 'U' {
					n = 8
				}
				if p.i+n > len(p.s) {
					return "", fmt.Errorf("short Unicode escape")
				}
				v, err := strconv.ParseUint(p.s[p.i:p.i+n], 16, 32)
				p.i += n
				if err != nil || !utf8.ValidRune(rune(v)) {
					return "", fmt.Errorf("invalid Unicode escape")
				}
				b.WriteRune(rune(v))
			default:
				return "", fmt.Errorf("invalid string escape")
			}
		} else {
			b.WriteByte(c)
		}
	}
	return "", fmt.Errorf("unterminated string")
}

var intRE = regexp.MustCompile(`^[+-]?(0|[1-9](_?[0-9])*)$`)
var radixRE = regexp.MustCompile(`^(0x[0-9a-fA-F](_?[0-9a-fA-F])*|0o[0-7](_?[0-7])*|0b[01](_?[01])*)$`)
var floatRE = regexp.MustCompile(`^[+-]?(0|[1-9](_?[0-9])*)(\.[0-9](_?[0-9])*)?([eE][+-]?[0-9](_?[0-9])*)?$`)

func (p *parser) value(depth int) (any, error) {
	if depth >= maxDepth {
		return nil, fmt.Errorf("value depth exceeded")
	}
	p.space()
	if p.i >= len(p.s) {
		return nil, fmt.Errorf("missing value")
	}
	switch p.s[p.i] {
	case '"', '\'':
		return p.str()
	case '[':
		p.i++
		a := []any{}
		if p.eat(']') {
			return a, nil
		}
		for {
			v, e := p.value(depth + 1)
			if e != nil {
				return nil, e
			}
			a = append(a, v)
			if p.eat(']') {
				return a, nil
			}
			if !p.eat(',') {
				return nil, fmt.Errorf("expected array comma")
			}
			if p.eat(']') {
				return a, nil
			}
		}
	case '{':
		p.i++
		m := map[string]any{}
		state := &tableState{}
		if p.eat('}') {
			return m, nil
		}
		for {
			k, e := p.keyPath('=')
			if e != nil {
				return nil, e
			}
			p.i++
			v, e := p.value(depth + 1)
			if e != nil {
				return nil, e
			}
			parent, parentState, e := table(m, state, k[:len(k)-1], false, 0, p.tableBudget)
			if e != nil {
				return nil, e
			}
			last := k[len(k)-1]
			if _, ok := parent[last]; ok {
				return nil, fmt.Errorf("duplicate inline key")
			}
			parent[last] = v
			if _, ok := v.(map[string]any); ok {
				child, e := parentState.child(last, p.tableBudget)
				if e != nil {
					return nil, e
				}
				child.sealed = true
			}
			if p.eat('}') {
				return m, nil
			}
			if !p.eat(',') {
				return nil, fmt.Errorf("expected inline comma")
			}
		}
	default:
		start := p.i
		for p.i < len(p.s) && !strings.ContainsRune(" \t,]}", rune(p.s[p.i])) {
			p.i++
		}
		tok := p.s[start:p.i]
		switch tok {
		case "true":
			return true, nil
		case "false":
			return false, nil
		}
		norm := strings.ReplaceAll(tok, "_", "")
		if intRE.MatchString(tok) {
			return strconv.ParseInt(norm, 10, 64)
		}
		if radixRE.MatchString(tok) {
			return strconv.ParseInt(norm, 0, 64)
		}
		if floatRE.MatchString(tok) && strings.ContainsAny(tok, ".eE") {
			f, e := strconv.ParseFloat(norm, 64)
			if e == nil && !math.IsInf(f, 0) {
				return f, nil
			}
		}
		return nil, fmt.Errorf("unsupported or invalid scalar %q", tok)
	}
}
