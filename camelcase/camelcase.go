// Package camelcase implements conventional identifier conversion.
package camelcase

import (
	"strings"
	"unicode"
)

type Options struct {
	PascalCase                   bool
	PreserveConsecutiveUppercase bool
}

func separator(r rune) bool { return unicode.IsSpace(r) || r == '_' || r == '-' || r == '.' }

type token struct{ r []rune }

func words(s string) []token {
	r := []rune(strings.TrimSpace(s))
	out := []token{}
	start := -1
	emit := func(end int) {
		if start >= 0 && end > start {
			out = append(out, token{r[start:end]})
		}
		start = -1
	}
	for i, x := range r {
		if separator(x) {
			emit(i)
			continue
		}
		if start < 0 {
			start = i
			continue
		}
		prev := r[i-1]
		next := rune(0)
		if i+1 < len(r) {
			next = r[i+1]
		}
		split := unicode.IsLower(prev) && unicode.IsUpper(x)
		if unicode.IsUpper(prev) && unicode.IsUpper(x) && unicode.IsLower(next) && i-start >= 2 {
			split = true
		}
		// Numeric runs followed by a new word are identifier boundaries. A single
		// letter immediately before a separator remains attached to its number.
		if unicode.IsDigit(prev) && (unicode.IsLower(x) && (i+1 == len(r) || unicode.IsLower(next)) || unicode.IsUpper(x) && (i+1 == len(r) || unicode.IsLower(next) || unicode.IsUpper(next))) {
			if !(unicode.IsUpper(x) && unicode.IsUpper(next) && i+2 < len(r) && unicode.IsLower(r[i+2])) {
				split = true
			}
		}
		if split {
			emit(i)
			start = i
		}
	}
	emit(len(r))
	return out
}
func convert(s string, o Options) string {
	parts := words(s)
	var b strings.Builder
	for i, t := range parts {
		r := append([]rune(nil), t.r...)
		for j := 0; j < len(r); {
			if o.PreserveConsecutiveUppercase && unicode.IsUpper(r[j]) {
				k := j + 1
				for k < len(r) && unicode.IsUpper(r[k]) {
					k++
				}
				if k-j >= 2 {
					if j == 0 && i == 0 && !o.PascalCase && k < len(r) && unicode.IsLower(r[k]) && k-j == 2 {
						r[j] = unicode.ToLower(r[j])
					}
					j = k
					continue
				}
			}
			r[j] = unicode.ToLower(r[j])
			j++
		}
		if (i > 0 || o.PascalCase) && len(r) > 0 {
			r[0] = unicode.ToUpper(r[0])
		}
		b.WriteString(string(r))
	}
	return b.String()
}

// Convert produces camelCase by default. PascalCase and preserving acronyms are optional.
func Convert(s string, o Options) string { return convert(s, o) }

// Join treats multiple strings as separated identifier words.
func Join(parts []string, o Options) string { return convert(strings.Join(parts, " "), o) }
