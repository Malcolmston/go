// Package zod provides immutable, Zod-inspired validation schemas for JSON data.
package zod

import (
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"regexp"
	"slices"
	"sort"
	"strings"
	"unicode/utf8"
)

// Issue describes a validation failure. Path contains property names and array indexes.
type Issue struct {
	Code     string   `json:"code"`
	Path     []any    `json:"path"`
	Message  string   `json:"message"`
	Expected string   `json:"expected,omitempty"`
	Keys     []string `json:"keys,omitempty"`
}

// Error contains the issues returned by a schema.
type Error struct {
	Issues []Issue `json:"issues"`
}

func (e *Error) Error() string {
	if len(e.Issues) == 0 {
		return "validation failed"
	}
	return fmt.Sprintf("validation failed at %v: %s", e.Issues[0].Path, e.Issues[0].Message)
}

// Result is the non-throwing result of SafeParse.
type Result struct {
	Success bool
	Data    any
	Error   *Error
}
type missingType struct{}

var missing = missingType{}

func isMissing(v any) bool { _, ok := v.(missingType); return ok }

type parser func(any, []any) (any, []Issue)
type objectSpec struct {
	shape Shape
	mode  string
}

// Schema is an immutable validation pipeline. Its builder methods return new schemas.
type Schema struct {
	parse parser
	obj   *objectSpec
}

// Shape describes an object schema's fields.
type Shape map[string]*Schema

func (s *Schema) run(v any, p []any) (any, []Issue) {
	if s == nil || s.parse == nil {
		return nil, fail("custom", p, "Uninitialized schema")
	}
	return s.parse(v, p)
}
func (s *Schema) Parse(value any) (any, error) {
	v, issues := s.run(value, []any{})
	if len(issues) > 0 {
		return nil, &Error{Issues: issues}
	}
	if isMissing(v) {
		return nil, nil
	}
	return v, nil
}
func (s *Schema) SafeParse(value any) Result {
	v, issues := s.run(value, []any{})
	if len(issues) > 0 {
		return Result{Error: &Error{Issues: issues}}
	}
	if isMissing(v) {
		v = nil
	}
	return Result{Success: true, Data: v}
}
func pathCopy(p []any) []any         { return append([]any{}, p...) }
func childPath(p []any, v any) []any { return append(pathCopy(p), v) }
func fail(code string, path []any, msg string) []Issue {
	return []Issue{{Code: code, Path: pathCopy(path), Message: msg}}
}
func wrongType(expected string, p []any, v any) []Issue {
	kind := "unknown"
	switch {
	case isMissing(v):
		kind = "undefined"
	case v == nil:
		kind = "null"
	default:
		if number, ok := asNumber(v); ok {
			if math.IsNaN(number) {
				kind = "NaN"
			} else {
				kind = "number"
			}
		} else {
			switch reflect.ValueOf(v).Kind() {
			case reflect.String:
				kind = "string"
			case reflect.Bool:
				kind = "boolean"
			case reflect.Slice, reflect.Array:
				kind = "array"
			case reflect.Map:
				kind = "object"
			}
		}
	}
	return []Issue{{Code: "invalid_type", Path: pathCopy(p), Expected: expected, Message: fmt.Sprintf("Invalid input: expected %s, received %s", expected, kind)}}
}
func typed(expect string, convert func(any) (any, bool)) *Schema {
	return &Schema{parse: func(v any, p []any) (any, []Issue) {
		if x, ok := convert(v); ok {
			return x, nil
		}
		return nil, wrongType(expect, p, v)
	}}
}
func asNumber(v any) (float64, bool) {
	switch x := v.(type) {
	case json.Number:
		f, e := x.Float64()
		return f, e == nil
	case nil:
		return 0, false
	}
	r := reflect.ValueOf(v)
	switch r.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return float64(r.Int()), true
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return float64(r.Uint()), true
	case reflect.Float32, reflect.Float64:
		return r.Float(), true
	}
	return 0, false
}
func asString(v any) (string, bool) {
	if v == nil || isMissing(v) {
		return "", false
	}
	if _, ok := v.(json.Number); ok {
		return "", false
	}
	r := reflect.ValueOf(v)
	if r.Kind() == reflect.String {
		return r.String(), true
	}
	return "", false
}
func asBool(v any) (bool, bool) {
	if v == nil {
		return false, false
	}
	r := reflect.ValueOf(v)
	if r.Kind() == reflect.Bool {
		return r.Bool(), true
	}
	return false, false
}
func asArray(v any) ([]any, bool) {
	if v == nil {
		return nil, false
	}
	r := reflect.ValueOf(v)
	if r.Kind() != reflect.Array && r.Kind() != reflect.Slice {
		return nil, false
	}
	if r.Kind() == reflect.Slice && r.IsNil() {
		return nil, false
	}
	a := make([]any, r.Len())
	for i := range a {
		a[i] = r.Index(i).Interface()
	}
	return a, true
}
func asObject(v any) (map[string]any, bool) {
	if v == nil {
		return nil, false
	}
	r := reflect.ValueOf(v)
	if r.Kind() != reflect.Map || r.Type().Key().Kind() != reflect.String || r.IsNil() {
		return nil, false
	}
	m := make(map[string]any, r.Len())
	for _, k := range r.MapKeys() {
		m[k.String()] = r.MapIndex(k).Interface()
	}
	return m, true
}

