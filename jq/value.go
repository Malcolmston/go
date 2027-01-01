package jq

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"
)

// typeName returns the jq type name of a value: one of "null", "boolean",
// "number", "string", "array" or "object".
func typeName(v any) string {
	switch v.(type) {
	case nil:
		return "null"
	case bool:
		return "boolean"
	case float64, int, int64:
		return "number"
	case string:
		return "string"
	case []any:
		return "array"
	case map[string]any:
		return "object"
	}
	return fmt.Sprintf("<unknown %T>", v)
}

// typeOrder is the jq sort order between types:
// null < false < true < numbers < strings < arrays < objects.
func typeOrder(v any) int {
	switch t := v.(type) {
	case nil:
		return 0
	case bool:
		if t {
			return 2
		}
		return 1
	case float64:
		return 3
	case string:
		return 4
	case []any:
		return 5
	case map[string]any:
		return 6
	}
	return 7
}

// compareValues orders two jq values, returning -1, 0 or 1. Numbers compare
// numerically, strings by Unicode codepoint, arrays lexicographically by
// element, and objects first by their sorted key sets and then by the values of
// those keys in sorted order.
func compareValues(a, b any) int {
	ta, tb := typeOrder(a), typeOrder(b)
	if ta != tb {
		if ta < tb {
			return -1
		}
		return 1
	}
	switch x := a.(type) {
	case nil:
		return 0
	case bool:
		return 0
	case float64:
		y := b.(float64)
		switch {
		case math.IsNaN(x) && math.IsNaN(y):
			return 0
		case math.IsNaN(x):
			return -1
		case math.IsNaN(y):
			return 1
		case x < y:
			return -1
		case x > y:
			return 1
		}
		return 0
	case string:
		return strings.Compare(x, b.(string))
	case []any:
		y := b.([]any)
		n := len(x)
		if len(y) < n {
			n = len(y)
		}
		for i := 0; i < n; i++ {
			if c := compareValues(x[i], y[i]); c != 0 {
				return c
			}
		}
		switch {
		case len(x) < len(y):
			return -1
		case len(x) > len(y):
			return 1
		}
		return 0
	case map[string]any:
		y := b.(map[string]any)
		ka, kb := sortedKeys(x), sortedKeys(y)
		if c := compareStringSlices(ka, kb); c != 0 {
			return c
		}
		for _, k := range ka {
			if c := compareValues(x[k], y[k]); c != 0 {
				return c
			}
		}
		return 0
	}
	return 0
}

func compareStringSlices(a, b []string) int {
	n := len(a)
	if len(b) < n {
		n = len(b)
	}
	for i := 0; i < n; i++ {
		if c := strings.Compare(a[i], b[i]); c != 0 {
			return c
		}
	}
	switch {
	case len(a) < len(b):
		return -1
	case len(a) > len(b):
		return 1
	}
	return 0
}

func sortedKeys(m map[string]any) []string {
	ks := make([]string, 0, len(m))
	for k := range m {
		ks = append(ks, k)
	}
	sort.Strings(ks)
	return ks
}

// equalValues reports deep jq equality.
func equalValues(a, b any) bool { return compareValues(a, b) == 0 }

// truthy reports jq truthiness: everything except false and null is true.
func truthy(v any) bool {
	switch t := v.(type) {
	case nil:
		return false
	case bool:
		return t
	}
	return true
}

// Unmarshal decodes JSON the way jq does: objects become map[string]any, arrays
// become []any, numbers become float64, strings become string, and JSON null
// becomes the untyped Go nil. Key order is not preserved.
//
// A leading UTF-8 byte order mark is ignored, matching jq's tolerance of BOMs
// in input files.
func Unmarshal(data []byte) (any, error) {
	data = bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))
	dec := json.NewDecoder(bytes.NewReader(data))
	var v any
	if err := dec.Decode(&v); err != nil {
		return nil, fmt.Errorf("jq: invalid JSON: %w", err)
	}
	return v, nil
}

// Marshal encodes v as compact, jq-compatible JSON. Numbers use jq's shortest
// round-trip formatting (integral values print without a trailing ".0"), object
// keys are emitted in sorted order, and HTML-significant characters are not
// escaped. NaN encodes as null and infinities clamp to the largest finite
// double, as in jq.
func Marshal(v any) ([]byte, error) {
	var b bytes.Buffer
	if err := writeJSON(&b, v); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}

