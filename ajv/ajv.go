package ajv

import (
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"regexp"
	"unicode/utf8"
)

type Schema map[string]any
type Validator struct{ schema any }

func Compile(schema any) (*Validator, error) {
	// Round-trip to normalize Go literals into JSON types and retain an independent immutable copy.
	b, err := json.Marshal(schema)
	if err != nil {
		return nil, err
	}
	var x any
	if err = json.Unmarshal(b, &x); err != nil {
		return nil, err
	}
	if err := check(x, 0); err != nil {
		return nil, err
	}
	return &Validator{schema: x}, nil
}
func (v *Validator) Validate(value any) bool {
	if v == nil {
		return false
	}
	b, err := json.Marshal(value)
	if err != nil {
		return false
	}
	var x any
	if json.Unmarshal(b, &x) != nil {
		return false
	}
	return valid(v.schema, x)
}
func Validate(schema, value any) (bool, error) {
	v, e := Compile(schema)
	if e != nil {
		return false, e
	}
	return v.Validate(value), nil
}
func fail(k string) error { return fmt.Errorf("unsupported or invalid schema keyword: %s", k) }
func check(s any, depth int) error {
	if depth > 100 {
		return fmt.Errorf("schema nesting limit")
	}
	if _, ok := s.(bool); ok {
		return nil
	}
	m, ok := s.(map[string]any)
	if !ok {
		return fail("schema")
	}
	for k, x := range m {
		switch k {
		case "title", "description", "$comment", "default", "examples":
			continue
		case "type":
			switch y := x.(type) {
			case string:
				if !typeName(y) {
					return fail(k)
				}
			case []any:
				if len(y) == 0 {
					return fail(k)
				}
				for _, t := range y {
					n, ok := t.(string)
					if !ok || !typeName(n) {
						return fail(k)
					}
				}
			default:
				return fail(k)
			}
		case "enum":
			a, ok := x.([]any)
			if !ok || len(a) == 0 {
				return fail(k)
			}
		case "const":
		case "required":
			if a, ok := x.([]any); !ok {
				return fail(k)
			} else {
				for _, t := range a {
					if _, ok := t.(string); !ok {
						return fail(k)
					}
				}
			}
		case "properties":
			if a, ok := x.(map[string]any); !ok {
				return fail(k)
			} else {
				for _, t := range a {
					if err := check(t, depth+1); err != nil {
						return err
					}
				}
			}
		case "additionalProperties", "items", "not":
			if err := check(x, depth+1); err != nil {
				return err
			}
		case "minLength", "maxLength", "minItems", "maxItems", "minProperties", "maxProperties":
			n, ok := x.(float64)
			if !ok || n < 0 || math.Trunc(n) != n {
				return fail(k)
			}
		case "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf":
			n, ok := x.(float64)
			if !ok || (k == "multipleOf" && n <= 0) {
				return fail(k)
			}
		case "pattern":
			p, ok := x.(string)
			if !ok {
				return fail(k)
			}
			if _, e := regexp.Compile(p); e != nil {
				return e
			}
		case "uniqueItems":
			if _, ok := x.(bool); !ok {
				return fail(k)
			}
		case "anyOf", "allOf", "oneOf":
			a, ok := x.([]any)
			if !ok || len(a) == 0 {
				return fail(k)
			}
			for _, t := range a {
				if err := check(t, depth+1); err != nil {
					return err
				}
			}
		default:
			return fail(k)
		}
	}
	return nil
}
func typeName(s string) bool {
	switch s {
	case "object", "array", "number", "integer", "string", "boolean", "null":
		return true
	}
	return false
}
func matchesType(t string, x any) bool {
	switch t {
	case "null":
		return x == nil
	case "object":
		_, ok := x.(map[string]any)
		return ok
	case "array":
		_, ok := x.([]any)
		return ok
	case "string":
		_, ok := x.(string)
		return ok
	case "boolean":
		_, ok := x.(bool)
		return ok
	case "number":
		_, ok := x.(float64)
		return ok
	case "integer":
		n, ok := x.(float64)
		return ok && math.Trunc(n) == n
	}
	return false
}
func valid(s, x any) bool {
	if b, ok := s.(bool); ok {
		return b
	}
	m := s.(map[string]any)
	for k, c := range m {
		switch k {
		case "type":
			match := false
			switch t := c.(type) {
			case string:
				match = matchesType(t, x)
			case []any:
				for _, n := range t {
					match = match || matchesType(n.(string), x)
				}
			}
			if !match {
				return false
			}
		case "enum":
			match := false
			for _, a := range c.([]any) {
				if reflect.DeepEqual(a, x) {
					match = true
					break
				}
			}
			if !match {
				return false
			}
		case "const":
			if !reflect.DeepEqual(c, x) {
				return false
			}
		case "allOf", "anyOf", "oneOf":
			a := c.([]any)
			n := 0
			for _, t := range a {
				if valid(t, x) {
					n++
				}
			}
			if k == "allOf" && n != len(a) || k == "anyOf" && n == 0 || k == "oneOf" && n != 1 {
				return false
			}
		case "not":
			if valid(c, x) {
				return false
			}
		case "required":
			if a, ok := x.(map[string]any); ok {
				for _, t := range c.([]any) {
					if _, ok := a[t.(string)]; !ok {
						return false
					}
				}
			}
		case "properties":
			if a, ok := x.(map[string]any); ok {
				for key, t := range c.(map[string]any) {
					if w, ok := a[key]; ok && !valid(t, w) {
						return false
					}
				}
			}
		case "additionalProperties":
			if a, ok := x.(map[string]any); ok {
				p, _ := m["properties"].(map[string]any)
				for key, w := range a {
					if _, present := p[key]; !present && !valid(c, w) {
						return false
					}
				}
			}
		case "items":
			if a, ok := x.([]any); ok {
				for _, w := range a {
					if !valid(c, w) {
						return false
					}
				}
			}
		case "uniqueItems":
			if c.(bool) {
				if a, ok := x.([]any); ok {
					for i, w := range a {
						for j := 0; j < i; j++ {
							if reflect.DeepEqual(w, a[j]) {
								return false
							}
						}
					}
				}
			}
		case "pattern":
			if a, ok := x.(string); ok {
				match, _ := regexp.MatchString(c.(string), a)
				if !match {
					return false
				}
			}
		case "minLength", "maxLength":
			if a, ok := x.(string); ok {
				n := float64(utf8.RuneCountInString(a))
				if k == "minLength" && n < c.(float64) || k == "maxLength" && n > c.(float64) {
					return false
				}
			}
		case "minItems", "maxItems":
			if a, ok := x.([]any); ok {
				n := float64(len(a))
				if k == "minItems" && n < c.(float64) || k == "maxItems" && n > c.(float64) {
					return false
				}
			}
		case "minProperties", "maxProperties":
			if a, ok := x.(map[string]any); ok {
				n := float64(len(a))
				if k == "minProperties" && n < c.(float64) || k == "maxProperties" && n > c.(float64) {
					return false
				}
			}
		case "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf":
			if n, ok := x.(float64); ok {
				v := c.(float64)
				if k == "minimum" && n < v || k == "maximum" && n > v || k == "exclusiveMinimum" && n <= v || k == "exclusiveMaximum" && n >= v || k == "multipleOf" && n/v != math.Trunc(n/v) {
					return false
				}
			}
		}
	}
	return true
}
