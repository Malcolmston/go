// Package decamelize converts conventional identifiers to separated words.
package decamelize

import (
	"strings"
	"unicode"
)

type Options struct{ PreserveConsecutiveUppercase bool }

// Convert uses the standard underscore separator.
func Convert(s string, o Options) string { return WithSeparator(s, "_", o) }

// WithSeparator permits an explicit custom separator, including an empty separator.
func WithSeparator(s, separator string, o Options) string {
	r := []rune(s)
	if len(r) == 0 {
		return ""
	}
	type word struct {
		r          []rune
		acronymEnd bool
	}
	words := []word{}
	start := 0
	for i := 1; i < len(r); i++ {
		prev, c := r[i-1], r[i]
		next := rune(0)
		if i+1 < len(r) {
			next = r[i+1]
		}
		if (unicode.IsLower(prev) || unicode.IsDigit(prev)) && unicode.IsUpper(c) {
			words = append(words, word{r[start:i], false})
			start = i
			continue
		}
		if unicode.IsUpper(prev) && unicode.IsUpper(c) && unicode.IsLower(next) {
			words = append(words, word{r[start:i], true})
			start = i
		}
	}
	words = append(words, word{r[start:], false})
	var b strings.Builder
	for i, w := range words {
		if i > 0 {
			b.WriteString(separator)
		}
		for j := 0; j < len(w.r); {
			if o.PreserveConsecutiveUppercase && unicode.IsUpper(w.r[j]) {
				k := j + 1
				for k < len(w.r) && unicode.IsUpper(w.r[k]) {
					k++
				}
				if k-j >= 2 || (w.acronymEnd && k == len(w.r)) || len(r) == 1 {
					b.WriteString(string(w.r[j:k]))
					j = k
					continue
				}
			}
			b.WriteRune(unicode.ToLower(w.r[j]))
			j++
		}
	}
	return b.String()
}
