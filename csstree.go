// Package csstree provides a scoped CSS stylesheet parser and compact generator.
package csstree

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"
)

type Declaration struct {
	Property  string `json:"property"`
	Value     string `json:"value"`
	Important bool   `json:"important"`
}
type Rule struct {
	Selector     string        `json:"selector"`
	Declarations []Declaration `json:"declarations"`
}

const MaxBytes = 1 << 20

// clean removes comments outside quoted strings, preserving token separation.
func clean(s string) (string, error) {
	if len(s) > MaxBytes {
		return "", fmt.Errorf("CSS too large")
	}
	var b strings.Builder
	var q byte
	for i := 0; i < len(s); i++ {
		c := s[i]
		if q != 0 {
			b.WriteByte(c)
			if c == '\\' && i+1 < len(s) {
				i++
				b.WriteByte(s[i])
			} else if c == q {
				q = 0
			}
			continue
		}
		if c == '\\' && i+1 < len(s) {
			b.WriteByte(c)
			i++
			b.WriteByte(s[i])
			continue
		}
		if c == '"' || c == '\'' {
			q = c
			b.WriteByte(c)
			continue
		}
		if c == '/' && i+1 < len(s) && s[i+1] == '*' {
			j := strings.Index(s[i+2:], "*/")
			if j < 0 {
				return "", fmt.Errorf("unclosed comment")
			}
			i += j + 3
			b.WriteByte(' ')
			continue
		}
		b.WriteByte(c)
	}
	if q != 0 {
		return "", fmt.Errorf("unclosed string")
	}
	return b.String(), nil
}

// split scans CSS-aware top-level delimiters, ignoring quoted and bracketed content.
func split(s string, delims string) (int, error) {
	var q byte
	stack := []byte{}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if c == '\\' {
			if i+1 < len(s) {
				i++
				continue
			}
			return -1, fmt.Errorf("dangling escape")
		}
		if q != 0 {
			if c == q {
				q = 0
			}
			continue
		}
		if c == '"' || c == '\'' {
			q = c
			continue
		}
		if len(stack) == 0 && strings.IndexByte(delims, c) >= 0 {
			return i, nil
		}
		switch c {
		case '(':
			stack = append(stack, ')')
		case '[':
			stack = append(stack, ']')
		case ')', ']':
			if len(stack) == 0 || stack[len(stack)-1] != c {
				return -1, fmt.Errorf("unbalanced CSS")
			}
			stack = stack[:len(stack)-1]
		}
	}
	if q != 0 || len(stack) != 0 {
		return -1, fmt.Errorf("unbalanced CSS")
	}
	return -1, nil
}
func compact(s string, selector bool) string {
	var b strings.Builder
	var q byte
	space := false
	prev := rune(0)
	punctuation := func(r rune) bool {
		if selector {
			return strings.ContainsRune(",>+~()", r)
		}
		return strings.ContainsRune(",()", r)
	}
	for _, r := range strings.TrimSpace(s) {
		if q != 0 {
			b.WriteRune(r)
			if r == rune(q) && prev != '\\' {
				q = 0
			}
			prev = r
			continue
		}
		if unicode.IsSpace(r) {
			space = true
			continue
		}
		if space && b.Len() > 0 && !punctuation(r) && !punctuation(prev) {
			b.WriteByte(' ')
		}
		space = false
		if r == '"' || r == '\'' {
			q = byte(r)
		}
		b.WriteRune(r)
		prev = r
	}
	return b.String()
}

// URL values containing no whitespace or URL-special token delimiters do not need quotes.
func compactURL(s string) string {
	if len(s) < 7 || !strings.EqualFold(s[:4], "url(") || s[len(s)-1] != ')' {
		return s
	}
	v := strings.TrimSpace(s[4 : len(s)-1])
	if len(v) < 2 || v[0] != '"' && v[0] != '\'' || v[len(v)-1] != v[0] {
		return s
	}
	u := v[1 : len(v)-1]
	if u == "" {
		return s
	}
	for _, r := range u {
		if unicode.IsSpace(r) || unicode.IsControl(r) || strings.ContainsRune("\\\"'()", r) {
			return s
		}
	}
	return "url(" + u + ")"
}
func validProperty(s string) bool {
	if s == "" || s == "--" || !utf8.ValidString(s) {
		return false
	}
	for i, r := range s {
		if !unicode.IsLetter(r) && r != '-' && r != '_' && !(i > 0 && unicode.IsDigit(r)) {
			return false
		}
	}
	return true
}
func declarations(s string) ([]Declaration, error) {
	out := []Declaration{}
	for strings.TrimSpace(s) != "" {
		i, e := split(s, ";{}")
		if e != nil {
			return nil, e
		}
		part := s
		if i >= 0 {
			if s[i] != ';' {
				return nil, fmt.Errorf("nested rule not supported")
			}
			part, s = s[:i], s[i+1:]
		} else {
			s = ""
		}
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		j, e := split(part, ":")
		if e != nil || j < 0 {
			return nil, fmt.Errorf("invalid declaration")
		}
		p := strings.TrimSpace(part[:j])
		v := strings.TrimSpace(part[j+1:])
		if !validProperty(p) || v == "" {
			return nil, fmt.Errorf("invalid declaration")
		}
		important := false
		if bang, e := split(v, "!"); e != nil {
			return nil, e
		} else if bang >= 0 {
			if strings.EqualFold(strings.TrimSpace(v[bang+1:]), "important") {
				important = true
				v = strings.TrimSpace(v[:bang])
			} else {
				return nil, fmt.Errorf("unsupported priority")
			}
		}
		if v == "" {
			return nil, fmt.Errorf("empty declaration")
		}
		out = append(out, Declaration{p, compactURL(compact(v, false)), important})
	}
	return out, nil
}
func ParseDeclarations(s string) ([]Declaration, error) {
	v, e := clean(s)
	if e != nil {
		return nil, e
	}
	return declarations(v)
}
func Parse(s string) ([]Rule, error) {
	s, e := clean(s)
	if e != nil {
		return nil, e
	}
	out := []Rule{}
	for strings.TrimSpace(s) != "" {
		s = strings.TrimSpace(s)
		if strings.HasPrefix(s, "@") {
			return nil, fmt.Errorf("at-rules not supported")
		}
		i, e := split(s, "{};")
		if e != nil || i <= 0 || s[i] != '{' {
			return nil, fmt.Errorf("expected rule")
		}
		sel := compact(s[:i], true)
		if sel == "" {
			return nil, fmt.Errorf("empty selector")
		}
		s = s[i+1:]
		j, e := split(s, "{}")
		if e != nil || j < 0 || s[j] != '}' {
			return nil, fmt.Errorf("expected closing brace")
		}
		d, e := declarations(s[:j])
		if e != nil {
			return nil, e
		}
		out = append(out, Rule{sel, d})
		s = s[j+1:]
	}
	return out, nil
}
func GenerateDeclarations(d []Declaration) string {
	var b strings.Builder
	for i, v := range d {
		if i > 0 {
			b.WriteByte(';')
		}
		b.WriteString(v.Property)
		b.WriteByte(':')
		b.WriteString(v.Value)
		if v.Important {
			b.WriteString("!important")
		}
	}
	return b.String()
}
func Generate(rules []Rule) string {
	var b strings.Builder
	for _, r := range rules {
		b.WriteString(r.Selector)
		b.WriteByte('{')
		b.WriteString(GenerateDeclarations(r.Declarations))
		b.WriteByte('}')
	}
	return b.String()
}
