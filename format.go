package jq

import (
	"encoding/base64"
	"strings"
)

// applyFormat implements jq's @format strings. An empty name means @text, the
// implicit format of an ordinary interpolated string.
func applyFormat(name string, v any) (string, error) {
	switch name {
	case "", "@text":
		return toString(v), nil
	case "@json":
		b, err := Marshal(v)
		if err != nil {
			return "", errf("%s", err.Error())
		}
		return string(b), nil
	case "@base64":
		return base64.StdEncoding.EncodeToString([]byte(toString(v))), nil
	case "@base64d":
		s := toString(v)
		// jq tolerates missing padding.
		if n := len(s) % 4; n != 0 {
			s += strings.Repeat("=", 4-n)
		}
		b, err := base64.StdEncoding.DecodeString(s)
		if err != nil {
			return "", errf("%s is not valid base64 data", describe(v))
		}
		return string(b), nil
	case "@uri":
		return uriEscape(toString(v)), nil
	case "@html":
		return htmlEscape(toString(v)), nil
	case "@csv":
		return csvFormat(v)
	case "@tsv":
		return tsvFormat(v)
	case "@sh":
		return shFormat(v)
	}
	return "", errf("%s is not a valid format", name)
}

func uriEscape(s string) string {
	const hex = "0123456789ABCDEF"
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') ||
			c == '-' || c == '_' || c == '.' || c == '~' {
			b.WriteByte(c)
			continue
		}
		b.WriteByte('%')
		b.WriteByte(hex[c>>4])
		b.WriteByte(hex[c&0xf])
	}
	return b.String()
}

func htmlEscape(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch r {
		case '&':
			b.WriteString("&amp;")
		case '<':
			b.WriteString("&lt;")
		case '>':
			b.WriteString("&gt;")
		case '\'':
			b.WriteString("&#39;")
		case '"':
			b.WriteString("&quot;")
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

func csvFormat(v any) (string, error) {
	arr, ok := v.([]any)
	if !ok {
		return "", typeErrf("%s cannot be csv-formatted, only an array can be", describe(v))
	}
	var b strings.Builder
	for i, el := range arr {
		if i > 0 {
			b.WriteByte(',')
		}
		switch t := el.(type) {
		case nil:
		case bool:
			if t {
				b.WriteString("true")
			} else {
				b.WriteString("false")
			}
		case float64:
			b.WriteString(formatNumber(t))
		case string:
			b.WriteByte('"')
			b.WriteString(strings.ReplaceAll(t, `"`, `""`))
			b.WriteByte('"')
		default:
			return "", typeErrf("%s is not valid in a csv row", describe(el))
		}
	}
	return b.String(), nil
}

func tsvFormat(v any) (string, error) {
	arr, ok := v.([]any)
	if !ok {
		return "", typeErrf("%s cannot be tsv-formatted, only an array can be", describe(v))
	}
	var b strings.Builder
	for i, el := range arr {
		if i > 0 {
			b.WriteByte('\t')
		}
		switch t := el.(type) {
		case nil:
		case bool:
			if t {
				b.WriteString("true")
			} else {
				b.WriteString("false")
			}
		case float64:
			b.WriteString(formatNumber(t))
		case string:
			r := strings.NewReplacer("\\", `\\`, "\t", `\t`, "\n", `\n`, "\r", `\r`)
			b.WriteString(r.Replace(t))
		default:
			return "", typeErrf("%s is not valid in a tsv row", describe(el))
		}
	}
	return b.String(), nil
}

func shFormat(v any) (string, error) {
	quote := func(x any) (string, error) {
		switch t := x.(type) {
		case string:
			return "'" + strings.ReplaceAll(t, "'", `'\''`) + "'", nil
		case nil, bool, float64:
			return toString(x), nil
		}
		return "", typeErrf("%s can not be escaped for shell", describe(x))
	}
	if arr, ok := v.([]any); ok {
		parts := make([]string, len(arr))
		for i, el := range arr {
			s, err := quote(el)
			if err != nil {
				return "", err
			}
			parts[i] = s
		}
		return strings.Join(parts, " "), nil
	}
	return quote(v)
}
