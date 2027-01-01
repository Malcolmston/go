package micromatch

import (
	"github.com/malcolmston/minimatch"
	"strings"
)

type Options struct{ Dot, NoCase, MatchBase bool }

func matchRaw(v, p string, o Options) bool {
	return minimatch.Match(v, p, minimatch.Options{Dot: o.Dot, NoCase: o.NoCase, MatchBase: o.MatchBase, NoNegate: true, NoComment: true})
}
func IsMatch(v string, patterns []string, o Options) bool {
	return len(Match([]string{v}, patterns, o)) > 0
}
func Match(values, patterns []string, o Options) []string {
	out := make([]string, 0)
	seen := map[string]bool{}
	for _, v := range values {
		included := false
		positive := false
		for _, p := range patterns {
			if !strings.HasPrefix(p, "!") {
				positive = true
				break
			}
		}
		if !positive && len(patterns) > 0 {
			included = true
		}
		for _, p := range patterns {
			neg := strings.HasPrefix(p, "!")
			if neg {
				p = p[1:]
			}
			if matchRaw(v, p, o) {
				included = !neg
			}
		}
		if included && !seen[v] {
			out = append(out, v)
			seen[v] = true
		}
	}
	return out
}
func Not(values, patterns []string, o Options) []string {
	matched := map[string]bool{}
	for _, v := range Match(values, patterns, o) {
		matched[v] = true
	}
	out := make([]string, 0)
	seen := map[string]bool{}
	for _, v := range values {
		if !matched[v] && !seen[v] {
			out = append(out, v)
			seen[v] = true
		}
	}
	return out
}
func Some(values, patterns []string, o Options) bool { return len(Match(values, patterns, o)) > 0 }
func Every(values, patterns []string, o Options) bool {
	for _, v := range values {
		if !IsMatch(v, patterns, o) {
			return false
		}
	}
	return true
}
