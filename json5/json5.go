// Package json5 parses a useful, bounded subset of JSON5 configuration syntax.
package json5

import (
	"encoding/json"
	"fmt"
	"math"
	"math/big"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"
)

const MaxDepth = 256

type parser struct {
	s string
	i int
}

func (p *parser) err(s string) error { return fmt.Errorf("json5: %s at byte %d", s, p.i) }
func (p *parser) skip() error {
	for p.i < len(p.s) {
		r, n := utf8.DecodeRuneInString(p.s[p.i:])
		if unicode.IsSpace(r) || r == '\ufeff' {
			p.i += n
			continue
		}
		if strings.HasPrefix(p.s[p.i:], "//") {
			p.i += 2
			for p.i < len(p.s) {
				r, n = utf8.DecodeRuneInString(p.s[p.i:])
				if r == '\n' || r == '\r' || r == '\u2028' || r == '\u2029' {
					break
				}
				p.i += n
			}
			continue
		}
		if strings.HasPrefix(p.s[p.i:], "/*") {
			n := strings.Index(p.s[p.i+2:], "*/")
			if n < 0 {
				return p.err("unterminated comment")
			}
			p.i += 4 + n
			continue
		}
		break
	}
	return nil
}
func (p *parser) take(c byte) bool {
	if p.i < len(p.s) && p.s[p.i] == c {
		p.i++
		return true
	}
	return false
}
func idStart(r rune) bool { return unicode.IsLetter(r) || r == '_' || r == '$' }
func idNext(r rune) bool {
	return idStart(r) || unicode.IsDigit(r) || unicode.IsMark(r) || r == '\u200c' || r == '\u200d'
}
func (p *parser) identifier() (string, error) {
	start := p.i
	if start >= len(p.s) {
		return "", p.err("expected identifier")
	}
	r, n := utf8.DecodeRuneInString(p.s[p.i:])
	if !idStart(r) {
		return "", p.err("expected identifier")
	}
	p.i += n
	for p.i < len(p.s) {
		r, n = utf8.DecodeRuneInString(p.s[p.i:])
		if !idNext(r) {
			break
		}
		p.i += n
	}
	return p.s[start:p.i], nil
}
func (p *parser) hex(n int) (rune, error) {
	if p.i+n > len(p.s) {
		return 0, p.err("incomplete hex escape")
	}
	v, e := strconv.ParseUint(p.s[p.i:p.i+n], 16, 32)
	if e != nil {
		return 0, p.err("invalid hex escape")
	}
	p.i += n
	return rune(v), nil
}
func (p *parser) str() (string, error) {
	q := p.s[p.i]
	p.i++
	var b strings.Builder
	for p.i < len(p.s) {
		r, n := utf8.DecodeRuneInString(p.s[p.i:])
		p.i += n
		if r == rune(q) {
			return b.String(), nil
		}
		if r == '\r' || r == '\n' {
			return "", p.err("unescaped line terminator")
		}
		if r != '\\' {
			b.WriteRune(r)
			continue
		}
		if p.i == len(p.s) {
			return "", p.err("incomplete escape")
		}
		r, n = utf8.DecodeRuneInString(p.s[p.i:])
		p.i += n
		switch r {
		case '\r':
			p.take('\n')
			continue
		case '\n', '\u2028', '\u2029':
			continue
		case 'n':
			b.WriteByte('\n')
		case 'r':
			b.WriteByte('\r')
		case 't':
			b.WriteByte('\t')
		case 'b':
			b.WriteByte('\b')
		case 'f':
			b.WriteByte('\f')
		case 'v':
			b.WriteByte('\v')
		case '0':
			if p.i < len(p.s) && p.s[p.i] >= '0' && p.s[p.i] <= '9' {
				return "", p.err("octal escape")
			}
			b.WriteByte(0)
		case 'x', 'u':
			digits := 2
			if r == 'u' {
				digits = 4
			}
			v, e := p.hex(digits)
			if e != nil {
				return "", e
			}
			if utf16.IsSurrogate(v) && v < 0xdc00 && strings.HasPrefix(p.s[p.i:], "\\u") {
				save := p.i
				p.i += 2
				w, e := p.hex(4)
				if e == nil && w >= 0xdc00 && w <= 0xdfff {
					v = utf16.DecodeRune(v, w)
				} else {
					p.i = save
				}
			}
			b.WriteRune(v)
		default:
			if r >= '1' && r <= '9' {
				return "", p.err("invalid escape")
			}
			b.WriteRune(r)
		}
	}
	return "", p.err("unterminated string")
}