// String validates a string; Number accepts finite numeric values; Boolean validates a bool.
func String() *Schema {
	return typed("string", func(v any) (any, bool) { x, ok := asString(v); return x, ok })
}
func Number() *Schema {
	return typed("number", func(v any) (any, bool) { n, ok := asNumber(v); return n, ok && !math.IsNaN(n) && !math.IsInf(n, 0) })
}
func Boolean() *Schema {
	return typed("boolean", func(v any) (any, bool) { b, ok := asBool(v); return b, ok })
}
func Bool() *Schema    { return Boolean() }
func Any() *Schema     { return &Schema{parse: func(v any, _ []any) (any, []Issue) { return v, nil }} }
func Unknown() *Schema { return Any() }
func Null() *Schema    { return typed("null", func(v any) (any, bool) { return nil, v == nil }) }

// Literal validates equality to a JSON primitive, with JSON numeric equality.
func Literal(expected any) *Schema {
	return &Schema{parse: func(v any, p []any) (any, []Issue) {
		if !isMissing(v) {
			a, aok := asNumber(v)
			b, bok := asNumber(expected)
			if aok && bok && a == b {
				return a, nil
			}
			if !aok && !bok && reflect.DeepEqual(v, expected) {
				return v, nil
			}
		}
		return nil, fail("invalid_value", p, fmt.Sprintf("Invalid input: expected %v", expected))
	}}
}

// Enum accepts one of the enumerated strings.
func Enum(values ...string) *Schema {
	options := slices.Clone(values)
	return &Schema{parse: func(v any, p []any) (any, []Issue) {
		s, ok := asString(v)
		if ok && slices.Contains(options, s) {
			return s, nil
		}
		return nil, fail("invalid_value", p, "Input is not an allowed enum value")
	}}
}

// Array validates every element of a slice or array.
func Array(item *Schema) *Schema {
	return &Schema{parse: func(v any, p []any) (any, []Issue) {
		a, ok := asArray(v)
		if !ok {
			return nil, wrongType("array", p, v)
		}
		out := make([]any, len(a))
		var issues []Issue
		for i, x := range a {
			y, e := item.run(x, childPath(p, i))
			out[i] = y
			issues = append(issues, e...)
		}
		return out, issues
	}}
}

// Object creates a schema which strips unspecified keys by default.
func Object(shape Shape) *Schema { return objectWith(shape, "strip") }
func objectWith(shape Shape, mode string) *Schema {
	copyShape := make(Shape, len(shape))
	keys := make([]string, 0, len(shape))
	for k, v := range shape {
		copyShape[k] = v
		keys = append(keys, k)
	}
	sort.Strings(keys)
	spec := &objectSpec{shape: copyShape, mode: mode}
	return &Schema{obj: spec, parse: func(v any, p []any) (any, []Issue) {
		m, ok := asObject(v)
		if !ok {
			return nil, wrongType("object", p, v)
		}
		out := map[string]any{}
		var issues []Issue
		for _, k := range keys {
			x, ok := m[k]
			if !ok {
				x = missing
			}
			y, e := copyShape[k].run(x, childPath(p, k))
			issues = append(issues, e...)
			if !isMissing(y) {
				out[k] = y
			}
		}
		var unknown []string
		for k, v := range m {
			if _, ok := copyShape[k]; !ok {
				if mode == "passthrough" {
					out[k] = v
				} else if mode == "strict" {
					unknown = append(unknown, k)
				}
			}
		}
		if len(unknown) > 0 {
			sort.Strings(unknown)
			issues = append(issues, Issue{Code: "unrecognized_keys", Path: pathCopy(p), Message: "Unrecognized keys: " + strings.Join(unknown, ", "), Keys: unknown})
		}
		return out, issues
	}}
}

