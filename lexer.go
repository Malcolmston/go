package jq

import (
	"strconv"
	"strings"
	"unicode/utf16"
	"unicode/utf8"
)

type tokKind int

const (
	tEOF tokKind = iota
	tIdent
	tField  // .name
	tVar    // $name
	tNum    // numeric literal
	tString // string literal, possibly interpolated
	tFormat // @name
	tOp     // punctuation and operators
)

// rawPart is one piece of a string literal: either literal text or the source
// text of an interpolation.
type rawPart struct {
	lit    string
	interp string
	off    int
	isExpr bool
}

type token struct {
	kind  tokKind
	text  string
	num   float64
	parts []rawPart
	off   int
}

type lexer struct {
	src  string
	pos  int
	base int // byte offset of src within the outermost program
	toks []token
}

func isIdentStart(c byte) bool {
	return c == '_' || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
}

func isIdentChar(c byte) bool { return isIdentStart(c) || (c >= '0' && c <= '9') }

// multi-character operators, longest first.
var operators = []string{
	"?//", "|=", "+=", "-=", "*=", "/=", "%=", "//=", "==", "!=", "<=", ">=", "//",
	"..", "|", ",", ":", ";", "(", ")", "[", "]", "{", "}", "=", "<", ">",
	"+", "-", "*", "/", "%", "?", ".",
}

func init() {
	// "//=" must be tried before "//" and "/".
	sortOps()
}

func sortOps() {
	for i := 0; i < len(operators); i++ {
		for j := i + 1; j < len(operators); j++ {
			if len(operators[j]) > len(operators[i]) {
				operators[i], operators[j] = operators[j], operators[i]
			}
		}
	}
}

func (l *lexer) errorAt(off int, msg string) *CompileError {
	return &CompileError{Offset: l.base + off, Msg: msg}
}

func (l *lexer) run() error {
	for {
		l.skipSpace()
		if l.pos >= len(l.src) {
			l.toks = append(l.toks, token{kind: tEOF, off: l.pos})
			return nil
		}
		start := l.pos
		c := l.src[l.pos]
		switch {
		case c == '"':
			parts, end, err := scanString(l.src, l.pos, l.base)
			if err != nil {
				return err
			}
			l.pos = end
			l.toks = append(l.toks, token{kind: tString, parts: parts, off: start})
		case c == '$':
			l.pos++
			if l.pos < len(l.src) && l.src[l.pos] == '_' && strings.HasPrefix(l.src[l.pos:], "__loc__") {
				l.pos += len("__loc__")
				l.toks = append(l.toks, token{kind: tVar, text: "__loc__", off: start})
				continue
			}
			name := l.scanIdent()
			if name == "" {
				return l.errorAt(start, "expected a variable name after '$'")
			}
			l.toks = append(l.toks, token{kind: tVar, text: name, off: start})
		case c == '@':
			l.pos++
			name := l.scanIdent()
			if name == "" {
				return l.errorAt(start, "expected a format name after '@'")
			}
			l.toks = append(l.toks, token{kind: tFormat, text: "@" + name, off: start})
		case isIdentStart(c):
			name := l.scanIdent()
			for strings.HasPrefix(l.src[l.pos:], "::") && l.pos+2 < len(l.src) && isIdentStart(l.src[l.pos+2]) {
				l.pos += 2
				name += "::" + l.scanIdent()
			}
			l.toks = append(l.toks, token{kind: tIdent, text: name, off: start})
		case c >= '0' && c <= '9':
			n, err := l.scanNumber()
			if err != nil {
				return err
			}
			l.toks = append(l.toks, token{kind: tNum, num: n, off: start})
		case c == '.' && l.pos+1 < len(l.src) && isIdentStart(l.src[l.pos+1]):
			l.pos++
			name := l.scanIdent()
			l.toks = append(l.toks, token{kind: tField, text: name, off: start})
		case c == '.' && l.pos+1 < len(l.src) && l.src[l.pos+1] >= '0' && l.src[l.pos+1] <= '9':
			n, err := l.scanNumber()
			if err != nil {
				return err
			}
			l.toks = append(l.toks, token{kind: tNum, num: n, off: start})
		default:
			op := ""
			for _, o := range operators {
				if strings.HasPrefix(l.src[l.pos:], o) {
					op = o
					break
				}
			}
			if op == "" {
				return l.errorAt(start, "unexpected character "+strconv.QuoteRune(rune(c)))
			}
			l.pos += len(op)
			l.toks = append(l.toks, token{kind: tOp, text: op, off: start})
		}
	}
}

func (l *lexer) skipSpace() {
	for l.pos < len(l.src) {
		c := l.src[l.pos]
		if c == ' ' || c == '\t' || c == '\n' || c == '\r' {
			l.pos++
			continue
		}
		if c == '#' {
			for l.pos < len(l.src) && l.src[l.pos] != '\n' {
				// A backslash escape inside a comment hides the next byte,
				// matching jq 1.7's comment lexing.
				if l.src[l.pos] == '\\' && l.pos+1 < len(l.src) && (l.src[l.pos+1] == '\n' || l.src[l.pos+1] == '\r') {
					l.pos++
				}
				l.pos++
			}
			continue
		}
		return
	}
}