var numberRE = regexp.MustCompile(`^[+-]?(?:(?:0|[1-9][0-9]*)(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$`)
var hexRE = regexp.MustCompile(`^[+-]?0[xX][0-9a-fA-F]+$`)

func (p *parser) number() (any, error) {
	start := p.i
	for p.i < len(p.s) {
		c := p.s[p.i]
		if c >= '0' && c <= '9' || c >= 'a' && c <= 'f' || c >= 'A' && c <= 'F' || c == '+' || c == '-' || c == '.' || c == 'x' || c == 'X' {
			p.i++
		} else {
			break
		}
	}
	s := p.s[start:p.i]
	var f float64
	if hexRE.MatchString(s) {
		neg := strings.HasPrefix(s, "-")
		s = strings.TrimLeft(s, "+-")
		z, _ := new(big.Int).SetString(s[2:], 16)
		f, _ = new(big.Float).SetInt(z).Float64()
		if neg {
			f = -f
		}
	} else if numberRE.MatchString(s) {
		v, e := strconv.ParseFloat(s, 64)
		if e != nil {
			return nil, p.err("number out of range")
		}
		f = v
	} else {
		return nil, p.err("expected number")
	}
	if math.IsNaN(f) || math.IsInf(f, 0) {
		return nil, p.err("non-finite number")
	}
	return f, nil
}
func (p *parser) value(d int) (any, error) {
	if d > MaxDepth {
		return nil, p.err("nesting limit")
	}
	if e := p.skip(); e != nil {
		return nil, e
	}
	if p.i >= len(p.s) {
		return nil, p.err("expected value")
	}
	switch p.s[p.i] {
	case '"', '\'':
		return p.str()
	case '{':
		p.i++
		o := map[string]any{}
		if e := p.skip(); e != nil {
			return nil, e
		}
		if p.take('}') {
			return o, nil
		}
		for {
			if e := p.skip(); e != nil {
				return nil, e
			}
			if p.i >= len(p.s) {
				return nil, p.err("expected object key")
			}
			var k string
			var e error
			if p.s[p.i] == '"' || p.s[p.i] == '\'' {
				k, e = p.str()
			} else {
				k, e = p.identifier()
			}
			if e != nil {
				return nil, e
			}
			if e = p.skip(); e != nil {
				return nil, e
			}
			if !p.take(':') {
				return nil, p.err("expected colon")
			}
			v, e := p.value(d + 1)
			if e != nil {
				return nil, e
			}
			o[k] = v
			if e = p.skip(); e != nil {
				return nil, e
			}
			if p.take('}') {
				return o, nil
			}
			if !p.take(',') {
				return nil, p.err("expected comma")
			}
			if e = p.skip(); e != nil {
				return nil, e
			}
			if p.take('}') {
				return o, nil
			}
		}
	case '[':
		p.i++
		a := []any{}
		if e := p.skip(); e != nil {
			return nil, e
		}
		if p.take(']') {
			return a, nil
		}
		for {
			v, e := p.value(d + 1)
			if e != nil {
				return nil, e
			}
			a = append(a, v)
			if e = p.skip(); e != nil {
				return nil, e
			}
			if p.take(']') {
				return a, nil
			}
			if !p.take(',') {
				return nil, p.err("expected comma")
			}
			if e = p.skip(); e != nil {
				return nil, e
			}
			if p.take(']') {
				return a, nil
			}
		}
	case 't', 'f', 'n':
		k, e := p.identifier()
		if e != nil {
			return nil, e
		}
		switch k {
		case "true":
			return true, nil
		case "false":
			return false, nil
		case "null":
			return nil, nil
		}
		return nil, p.err("invalid literal")
	default:
		return p.number()
	}
}

// Parse returns a JSON-compatible Go tree, rejecting non-finite values and trailing tokens.
func Parse(s string) (any, error) {
	p := parser{s: s}
	v, e := p.value(0)
	if e != nil {
		return nil, e
	}
	if e = p.skip(); e != nil {
		return nil, e
	}
	if p.i != len(s) {
		return nil, p.err("trailing content")
	}
	return v, nil
}

// Unmarshal parses JSON5 and assigns the result to a standard JSON-compatible destination.
func Unmarshal(src []byte, dst any) error {
	v, e := Parse(string(src))
	if e != nil {
		return e
	}
	b, e := json.Marshal(v)
	if e != nil {
		return e
	}
	return json.Unmarshal(b, dst)
}

// Marshal emits strict JSON, a valid subset of JSON5.
func Marshal(v any) ([]byte, error) { return json.Marshal(v) }