// Strict rejects unknown object fields. Passthrough preserves unknown fields.
// Strip removes unknown fields. These methods require a direct object schema.
func (s *Schema) Strict() *Schema      { return s.objectMode("strict") }
func (s *Schema) Passthrough() *Schema { return s.objectMode("passthrough") }
func (s *Schema) Strip() *Schema       { return s.objectMode("strip") }
func (s *Schema) objectMode(mode string) *Schema {
	if s == nil || s.obj == nil {
		return invalidBuilder("Object modifier requires an object schema")
	}
	return objectWith(s.obj.shape, mode)
}

// Extend returns an object schema with added or replaced fields.
func (s *Schema) Extend(fields Shape) *Schema {
	if s == nil || s.obj == nil {
		return invalidBuilder("Extend requires an object schema")
	}
	shape := make(Shape, len(s.obj.shape)+len(fields))
	for k, v := range s.obj.shape {
		shape[k] = v
	}
	for k, v := range fields {
		shape[k] = v
	}
	return objectWith(shape, s.obj.mode)
}

// Partial makes each field optional.
func (s *Schema) Partial() *Schema {
	if s == nil || s.obj == nil {
		return invalidBuilder("Partial requires an object schema")
	}
	shape := make(Shape, len(s.obj.shape))
	for k, v := range s.obj.shape {
		shape[k] = v.Optional()
	}
	return objectWith(shape, s.obj.mode)
}
func invalidBuilder(message string) *Schema {
	return &Schema{parse: func(_ any, p []any) (any, []Issue) { return nil, fail("custom", p, message) }}
}

// Union returns the first successfully parsed branch.
func Union(options ...*Schema) *Schema {
	branches := slices.Clone(options)
	return &Schema{parse: func(v any, p []any) (any, []Issue) {
		for _, s := range branches {
			if x, err := s.run(v, p); len(err) == 0 {
				return x, nil
			}
		}
		return nil, fail("invalid_union", p, "Invalid input")
	}}
}

// Optional permits missing object properties, while Nullable permits explicit null.
func (s *Schema) Optional() *Schema {
	return &Schema{parse: func(v any, p []any) (any, []Issue) {
		if isMissing(v) {
			if x, e := s.run(v, p); len(e) == 0 {
				return x, nil
			}
			return missing, nil
		}
		return s.run(v, p)
	}}
}
func (s *Schema) Nullable() *Schema {
	return &Schema{parse: func(v any, p []any) (any, []Issue) {
		if v == nil {
			return nil, nil
		}
		return s.run(v, p)
	}}
}
func (s *Schema) Nullish() *Schema { return s.Nullable().Optional() }

// Default returns the supplied default if a property is missing. Defaults are
// not validated, matching Zod's default operation.
func (s *Schema) Default(value any) *Schema {
	copyValue := cloneValue(value)
	return &Schema{parse: func(v any, p []any) (any, []Issue) {
		if isMissing(v) {
			return cloneValue(copyValue), nil
		}
		return s.run(v, p)
	}}
}
func cloneValue(v any) any {
	if m, ok := asObject(v); ok {
		for k, x := range m {
			m[k] = cloneValue(x)
		}
		return m
	}
	if a, ok := asArray(v); ok {
		for i, x := range a {
			a[i] = cloneValue(x)
		}
		return a
	}
	return v
}
func (s *Schema) then(fn parser) *Schema {
	return &Schema{parse: func(v any, p []any) (any, []Issue) {
		x, e := s.run(v, p)
		if len(e) > 0 || isMissing(x) {
			return x, e
		}
		return fn(x, p)
	}}
}

// check preserves values across nonfatal validation checks, so independent
// bounds and format checks can report their issues together.
func (s *Schema) check(fn parser) *Schema {
	return &Schema{parse: func(v any, p []any) (any, []Issue) {
		x, e := s.run(v, p)
		if isMissing(x) {
			return x, e
		}
		for _, issue := range e {
			switch issue.Code {
			case "invalid_type", "invalid_value", "invalid_union", "custom":
				return x, e
			}
		}
		next, additional := fn(x, p)
		return next, append(e, additional...)
	}}
}