func (l *lexer) scanIdent() string {
	start := l.pos
	for l.pos < len(l.src) && isIdentChar(l.src[l.pos]) {
		l.pos++
	}
	return l.src[start:l.pos]
}

func (l *lexer) scanNumber() (float64, error) {
	start := l.pos
	for l.pos < len(l.src) {
		c := l.src[l.pos]
		if (c >= '0' && c <= '9') || c == '.' {
			l.pos++
			continue
		}
		if c == 'e' || c == 'E' {
			next := l.pos + 1
			if next < len(l.src) && (l.src[next] == '+' || l.src[next] == '-') {
				next++
			}
			if next < len(l.src) && l.src[next] >= '0' && l.src[next] <= '9' {
				l.pos = next
				continue
			}
		}
		break
	}
	f, err := strconv.ParseFloat(l.src[start:l.pos], 64)
	if err != nil {
		// Literals that overflow or underflow a float64 clamp to infinity or
		// zero rather than failing to compile, as in jq.
		if ne, ok := err.(*strconv.NumError); ok && ne.Err == strconv.ErrRange {
			return f, nil
		}
		return 0, l.errorAt(start, "invalid number literal "+strconv.Quote(l.src[start:l.pos]))
	}
	return f, nil
}

// scanString scans a double-quoted string literal beginning at src[i] and
// returns its parts, the offset just past the closing quote, and any error.
// Interpolations are captured as raw source so the parser can compile them
// recursively.
func scanString(src string, i int, base int) ([]rawPart, int, error) {
	var parts []rawPart
	var lit strings.Builder
	i++ // opening quote
	flush := func() {
		if lit.Len() > 0 {
			parts = append(parts, rawPart{lit: lit.String()})
			lit.Reset()
		}
	}
	for {
		if i >= len(src) {
			return nil, 0, &CompileError{Offset: base + i, Msg: "unterminated string literal"}
		}
		c := src[i]
		switch c {
		case '"':
			flush()
			if parts == nil {
				parts = []rawPart{{lit: ""}}
			}
			return parts, i + 1, nil
		case '\\':
			if i+1 >= len(src) {
				return nil, 0, &CompileError{Offset: base + i, Msg: "unterminated escape sequence"}
			}
			e := src[i+1]
			switch e {
			case '"':
				lit.WriteByte('"')
				i += 2
			case '\\':
				lit.WriteByte('\\')
				i += 2
			case '/':
				lit.WriteByte('/')
				i += 2
			case 'b':
				lit.WriteByte('\b')
				i += 2
			case 'f':
				lit.WriteByte('\f')
				i += 2
			case 'n':
				lit.WriteByte('\n')
				i += 2
			case 'r':
				lit.WriteByte('\r')
				i += 2
			case 't':
				lit.WriteByte('\t')
				i += 2
			case 'u':
				if i+6 > len(src) {
					return nil, 0, &CompileError{Offset: base + i, Msg: "truncated \\u escape"}
				}
				n, err := strconv.ParseUint(src[i+2:i+6], 16, 32)
				if err != nil {
					return nil, 0, &CompileError{Offset: base + i, Msg: "invalid \\u escape"}
				}
				i += 6
				r := rune(n)
				if utf16.IsSurrogate(r) && i+6 <= len(src) && src[i] == '\\' && src[i+1] == 'u' {
					if n2, err := strconv.ParseUint(src[i+2:i+6], 16, 32); err == nil {
						if dec := utf16.DecodeRune(r, rune(n2)); dec != utf8.RuneError {
							r = dec
							i += 6
						}
					}
				}
				if utf16.IsSurrogate(r) {
					r = utf8.RuneError
				}
				lit.WriteRune(r)
			case '(':
				flush()
				end, err := scanInterp(src, i+2, base)
				if err != nil {
					return nil, 0, err
				}
				parts = append(parts, rawPart{interp: src[i+2 : end], off: base + i + 2, isExpr: true})
				i = end + 1
			default:
				return nil, 0, &CompileError{Offset: base + i, Msg: "invalid escape sequence \\" + string(e)}
			}
		default:
			lit.WriteByte(c)
			i++
		}
	}
}

// scanInterp finds the index of the ')' closing an interpolation that starts at
// src[i], accounting for nested parentheses and nested string literals.
func scanInterp(src string, i int, base int) (int, error) {
	depth := 0
	for i < len(src) {
		switch src[i] {
		case '(':
			depth++
			i++
		case ')':
			if depth == 0 {
				return i, nil
			}
			depth--
			i++
		case '"':
			_, end, err := scanString(src, i, base)
			if err != nil {
				return 0, err
			}
			i = end
		case '#':
			for i < len(src) && src[i] != '\n' {
				i++
			}
		default:
			i++
		}
	}
	return 0, &CompileError{Offset: base + i, Msg: "unterminated string interpolation"}
}
