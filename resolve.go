package yaml

import (
	"math"
	"strconv"
	"strings"
)

// yamlTagPrefix is the prefix of the standard "tag:yaml.org,2002:" tag family.
const yamlTagPrefix = "tag:yaml.org,2002:"

// shortTag converts a tag to its short form, so "tag:yaml.org,2002:str" and
// "!<tag:yaml.org,2002:str>" both become "!!str".
func shortTag(tag string) string {
	if strings.HasPrefix(tag, "!<") && strings.HasSuffix(tag, ">") {
		tag = tag[2 : len(tag)-1]
	}
	if strings.HasPrefix(tag, yamlTagPrefix) {
		return "!!" + tag[len(yamlTagPrefix):]
	}
	return tag
}

// longTag expands a short "!!name" tag into its full URI form.
func longTag(tag string) string {
	if strings.HasPrefix(tag, "!!") {
		return yamlTagPrefix + tag[2:]
	}
	return tag
}

// resolveScalar applies the YAML 1.2 core schema to a plain scalar, returning
// the resolved tag and the corresponding Go value.
//
// Quoted and block scalars are always strings, so callers pass their style and
// this function short-circuits.
//
// Note that the core schema deliberately does not treat yes/no/on/off as
// booleans; that is YAML 1.1 behaviour, and "no" resolves to the string "no".
func resolveScalar(value string, style Style) (tag string, out any) {
	if style&(DoubleQuotedStyle|SingleQuotedStyle|LiteralStyle|FoldedStyle) != 0 {
		return StringTag, value
	}
	return resolvePlain(value)
}

// resolvePlain resolves the text of a plain scalar under the core schema.
func resolvePlain(value string) (tag string, out any) {
	switch value {
	case "", "~", "null", "Null", "NULL":
		return NullTag, nil
	case "true", "True", "TRUE":
		return BoolTag, true
	case "false", "False", "FALSE":
		return BoolTag, false
	}
	if value == "" {
		return NullTag, nil
	}
	switch value[0] {
	case '-', '+', '.', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9':
	default:
		return StringTag, value
	}
	if i, ok := parseInt(value); ok {
		return IntTag, i
	}
	if f, ok := parseFloat(value); ok {
		return FloatTag, f
	}
	return StringTag, value
}

// parseInt parses a core-schema integer: decimal, 0o octal or 0x hexadecimal,
// with an optional sign.
func parseInt(s string) (any, bool) {
	body := s
	neg := false
	switch {
	case strings.HasPrefix(body, "-"):
		neg = true
		body = body[1:]
	case strings.HasPrefix(body, "+"):
		body = body[1:]
	}
	if body == "" {
		return nil, false
	}
	base := 10
	switch {
	case strings.HasPrefix(body, "0x") || strings.HasPrefix(body, "0X"):
		base, body = 16, body[2:]
	case strings.HasPrefix(body, "0o") || strings.HasPrefix(body, "0O"):
		base, body = 8, body[2:]
	}
	if body == "" {
		return nil, false
	}
	for i := 0; i < len(body); i++ {
		if digitVal(body[i]) >= base {
			return nil, false
		}
	}
	if neg {
		body = "-" + body
	}
	if v, err := strconv.ParseInt(body, base, 64); err == nil {
		return int(v), true
	}
	if !neg {
		if v, err := strconv.ParseUint(body, base, 64); err == nil {
			return v, true
		}
	}
	// Out of range for 64 bits: fall back to a float so the value survives.
	if v, err := strconv.ParseFloat(body, 64); err == nil {
		return v, true
	}
	return nil, false
}

func digitVal(c byte) int {
	switch {
	case c >= '0' && c <= '9':
		return int(c - '0')
	case c >= 'a' && c <= 'f':
		return int(c-'a') + 10
	case c >= 'A' && c <= 'F':
		return int(c-'A') + 10
	}
	return 1 << 8
}

// parseFloat parses a core-schema float, including the .inf and .nan forms.
func parseFloat(s string) (float64, bool) {
	switch s {
	case ".inf", ".Inf", ".INF", "+.inf", "+.Inf", "+.INF":
		return math.Inf(1), true
	case "-.inf", "-.Inf", "-.INF":
		return math.Inf(-1), true
	case ".nan", ".NaN", ".NAN":
		return math.NaN(), true
	}
	// Reject the forms strconv accepts but YAML does not.
	low := strings.ToLower(s)
	if strings.ContainsAny(low, "xpni_") {
		return 0, false
	}
	if !strings.ContainsAny(s, ".eE") {
		// A pure integer string is handled by parseInt; anything left here that
		// looks like one (for example out-of-range) is still a valid float.
		if _, err := strconv.ParseFloat(s, 64); err != nil {
			return 0, false
		}
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0, false
	}
	return f, true
}

// isMergeKey reports whether a node is the "<<" merge key.
func isMergeKey(n *Node) bool {
	return n != nil && n.Kind == ScalarNode && n.Value == "<<" &&
		(n.Tag == "" || n.Tag == MergeTag) &&
		n.Style&(DoubleQuotedStyle|SingleQuotedStyle) == 0
}