// Refine adds a custom predicate, and Transform maps a successfully validated value.
func (s *Schema) Refine(predicate func(any) bool, message string) *Schema {
	if predicate == nil {
		return invalidBuilder("Nil refinement")
	}
	return s.check(func(v any, p []any) (any, []Issue) {
		if predicate(v) {
			return v, nil
		}
		return v, fail("custom", p, message)
	})
}
func (s *Schema) Transform(fn func(any) (any, error)) *Schema {
	if fn == nil {
		return invalidBuilder("Nil transform")
	}
	return s.then(func(v any, p []any) (any, []Issue) {
		x, e := fn(v)
		if e != nil {
			return nil, fail("custom", p, e.Error())
		}
		return x, nil
	})
}

// Min, Max and Length check number limits or a string/array's length.
func (s *Schema) Min(limit float64) *Schema { return s.bound(limit, "min") }
func (s *Schema) Max(limit float64) *Schema { return s.bound(limit, "max") }
func (s *Schema) Length(length int) *Schema { return s.bound(float64(length), "length") }
func (s *Schema) Nonempty() *Schema         { return s.Min(1) }
func (s *Schema) bound(limit float64, mode string) *Schema {
	return s.check(func(v any, p []any) (any, []Issue) {
		n, ok := asNumber(v)
		if !ok {
			if str, yes := asString(v); yes {
				n = float64(utf8.RuneCountInString(str))
				ok = true
			} else if arr, yes := asArray(v); yes {
				n = float64(len(arr))
				ok = true
			}
		}
		if !ok {
			return v, fail("custom", p, "Bounds require a number, string or array")
		}
		if (mode == "min" || mode == "length") && n < limit {
			return v, fail("too_small", p, fmt.Sprintf("Value must be at least %v", limit))
		}
		if (mode == "max" || mode == "length") && n > limit {
			return v, fail("too_big", p, fmt.Sprintf("Value must be at most %v", limit))
		}
		return v, nil
	})
}

// Int checks integer and JavaScript safe integer limits.
func (s *Schema) Int() *Schema {
	return s.check(func(v any, p []any) (any, []Issue) {
		n, ok := asNumber(v)
		if !ok || math.Trunc(n) != n {
			return v, wrongType("int", p, v)
		}
		if n > 9007199254740991 {
			return v, fail("too_big", p, "Integer exceeds safe range")
		}
		if n < -9007199254740991 {
			return v, fail("too_small", p, "Integer exceeds safe range")
		}
		return v, nil
	})
}
func (s *Schema) Positive() *Schema {
	return s.check(func(v any, p []any) (any, []Issue) {
		n, ok := asNumber(v)
		if !ok {
			return v, wrongType("number", p, v)
		}
		if n <= 0 {
			return v, fail("too_small", p, "Expected positive number")
		}
		return v, nil
	})
}
func (s *Schema) Nonnegative() *Schema { return s.Min(0) }

// Regex and Email validate text formats. Regex uses Go's RE2 syntax.
func (s *Schema) Regex(pattern *regexp.Regexp) *Schema {
	if pattern == nil {
		return invalidBuilder("Nil regex")
	}
	return s.check(func(v any, p []any) (any, []Issue) {
		str, ok := asString(v)
		if !ok {
			return v, wrongType("string", p, v)
		}
		if !pattern.MatchString(str) {
			return v, fail("invalid_format", p, "Invalid string: regex mismatch")
		}
		return v, nil
	})
}

var emailPattern = regexp.MustCompile(`^[A-Za-z0-9_+'-]+(?:[.][A-Za-z0-9_+'-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:[.][A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*[.][A-Za-z]{2,}$`)

func (s *Schema) Email() *Schema {
	return s.check(func(v any, p []any) (any, []Issue) {
		str, ok := asString(v)
		if !ok {
			return v, wrongType("string", p, v)
		}
		if !emailPattern.MatchString(str) {
			return v, fail("invalid_format", p, "Invalid email address")
		}
		return v, nil
	})
}
func (s *Schema) stringMap(fn func(string) string) *Schema {
	return s.then(func(v any, p []any) (any, []Issue) {
		x, ok := asString(v)
		if !ok {
			return v, wrongType("string", p, v)
		}
		return fn(x), nil
	})
}
func (s *Schema) Trim() *Schema        { return s.stringMap(strings.TrimSpace) }
func (s *Schema) ToLowerCase() *Schema { return s.stringMap(strings.ToLower) }
func (s *Schema) ToUpperCase() *Schema { return s.stringMap(strings.ToUpper) }
