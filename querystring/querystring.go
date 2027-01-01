// Package querystring parses and serializes query-string's default and bracket forms.
package querystring

import (
	"fmt"
	"net/url"
	"sort"
	"strings"
	"unicode/utf8"
)

type Options struct {
	Brackets        bool
	SkipNull        bool
	SkipEmptyString bool
}

func decode(s string) (string, error) {
	v, e := url.QueryUnescape(s)
	if e != nil {
		return "", e
	}
	if !utf8.ValidString(v) {
		return "", fmt.Errorf("querystring: invalid UTF-8")
	}
	return v, nil
}
func encode(s string) string { return strings.ReplaceAll(url.QueryEscape(s), "+", "%20") }

// Parse accepts bare keys (nil), repeated keys (arrays) and bracket-array keys.
func Parse(s string, o Options) (map[string]any, error) {
	out := map[string]any{}
	s = strings.TrimLeft(strings.TrimSpace(s), "?#&")
	for _, part := range strings.Split(s, "&") {
		if part == "" {
			continue
		}
		k, v, has := strings.Cut(part, "=")
		key, e := decode(k)
		if e != nil {
			return nil, e
		}
		var val any
		if has {
			x, e := decode(v)
			if e != nil {
				return nil, e
			}
			val = x
		}
		array := o.Brackets && strings.HasSuffix(key, "[]")
		if array {
			key = key[:len(key)-2]
		}
		if array {
			if a, ok := out[key].([]any); ok {
				out[key] = append(a, val)
			} else if prev, ok := out[key]; ok {
				out[key] = []any{prev, val}
			} else {
				out[key] = []any{val}
			}
		} else if prev, ok := out[key]; ok {
			if a, yes := prev.([]any); yes {
				out[key] = append(a, val)
			} else {
				out[key] = []any{prev, val}
			}
		} else {
			out[key] = val
		}
	}
	return out, nil
}
func atom(x any) (string, error) {
	switch a := x.(type) {
	case string:
		if !utf8.ValidString(a) {
			return "", fmt.Errorf("querystring: invalid UTF-8")
		}
		return encode(a), nil
	case bool, int, int64, float64:
		return encode(fmt.Sprint(a)), nil
	default:
		return "", fmt.Errorf("querystring: unsupported scalar %T", x)
	}
}

// Stringify serializes a JSON-shaped scalar/array map in lexical key order.
func Stringify(m map[string]any, o Options) (string, error) {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	out := []string{}
	for _, key := range keys {
		v := m[key]
		k := encode(key)
		var vals []any
		if a, ok := v.([]any); ok {
			vals = a
			if o.Brackets {
				k += "[]"
			}
		} else if a, ok := v.([]string); ok {
			vals = make([]any, len(a))
			for i, x := range a {
				vals[i] = x
			}
			if o.Brackets {
				k += "[]"
			}
		} else {
			vals = []any{v}
		}
		for _, x := range vals {
			if x == nil {
				if !o.SkipNull {
					out = append(out, k)
				}
				continue
			}
			if s, ok := x.(string); ok && s == "" && o.SkipEmptyString {
				continue
			}
			a, e := atom(x)
			if e != nil {
				return "", e
			}
			out = append(out, k+"="+a)
		}
	}
	return strings.Join(out, "&"), nil
}
