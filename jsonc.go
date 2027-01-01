// Package jsonc handles JSON documents with JavaScript-style comments.
package jsonc

import (
	"encoding/json"
	"errors"
	"strings"
)

type Options struct{ AllowTrailingComma bool }

func strip(s, fill string) (string, error) {
	var b strings.Builder
	quoted := false
	escaped := false
	for i := 0; i < len(s); {
		c := s[i]
		if quoted {
			b.WriteByte(c)
			i++
			if escaped {
				escaped = false
			} else if c == '\\' {
				escaped = true
			} else if c == '"' {
				quoted = false
			}
			continue
		}
		if c == '"' {
			quoted = true
			b.WriteByte(c)
			i++
			continue
		}
		if c == '/' && i+1 < len(s) && (s[i+1] == '/' || s[i+1] == '*') {
			block := s[i+1] == '*'
			end := len(s)
			if block {
				n := strings.Index(s[i+2:], "*/")
				if n < 0 {
					return "", errors.New("jsonc: unterminated block comment")
				}
				end = i + n + 4
			} else {
				if n := strings.IndexAny(s[i:], "\r\n"); n >= 0 {
					end = i + n
				}
			}
			for _, c := range []byte(s[i:end]) {
				if c == '\r' || c == '\n' {
					b.WriteByte(c)
				} else {
					b.WriteString(fill)
				}
			}
			i = end
			continue
		}
		b.WriteByte(c)
		i++
	}
	return b.String(), nil
}

// StripComments removes comments; if replacement is non-empty it is emitted once per comment byte.
func StripComments(s, replacement string) (string, error) { return strip(s, replacement) }
func noTrailing(s string) string {
	var b strings.Builder
	quoted := false
	escaped := false
	for i := 0; i < len(s); i++ {
		c := s[i]
		if quoted {
			b.WriteByte(c)
			if escaped {
				escaped = false
			} else if c == '\\' {
				escaped = true
			} else if c == '"' {
				quoted = false
			}
			continue
		}
		if c == '"' {
			quoted = true
			b.WriteByte(c)
			continue
		}
		if c == ',' {
			j := i + 1
			for j < len(s) && (s[j] == ' ' || s[j] == '\t' || s[j] == '\r' || s[j] == '\n') {
				j++
			}
			if j < len(s) && (s[j] == ']' || s[j] == '}') {
				b.WriteByte(' ')
				continue
			}
		}
		b.WriteByte(c)
	}
	return b.String()
}

// Parse removes comments and parses strict JSON with optional trailing commas.
func Parse(s string, o Options) (any, error) {
	t, e := strip(s, " ")
	if e != nil {
		return nil, e
	}
	if o.AllowTrailingComma {
		t = noTrailing(t)
	}
	var v any
	e = json.Unmarshal([]byte(t), &v)
	return v, e
}

// Unmarshal parses JSONC into a standard JSON-compatible Go destination.
func Unmarshal(s string, o Options, dst any) error {
	t, e := strip(s, " ")
	if e != nil {
		return e
	}
	if o.AllowTrailingComma {
		t = noTrailing(t)
	}
	return json.Unmarshal([]byte(t), dst)
}
