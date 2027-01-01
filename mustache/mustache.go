package mustache

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

type node struct {
	text, key string
	kind      byte
	children  []node
}

var pathPattern = regexp.MustCompile(`^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$`)
var standalone = regexp.MustCompile(`(?m)^[ \t]*({{[#!^/][^}\r\n]*}})[ \t]*(?:\r?\n|$)`)

func safe(s string) bool {
	if s == "." {
		return true
	}
	if !pathPattern.MatchString(s) {
		return false
	}
	for _, k := range strings.Split(s, ".") {
		if k == "__proto__" || k == "prototype" || k == "constructor" {
			return false
		}
	}
	return true
}
func parse(t string, pos *int, end string, depth int) ([]node, error) {
	if depth > 64 {
		return nil, fmt.Errorf("section nesting exceeds 64")
	}
	var out []node
	for *pos < len(t) {
		start := strings.Index(t[*pos:], "{{")
		if start < 0 {
			out = append(out, node{kind: 't', text: t[*pos:]})
			*pos = len(t)
			break
		}
		if start > 0 {
			out = append(out, node{kind: 't', text: t[*pos : *pos+start]})
		}
		*pos += start + 2
		triple := strings.HasPrefix(t[*pos:], "{")
		term := "}}"
		if triple {
			*pos++
			term = "}}}"
		}
		stop := strings.Index(t[*pos:], term)
		if stop < 0 {
			return nil, fmt.Errorf("unclosed tag")
		}
		tag := strings.TrimSpace(t[*pos : *pos+stop])
		*pos += stop + len(term)
		if tag == "" {
			return nil, fmt.Errorf("empty tag")
		}
		kind := byte('v')
		key := tag
		if triple {
			kind = '&'
		} else if strings.ContainsRune("#^/!&>=<", rune(tag[0])) {
			kind = tag[0]
			key = strings.TrimSpace(tag[1:])
		}
		if kind == '!' {
			continue
		}
		if !safe(key) {
			return nil, fmt.Errorf("unsupported path %q", key)
		}
		switch kind {
		case '/':
			if end == key {
				return out, nil
			}
			return nil, fmt.Errorf("unexpected closing section %s", key)
		case '#', '^':
			ch, err := parse(t, pos, key, depth+1)
			if err != nil {
				return nil, err
			}
			out = append(out, node{kind: kind, key: key, children: ch})
		case 'v', '&':
			out = append(out, node{kind: kind, key: key})
		default:
			return nil, fmt.Errorf("unsupported tag")
		}
	}
	if end != "" {
		return nil, fmt.Errorf("unclosed section %s", end)
	}
	return out, nil
}
func property(v any, k string) (any, bool) {
	switch v := v.(type) {
	case map[string]any:
		w, ok := v[k]
		return w, ok
	case []any:
		if k == "length" {
			return len(v), true
		}
		i, e := strconv.Atoi(k)
		if e == nil && i >= 0 && i < len(v) {
			return v[i], true
		}
	}
	return nil, false
}
func lookup(stack []any, key string) any {
	if key == "." {
		return stack[len(stack)-1]
	}
	parts := strings.Split(key, ".")
	for i := len(stack) - 1; i >= 0; i-- {
		v, ok := property(stack[i], parts[0])
		if !ok {
			continue
		}
		for _, p := range parts[1:] {
			v, ok = property(v, p)
			if !ok {
				break
			}
		}
		if ok {
			return v
		}
	}
	return nil
}
func truth(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case bool:
		return x
	case string:
		return x != ""
	case int:
		return x != 0
	case float64:
		return x != 0
	case json.Number:
		return x != "0"
	case []any:
		return len(x) > 0
	}
	return true
}
func str(v any) string {
	switch x := v.(type) {
	case nil:
		return ""
	case string:
		return x
	case []any:
		parts := make([]string, len(x))
		for i, y := range x {
			parts[i] = str(y)
		}
		return strings.Join(parts, ",")
	case map[string]any:
		return "[object Object]"
	default:
		return fmt.Sprint(x)
	}
}

var escaping = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\"", "&quot;", "'", "&#39;", "/", "&#x2F;", "=", "&#x3D;", "`", "&#x60;")

func Escape(s string) string { return escaping.Replace(s) }
func render(out *strings.Builder, nodes []node, ctx []any) error {
	for _, n := range nodes {
		v := lookup(ctx, n.key)
		switch n.kind {
		case 't':
			out.WriteString(n.text)
		case 'v':
			out.WriteString(Escape(str(v)))
		case '&':
			out.WriteString(str(v))
		case '^':
			if !truth(v) {
				if err := render(out, n.children, ctx); err != nil {
					return err
				}
			}
		case '#':
			if !truth(v) {
				continue
			}
			switch x := v.(type) {
			case []any:
				for _, item := range x {
					if err := render(out, n.children, append(ctx, item)); err != nil {
						return err
					}
				}
			case bool:
				if err := render(out, n.children, ctx); err != nil {
					return err
				}
			default:
				if err := render(out, n.children, append(ctx, x)); err != nil {
					return err
				}
			}
		}
		if out.Len() > 4_000_000 {
			return fmt.Errorf("rendered output exceeds size limit")
		}
	}
	return nil
}
func Render(template string, data map[string]any) (string, error) {
	if len(template) > 1_000_000 {
		return "", fmt.Errorf("template exceeds size limit")
	}
	template = standalone.ReplaceAllString(template, "$1")
	i := 0
	nodes, err := parse(template, &i, "", 0)
	if err != nil {
		return "", err
	}
	var out strings.Builder
	err = render(&out, nodes, []any{data})
	if err != nil {
		return "", err
	}
	return out.String(), nil
}
