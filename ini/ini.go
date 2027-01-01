// Package ini implements the normal text INI configuration dialect.
package ini

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

func safeKey(k string) bool {
	return k != "" && k != "__proto__" && k != "prototype" && k != "constructor"
}
func splitSection(s string) []string {
	var b strings.Builder
	out := []string{}
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+1 < len(s) && s[i+1] == '.' {
			b.WriteByte('.')
			i++
			continue
		}
		if s[i] == '.' {
			out = append(out, b.String())
			b.Reset()
		} else {
			b.WriteByte(s[i])
		}
	}
	return append(out, b.String())
}
func unquote(s string) any {
	s = strings.TrimSpace(s)
	if len(s) >= 2 && ((s[0] == '"' && s[len(s)-1] == '"') || (s[0] == '\'' && s[len(s)-1] == '\'')) {
		if s[0] == '"' {
			var val string
			if json.Unmarshal([]byte(s), &val) == nil {
				return val
			}
		}
		return s[1 : len(s)-1]
	}
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+1 < len(s) && (s[i+1] == ';' || s[i+1] == '#' || s[i+1] == '\\') {
			i++
			b.WriteByte(s[i])
			continue
		}
		if s[i] == ';' || s[i] == '#' {
			break
		}
		b.WriteByte(s[i])
	}
	v := strings.TrimSpace(b.String())
	switch v {
	case "true":
		return true
	case "false":
		return false
	case "null":
		return nil
	}
	return v
}

// Parse parses an INI document. Dangerous prototype-like names are ignored.
func Parse(text string) map[string]any {
	root := make(map[string]any)
	current := root
	for _, line := range strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, ";") || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "[") && strings.HasSuffix(line, "]") {
			current = root
			for _, part := range splitSection(line[1 : len(line)-1]) {
				if !safeKey(part) {
					current = nil
					break
				}
				if n, ok := current[part].(map[string]any); ok {
					current = n
				} else {
					n := make(map[string]any)
					current[part] = n
					current = n
				}
			}
			continue
		}
		if current == nil {
			continue
		}
		k, v, has := strings.Cut(line, "=")
		k = strings.TrimSpace(k)
		array := strings.HasSuffix(k, "[]")
		if array {
			k = strings.TrimSpace(k[:len(k)-2])
		}
		u, ok := unquote(k).(string)
		if !ok || !safeKey(u) {
			continue
		}
		k = u
		var value any = true
		if has {
			value = unquote(v)
		}
		if array {
			if a, ok := current[k].([]any); ok {
				current[k] = append(a, value)
			} else if prev, ok := current[k]; ok {
				current[k] = []any{prev, value}
			} else {
				current[k] = []any{value}
			}
		} else {
			current[k] = value
		}
	}
	return root
}
func quote(v any) string {
	switch x := v.(type) {
	case string:
		if x != strings.TrimSpace(x) || strings.ContainsAny(x, "\r\n=") || strings.HasPrefix(x, "[") || (len(x) >= 2 && ((x[0] == '"' && x[len(x)-1] == '"') || (x[0] == '\'' && x[len(x)-1] == '\''))) {
			b, _ := json.Marshal(x)
			return string(b)
		}
		return strings.NewReplacer(";", `\;`, "#", `\#`).Replace(x)
	case bool:
		if x {
			return "true"
		}
		return "false"
	case nil:
		return "null"
	default:
		return fmt.Sprint(v)
	}
}
func escSection(k string) string { return strings.ReplaceAll(k, ".", "\\.") }
func keys(m map[string]any) []string {
	a := make([]string, 0, len(m))
	for k := range m {
		if safeKey(k) {
			a = append(a, k)
		}
	}
	sort.Strings(a)
	return a
}

// Stringify emits a deterministic INI document for JSON-shaped maps.
func Stringify(m map[string]any) string {
	var b strings.Builder
	var emit func(map[string]any, string)
	emit = func(obj map[string]any, section string) {
		hasScalar := false
		for _, k := range keys(obj) {
			if _, ok := obj[k].(map[string]any); !ok {
				hasScalar = true
			}
		}
		if section != "" && hasScalar {
			if b.Len() != 0 {
				b.WriteByte('\n')
			}
			fmt.Fprintln(&b, "["+section+"]")
		}
		for _, k := range keys(obj) {
			v := obj[k]
			switch a := v.(type) {
			case map[string]any:
				continue
			case []any:
				for _, x := range a {
					fmt.Fprintf(&b, "%s[]=%s\n", quote(k), quote(x))
				}
			default:
				fmt.Fprintf(&b, "%s=%s\n", quote(k), quote(v))
			}
		}
		for _, k := range keys(obj) {
			if sub, ok := obj[k].(map[string]any); ok {
				p := escSection(k)
				if section != "" {
					p = section + "." + p
				}
				emit(sub, p)
			}
		}
	}
	emit(m, "")
	return b.String()
}
