package minimatch

import (
	"path"
	"strings"
)

type Options struct{ Dot, NoCase, MatchBase, NoNegate, NoComment bool }

func expand(s string, depth int) []string {
	if depth > 8 {
		return []string{s}
	}
	start := strings.IndexByte(s, '{')
	if start < 0 {
		return []string{s}
	}
	end := -1
	level := 0
	for i := start; i < len(s); i++ {
		if s[i] == '{' {
			level++
		}
		if s[i] == '}' {
			level--
			if level == 0 {
				end = i
				break
			}
		}
	}
	if end < 0 {
		return []string{s}
	}
	inner := s[start+1 : end]
	parts := []string{}
	mark := 0
	level = 0
	for i, c := range inner {
		if c == '{' {
			level++
		}
		if c == '}' {
			level--
		}
		if c == ',' && level == 0 {
			parts = append(parts, inner[mark:i])
			mark = i + 1
		}
	}
	parts = append(parts, inner[mark:])
	if len(parts) < 2 {
		return []string{s}
	}
	out := []string{}
	for _, part := range parts {
		out = append(out, expand(s[:start]+part+s[end+1:], depth+1)...)
		if len(out) > 128 {
			return []string{s}
		}
	}
	return out
}
func Match(value, pattern string, opts Options) bool {
	if len(value) > 4096 || len(pattern) > 1024 {
		return false
	}
	if !opts.NoComment && strings.HasPrefix(pattern, "#") {
		return false
	}
	neg := false
	if !opts.NoNegate {
		for strings.HasPrefix(pattern, "!") {
			neg = !neg
			pattern = pattern[1:]
		}
	}
	if opts.NoCase {
		value = strings.ToLower(value)
		pattern = strings.ToLower(pattern)
	}
	if opts.MatchBase && !strings.Contains(pattern, "/") {
		value = path.Base(value)
	}
	found := false
	for _, p := range expand(pattern, 0) {
		if matchSegments(strings.Split(value, "/"), strings.Split(p, "/"), opts.Dot) {
			found = true
			break
		}
	}
	return found != neg
}
func matchSegments(v, p []string, dot bool) bool {
	if len(v) > 128 || len(p) > 128 {
		return false
	}
	memo := map[[2]int]bool{}
	seen := map[[2]int]bool{}
	var f func(int, int) bool
	f = func(i, j int) bool {
		k := [2]int{i, j}
		if seen[k] {
			return memo[k]
		}
		seen[k] = true
		ok := false
		if j == len(p) {
			ok = i == len(v)
		} else if p[j] == "**" {
			ok = f(i, j+1)
			if !ok && i < len(v) && v[i] != "." && v[i] != ".." && (dot || !strings.HasPrefix(v[i], ".")) {
				ok = f(i+1, j)
			}
		} else if i < len(v) {
			if strings.HasPrefix(v[i], ".") && !strings.HasPrefix(p[j], ".") && !strings.HasPrefix(p[j], `\.`) && (!dot || v[i] == "." || v[i] == "..") {
				return false
			}
			q := strings.ReplaceAll(p[j], "[!", "[^")
			matched, err := path.Match(q, v[i])
			ok = err == nil && matched && f(i+1, j+1)
		}
		memo[k] = ok
		return ok
	}
	return f(0, 0)
}
func Filter(values []string, pattern string, opts Options) []string {
	out := make([]string, 0)
	for _, v := range values {
		if Match(v, pattern, opts) {
			out = append(out, v)
		}
	}
	return out
}
