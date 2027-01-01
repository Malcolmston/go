package ejs

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

var identifier = regexp.MustCompile(`^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$`)
var entities = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\"", "&#34;", "'", "&#39;")

func EscapeXML(s string) string { return entities.Replace(s) }
func lookup(data map[string]any, path string) (any, error) {
	if !identifier.MatchString(path) {
		return nil, fmt.Errorf("only identifier paths are supported")
	}
	var v any = data
	for i, p := range strings.Split(path, ".") {
		if p == "constructor" || p == "prototype" || p == "__proto__" {
			return nil, fmt.Errorf("unsafe identifier")
		}
		x, ok := v.(map[string]any)
		if !ok {
			return nil, fmt.Errorf("not a map")
		}
		v, ok = x[p]
		if !ok {
			if i == 0 {
				return nil, fmt.Errorf("unknown variable %s", p)
			}
			return nil, nil
		}
	}
	return v, nil
}
func str(v any) string {
	switch v := v.(type) {
	case nil:
		return ""
	case string:
		return v
	case []any:
		p := make([]string, len(v))
		for i, x := range v {
			p[i] = str(x)
		}
		return strings.Join(p, ",")
	case map[string]any:
		return "[object Object]"
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	default:
		return fmt.Sprint(v)
	}
}
func Render(template string, data map[string]any) (string, error) {
	if len(template) > 1_000_000 {
		return "", fmt.Errorf("template exceeds size limit")
	}
	var b strings.Builder
	for len(template) > 0 {
		i := strings.Index(template, "<%")
		if i < 0 {
			b.WriteString(template)
			break
		}
		b.WriteString(template[:i])
		template = template[i+2:]
		if strings.HasPrefix(template, "%") {
			b.WriteString("<%")
			template = template[1:]
			continue
		}
		if template == "" {
			return "", fmt.Errorf("unclosed tag")
		}
		j := strings.Index(template, "%>")
		if j < 0 {
			return "", fmt.Errorf("unclosed tag")
		}
		tag := template[:j]
		template = template[j+2:]
		if strings.HasSuffix(tag, "-") || strings.HasSuffix(tag, "_") {
			trim := tag[len(tag)-1]
			tag = tag[:len(tag)-1]
			if trim == '-' {
				if strings.HasPrefix(template, "\r\n") {
					template = template[2:]
				} else if strings.HasPrefix(template, "\n") {
					template = template[1:]
				}
			} else {
				template = strings.TrimLeft(template, " \t\r\n")
			}
		}
		if tag == "" {
			return "", fmt.Errorf("empty tag")
		}
		if tag[0] == '#' {
			continue
		}
		if tag[0] != '=' && tag[0] != '-' {
			return "", fmt.Errorf("executable tags and includes are unsupported")
		}
		v, e := lookup(data, strings.TrimSpace(tag[1:]))
		if e != nil {
			return "", e
		}
		s := str(v)
		if tag[0] == '=' {
			s = EscapeXML(s)
		}
		b.WriteString(s)
		if b.Len() > 4_000_000 {
			return "", fmt.Errorf("output exceeds size limit")
		}
	}
	if b.Len() > 4_000_000 {
		return "", fmt.Errorf("output exceeds size limit")
	}
	return strings.ReplaceAll(b.String(), "%%>", "%>"), nil
}
