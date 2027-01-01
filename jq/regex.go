package jq

import (
	"regexp"
	"strings"
	"sync"
	"unicode/utf8"
)

// Regular expression support is provided by the standard library's regexp
// package, which implements RE2. RE2 guarantees linear-time matching but, unlike
// the Oniguruma engine jq links against, it does not support backreferences
// (\1) or lookaround assertions ((?=...), (?!...), (?<=...), (?<!...)).
// Programs using those constructs fail to compile with a runtime error instead
// of matching. This is a deliberate, documented parity gap.

type regexKey struct {
	expr  string
	flags string
}

var (
	regexMu    sync.Mutex
	regexCache = map[regexKey]*regexp.Regexp{}
)

// regexFlags is the decoded form of jq's flag string.
type regexFlags struct {
	global       bool
	ignoreEmpty  bool
	caseInsens   bool
	extended     bool
	dotMatchesNL bool
}

func parseRegexFlags(flags any) (regexFlags, error) {
	var f regexFlags
	if flags == nil {
		return f, nil
	}
	s, ok := flags.(string)
	if !ok {
		return f, typeErrf("%s is not a string", describe(flags))
	}
	for _, c := range s {
		switch c {
		case 'g':
			f.global = true
		case 'n':
			f.ignoreEmpty = true
		case 'i':
			f.caseInsens = true
		case 'x':
			f.extended = true
		case 'm', 'p':
			f.dotMatchesNL = true
		case 's', 'l':
			// "s" (single-line) is regexp's default behaviour and "l" (longest
			// match) is implied by RE2's leftmost-longest semantics for the
			// cases where it matters.
		default:
			return f, errf("%s is not a valid modifier string", s)
		}
	}
	return f, nil
}

// compileRegex builds a Go regexp from a jq pattern and flag string.
func compileRegex(expr string, f regexFlags) (*regexp.Regexp, error) {
	src := expr
	if f.extended {
		src = stripExtended(src)
	}
	var prefix string
	if f.caseInsens {
		prefix += "i"
	}
	if f.dotMatchesNL {
		prefix += "s"
	}
	if prefix != "" {
		src = "(?" + prefix + ")" + src
	}
	key := regexKey{expr: src}
	regexMu.Lock()
	re, ok := regexCache[key]
	regexMu.Unlock()
	if ok {
		return re, nil
	}
	re, err := regexp.Compile(src)
	if err != nil {
		return nil, errf("%s (while regex-compiling %s)", err.Error(), expr)
	}
	regexMu.Lock()
	regexCache[key] = re
	regexMu.Unlock()
	return re, nil
}

// stripExtended removes unescaped whitespace and # comments, approximating
// Oniguruma's extended mode.
func stripExtended(s string) string {
	var b strings.Builder
	inClass := false
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case c == '\\' && i+1 < len(s):
			b.WriteByte(c)
			b.WriteByte(s[i+1])
			i++
		case c == '[':
			inClass = true
			b.WriteByte(c)
		case c == ']':
			inClass = false
			b.WriteByte(c)
		case !inClass && (c == ' ' || c == '\t' || c == '\n' || c == '\r'):
		case !inClass && c == '#':
			for i < len(s) && s[i] != '\n' {
				i++
			}
		default:
			b.WriteByte(c)
		}
	}
	return b.String()
}

// runeOffset converts a byte offset in s to a codepoint offset, which is what
// jq's match objects report.
func runeOffset(s string, b int) float64 {
	if b < 0 {
		return -1
	}
	if b > len(s) {
		b = len(s)
	}
	return float64(utf8.RuneCountInString(s[:b]))
}

// matchAll runs re against s and returns jq match objects.
func matchAll(re *regexp.Regexp, s string, f regexFlags) []any {
	n := 1
	if f.global {
		n = -1
	}
	all := re.FindAllStringSubmatchIndex(s, n)
	names := re.SubexpNames()
	out := []any{}
	for _, m := range all {
		if f.ignoreEmpty && m[0] == m[1] {
			continue
		}
		out = append(out, matchObject(s, m, names))
	}
	return out
}

func matchObject(s string, m []int, names []string) map[string]any {
	captures := []any{}
	for i := 1; i*2 < len(m); i++ {
		st, en := m[i*2], m[i*2+1]
		c := map[string]any{}
		if st < 0 {
			c["offset"] = float64(-1)
			c["length"] = float64(0)
			c["string"] = nil
		} else {
			c["offset"] = runeOffset(s, st)
			c["length"] = runeOffset(s, en) - runeOffset(s, st)
			c["string"] = s[st:en]
		}
		if i < len(names) && names[i] != "" {
			c["name"] = names[i]
		} else {
			c["name"] = nil
		}
		captures = append(captures, c)
	}
	return map[string]any{
		"offset":   runeOffset(s, m[0]),
		"length":   runeOffset(s, m[1]) - runeOffset(s, m[0]),
		"string":   s[m[0]:m[1]],
		"captures": captures,
	}
}

// captureObject builds the object of named captures that sub/gsub bind as "."
// while evaluating their replacement filter.
func captureObject(m map[string]any) map[string]any {
	out := map[string]any{}
	caps, _ := m["captures"].([]any)
	for _, c := range caps {
		cm, ok := c.(map[string]any)
		if !ok {
			continue
		}
		if name, ok := cm["name"].(string); ok {
			out[name] = cm["string"]
		}
	}
	return out
}