func writeJSON(b *bytes.Buffer, v any) error {
	switch t := v.(type) {
	case nil:
		b.WriteString("null")
	case bool:
		if t {
			b.WriteString("true")
		} else {
			b.WriteString("false")
		}
	case float64:
		b.WriteString(formatNumber(t))
	case string:
		writeJSONString(b, t)
	case []any:
		b.WriteByte('[')
		for i, e := range t {
			if i > 0 {
				b.WriteByte(',')
			}
			if err := writeJSON(b, e); err != nil {
				return err
			}
		}
		b.WriteByte(']')
	case map[string]any:
		b.WriteByte('{')
		for i, k := range sortedKeys(t) {
			if i > 0 {
				b.WriteByte(',')
			}
			writeJSONString(b, k)
			b.WriteByte(':')
			if err := writeJSON(b, t[k]); err != nil {
				return err
			}
		}
		b.WriteByte('}')
	default:
		return fmt.Errorf("jq: cannot encode %T as JSON", v)
	}
	return nil
}

const jsonHex = "0123456789abcdef"

func writeJSONString(b *bytes.Buffer, s string) {
	b.WriteByte('"')
	for _, r := range s {
		switch r {
		case '"':
			b.WriteString(`\"`)
		case '\\':
			b.WriteString(`\\`)
		case '\n':
			b.WriteString(`\n`)
		case '\r':
			b.WriteString(`\r`)
		case '\t':
			b.WriteString(`\t`)
		case '\b':
			b.WriteString(`\b`)
		case '\f':
			b.WriteString(`\f`)
		default:
			if r < 0x20 || r == 0x7f {
				b.WriteString(`\u00`)
				b.WriteByte(jsonHex[(r>>4)&0xf])
				b.WriteByte(jsonHex[r&0xf])
			} else if r == utf8.RuneError {
				b.WriteString("�")
			} else {
				b.WriteRune(r)
			}
		}
	}
	b.WriteByte('"')
}

// formatNumber renders a float the way jq does. jq uses David Gay's shortest
// round-trip digit generation and then switches to exponential notation when the
// decimal point lands more than fifteen places past the last significant digit,
// or four or more places before the first one.
func formatNumber(f float64) string {
	switch {
	case math.IsNaN(f):
		return "null"
	case math.IsInf(f, 1):
		return "1.7976931348623157e+308"
	case math.IsInf(f, -1):
		return "-1.7976931348623157e+308"
	case f == 0:
		if math.Signbit(f) {
			return "-0"
		}
		return "0"
	}
	neg := ""
	if f < 0 {
		neg = "-"
		f = -f
	}
	// Shortest round-trip digits and decimal exponent.
	e := strconv.FormatFloat(f, 'e', -1, 64)
	mant, expPart, _ := strings.Cut(e, "e")
	exp, _ := strconv.Atoi(expPart)
	digits := strings.Replace(mant, ".", "", 1)
	decpt := exp + 1 // position of the decimal point relative to digits

	if decpt <= -4 || decpt > len(digits)+15 {
		var sb strings.Builder
		sb.WriteString(neg)
		sb.WriteByte(digits[0])
		if len(digits) > 1 {
			sb.WriteByte('.')
			sb.WriteString(digits[1:])
		}
		sb.WriteByte('e')
		ex := decpt - 1
		if ex < 0 {
			sb.WriteByte('-')
			ex = -ex
		} else {
			sb.WriteByte('+')
		}
		s := strconv.Itoa(ex)
		if len(s) < 2 {
			s = "0" + s
		}
		sb.WriteString(s)
		return sb.String()
	}
	switch {
	case decpt <= 0:
		return neg + "0." + strings.Repeat("0", -decpt) + digits
	case decpt >= len(digits):
		return neg + digits + strings.Repeat("0", decpt-len(digits))
	default:
		return neg + digits[:decpt] + "." + digits[decpt:]
	}
}

// toString renders a value the way jq's tostring builtin does: strings pass
// through unchanged, everything else is JSON encoded.
func toString(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	b, err := Marshal(v)
	if err != nil {
		return fmt.Sprint(v)
	}
	return string(b)
}

// deepCopyPath returns a copy of p so that appending to it cannot alias.
func clonePath(p []any) []any {
	q := make([]any, len(p), len(p)+1)
	copy(q, p)
	return q
}
