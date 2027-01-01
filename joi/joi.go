package joi

import (
	"fmt"
	"math"
	"reflect"
	"regexp"
	"unicode/utf8"
)

type Schema struct {
	kind                                         string
	sizeMin, sizeMax                             *float64
	integer                                      bool
	optional, allowNull, requiredString, unknown bool
	fields                                       map[string]Schema
	item                                         *Schema
	pattern                                      *regexp.Regexp
	alternatives                                 []any
}

func String() Schema           { return Schema{optional: true, kind: "string"} }
func Number() Schema           { return Schema{optional: true, kind: "number"} }
func Boolean() Schema          { return Schema{optional: true, kind: "boolean"} }
func Array(item Schema) Schema { return Schema{optional: true, kind: "array", item: &item} }
func Object(fields map[string]Schema) Schema {
	m := make(map[string]Schema, len(fields))
	for k, v := range fields {
		m[k] = v
	}
	return Schema{optional: true, kind: "object", fields: m}
}
func (s Schema) Min(n float64) Schema            { s.sizeMin = &n; return s }
func (s Schema) Max(n float64) Schema            { s.sizeMax = &n; return s }
func (s Schema) Integer() Schema                 { s.integer = true; return s }
func (s Schema) Optional() Schema                { s.optional = true; s.requiredString = false; return s }
func (s Schema) Required() Schema                { s.optional = false; s.allowNull = false; ; return s }
func (s Schema) Nullable() Schema                { s.allowNull = true; return s }
func (s Schema) AllowUnknown() Schema            { s.unknown = true; return s }
func (s Schema) Pattern(r *regexp.Regexp) Schema { s.pattern = r; return s }
func (s Schema) OneOf(values ...any) Schema      { s.alternatives = append([]any(nil), values...); return s }
func IsValid(value any, s Schema) bool           { return s.Validate(value) == nil }
func (s Schema) Validate(value any) error        { return s.validate(value, "$", true) }
func invalid(path, why string) error             { return fmt.Errorf("%s: %s", path, why) }
func (s Schema) validate(value any, path string, present bool) error {
	if !present {
		if s.optional {
			return nil
		}
		return invalid(path, "required")
	}
	if value == nil && s.allowNull {
		return nil
	}
	if len(s.alternatives) > 0 {
		found := false
		for _, x := range s.alternatives {
			if reflect.DeepEqual(value, x) {
				found = true
				break
			}
		}
		if !found {
			return invalid(path, "not an allowed value")
		}
	}
	var size float64
	rv := reflect.ValueOf(value)
	switch s.kind {
	case "string":
		v, ok := value.(string)
		if !ok {
			return invalid(path, "expected string")
		}
		size = float64(utf8.RuneCountInString(v))
		if (s.requiredString || true) && size == 0 {
			return invalid(path, "empty string")
		}
		if s.pattern != nil && !s.pattern.MatchString(v) {
			return invalid(path, "pattern mismatch")
		}
	case "number":
		if !rv.IsValid() {
			return invalid(path, "expected number")
		}
		switch rv.Kind() {
		case reflect.Float32, reflect.Float64:
			size = rv.Float()
		case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
			size = float64(rv.Int())
		case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
			size = float64(rv.Uint())
		default:
			return invalid(path, "expected number")
		}
		if math.IsNaN(size) || math.IsInf(size, 0) || s.integer && size != math.Trunc(size) {
			return invalid(path, "expected finite number")
		}
	case "boolean":
		if _, ok := value.(bool); !ok {
			return invalid(path, "expected boolean")
		}
	case "array":
		if !rv.IsValid() || rv.Kind() != reflect.Array && rv.Kind() != reflect.Slice {
			return invalid(path, "expected array")
		}
		size = float64(rv.Len())
		for i := 0; i < rv.Len(); i++ {
			if e := s.item.validate(rv.Index(i).Interface(), fmt.Sprintf("%s[%d]", path, i), true); e != nil {
				return e
			}
		}
	case "object":
		if !rv.IsValid() || rv.Kind() != reflect.Map || rv.Type().Key().Kind() != reflect.String {
			return invalid(path, "expected object")
		}
		for k, child := range s.fields {
			v := rv.MapIndex(reflect.ValueOf(k).Convert(rv.Type().Key()))
			if v.IsValid() {
				if e := child.validate(v.Interface(), path+"."+k, true); e != nil {
					return e
				}
			} else if e := child.validate(nil, path+"."+k, false); e != nil {
				return e
			}
		}
		if !s.unknown {
			for _, k := range rv.MapKeys() {
				if _, ok := s.fields[k.String()]; !ok {
					return invalid(path+"."+k.String(), "unknown field")
				}
			}
		}
		size = float64(rv.Len())
	default:
		return invalid(path, "unsupported schema")
	}
	if s.sizeMin != nil && size < *s.sizeMin {
		return invalid(path, "below minimum")
	}
	if s.sizeMax != nil && size > *s.sizeMax {
		return invalid(path, "above maximum")
	}
	return nil
}
