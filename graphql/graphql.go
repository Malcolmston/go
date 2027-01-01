// Package graphql provides a bounded, local GraphQL query engine for immutable
// JSON-like data and schemas described by object types and built-in scalars.
package graphql

import (
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"strconv"
	"strings"
)

// Location is a one-based source line and column.
type Location struct {
	Line   int `json:"line"`
	Column int `json:"column"`
}

// Error is a GraphQL-style error, optionally annotated with response path.
type Error struct {
	Message   string     `json:"message"`
	Locations []Location `json:"locations,omitempty"`
	Path      []any      `json:"path,omitempty"`
}

func (e *Error) Error() string { return e.Message }

// Result is a GraphQL response. HasData distinguishes execution (whose data may
// be null) from parsing/validation errors (which have no data key).
type Result struct {
	Data    any
	HasData bool
	Errors  []Error
}

func (r Result) MarshalJSON() ([]byte, error) {
	m := map[string]any{}
	if r.HasData {
		m["data"] = r.Data
	}
	if len(r.Errors) > 0 {
		m["errors"] = r.Errors
	}
	return json.Marshal(m)
}

// TypeRef describes a named type or list, optionally non-null.
type TypeRef struct {
	Name    string
	List    *TypeRef
	NonNull bool
}

func (t TypeRef) String() string {
	s := t.Name
	if t.List != nil {
		s = "[" + t.List.String() + "]"
	}
	if t.NonNull {
		s += "!"
	}
	return s
}
func (t TypeRef) Named() string {
	if t.List != nil {
		return t.List.Named()
	}
	return t.Name
}

// ObjectType stores field types in a schema.
type ObjectType map[string]TypeRef

// Schema maps type names to object fields and identifies its query root.
type Schema struct {
	QueryType string
	Types     map[string]ObjectType
}

// Field is the parsed selection of a field with an optional response alias.
type Field struct {
	Name, Alias       string
	Location          Location
	SelectionLocation Location
	Selections        []Field
}

func (f Field) ResponseKey() string {
	if f.Alias != "" {
		return f.Alias
	}
	return f.Name
}

// Document represents one query operation.
type Document struct {
	Name       string
	Selections []Field
}

type token struct {
	text string
	loc  Location
	kind byte
}
type parser struct {
	tokens []token
	i      int
}

func isNameStart(b byte) bool { return b == '_' || b >= 'a' && b <= 'z' || b >= 'A' && b <= 'Z' }
func isName(b byte) bool      { return isNameStart(b) || b >= '0' && b <= '9' }
func tokenize(src string) *parser {
	tokens := []token{}
	line, col := 1, 1
	for i := 0; i < len(src); {
		b := src[i]
		if b == '\n' {
			line++
			col = 1
			i++
			continue
		}
		if b == '\r' {
			line++
			col = 1
			i++
			if i < len(src) && src[i] == '\n' {
				i++
			}
			continue
		}
		if b == ' ' || b == '\t' || b == ',' {
			i++
			col++
			continue
		}
		if b == '#' {
			for i < len(src) && src[i] != '\n' && src[i] != '\r' {
				i++
				col++
			}
			continue
		}
		if strings.HasPrefix(src[i:], "\uFEFF") {
			i += 3
			col++
			continue
		}
		loc := Location{line, col}
		start := i
		if isNameStart(b) {
			i++
			for i < len(src) && isName(src[i]) {
				i++
			}
			tokens = append(tokens, token{src[start:i], loc, 'n'})
			col += i - start
		} else {
			tokens = append(tokens, token{string(b), loc, 'p'})
			i++
			col++
		}
	}
	tokens = append(tokens, token{"", Location{line, col}, 'e'})
	return &parser{tokens: tokens}
}
func (p *parser) peek() token { return p.tokens[p.i] }
func (p *parser) take() token {
	t := p.peek()
	if t.kind != 'e' {
		p.i++
	}
	return t
}
func (p *parser) accept(s string) bool {
	if p.peek().text == s && p.peek().kind != 'e' {
		p.take()
		return true
	}
	return false
}
func display(t token) string {
	if t.kind == 'e' {
		return "<EOF>"
	}
	if t.kind == 'n' {
		return "Name " + strconv.Quote(t.text)
	}
	return strconv.Quote(t.text)
}
func (p *parser) expected(name string) *Error {
	return &Error{Message: "Syntax Error: Expected " + name + ", found " + display(p.peek()) + ".", Locations: []Location{p.peek().loc}}
}
func (p *parser) expect(s string) error {
	if !p.accept(s) {
		return p.expected(strconv.Quote(s))
	}
	return nil
}
func (p *parser) name() (token, error) {
	if p.peek().kind != 'n' {
		return token{}, p.expected("Name")
	}
	return p.take(), nil
}

func (p *parser) typeref() (TypeRef, error) {
	return p.typeRefDepth(0)
}
func (p *parser) typeRefDepth(depth int) (TypeRef, error) {
	if depth > 128 {
		return TypeRef{}, fmt.Errorf("schema type nesting exceeds 128 levels")
	}
	var ref TypeRef
	if p.accept("[") {
		inner, err := p.typeRefDepth(depth + 1)
		if err != nil {
			return ref, err
		}
		ref.List = &inner
		if err = p.expect("]"); err != nil {
			return ref, err
		}
	} else {
		t, err := p.name()
		if err != nil {
			return ref, err
		}
		ref.Name = t.text
	}
	ref.NonNull = p.accept("!")
	return ref, nil
}

// BuildSchema parses SDL object types, root query declaration and list/non-null
// type references. Arguments, descriptions, directives, interfaces, unions,
// enums and custom scalar definitions are outside this initial subset.
func BuildSchema(sdl string) (*Schema, error) {
	p := tokenize(sdl)
	schema := &Schema{QueryType: "Query", Types: map[string]ObjectType{}}
	for p.peek().kind != 'e' {
		keyword, err := p.name()
		if err != nil {
			return nil, err
		}
		if keyword.text == "schema" {
			if err = p.expect("{"); err != nil {
				return nil, err
			}
			if err = p.expect("query"); err != nil {
				return nil, err
			}
			if err = p.expect(":"); err != nil {
				return nil, err
			}
			name, err := p.name()
			if err != nil {
				return nil, err
			}
			schema.QueryType = name.text
			if err = p.expect("}"); err != nil {
				return nil, err
			}
			continue
		}
		if keyword.text != "type" {
			return nil, fmt.Errorf("unsupported schema definition %q", keyword.text)
		}
		name, err := p.name()
		if err != nil {
			return nil, err
		}
		if _, exists := schema.Types[name.text]; exists {
			return nil, fmt.Errorf("duplicate type %q", name.text)
		}
		if err = p.expect("{"); err != nil {
			return nil, err
		}
		fields := ObjectType{}
		for !p.accept("}") {
			field, err := p.name()
			if err != nil {
				return nil, err
			}
			if _, exists := fields[field.text]; exists {
				return nil, fmt.Errorf("duplicate field %q", field.text)
			}
			if err = p.expect(":"); err != nil {
				return nil, err
			}
			ref, err := p.typeref()
			if err != nil {
				return nil, err
			}
			fields[field.text] = ref
		}
		if len(fields) == 0 {
			return nil, fmt.Errorf("object type %q has no fields", name.text)
		}
		schema.Types[name.text] = fields
	}
	if _, exists := schema.Types[schema.QueryType]; !exists {
		return nil, fmt.Errorf("missing query root type %q", schema.QueryType)
	}
	for typeName, fields := range schema.Types {
		for fieldName, ref := range fields {
			if _, exists := schema.Types[ref.Named()]; !exists && !isScalar(ref.Named()) {
				return nil, fmt.Errorf("unknown type %q at %s.%s", ref.Named(), typeName, fieldName)
			}
		}
	}
	return schema, nil
}
func isScalar(s string) bool {
	switch s {
	case "String", "Boolean", "Int", "Float", "ID":
		return true
	}
	return false
}

// Parse parses exactly one anonymous or named query containing fields, aliases
// and nested selections. It returns a location-bearing Error for syntax issues.
func Parse(query string) (*Document, error) {
	p := tokenize(query)
	doc := &Document{}
	if p.accept("query") {
		if p.peek().kind == 'n' {
			doc.Name = p.take().text
		}
	}
	fields, _, err := p.selectionSet(0)
	if err != nil {
		return nil, err
	}
	doc.Selections = fields
	if p.peek().kind != 'e' {
		return nil, p.expected("<EOF>")
	}
	return doc, nil
}
func (p *parser) selectionSet(depth int) ([]Field, Location, error) {
	if depth > 128 {
		return nil, p.peek().loc, fmt.Errorf("selection nesting exceeds 128 levels")
	}
	loc := p.peek().loc
	if err := p.expect("{"); err != nil {
		return nil, loc, err
	}
	fields := []Field{}
	for {
		name, err := p.name()
		if err != nil {
			return nil, loc, err
		}
		field := Field{Name: name.text, Location: name.loc}
		if p.accept(":") {
			field.Alias = field.Name
			actual, err := p.name()
			if err != nil {
				return nil, loc, err
			}
			field.Name = actual.text
		}
		if p.peek().text == "{" {
			field.Selections, field.SelectionLocation, err = p.selectionSet(depth + 1)
			if err != nil {
				return nil, loc, err
			}
		}
		fields = append(fields, field)
		if p.accept("}") {
			return fields, loc, nil
		}
	}
}
func fieldType(schema *Schema, typeName, name string) (TypeRef, bool) {
	if name == "__typename" {
		return TypeRef{Name: "String", NonNull: true}, true
	}
	ref, ok := schema.Types[typeName][name]
	return ref, ok
}

// Validate checks field availability and required/forbidden sub-selections for
// the supported query subset. Unknown-field suggestions are not implemented.
func Validate(schema *Schema, doc *Document) []Error {
	if schema == nil || doc == nil {
		return []Error{{Message: "schema and query document are required"}}
	}
	return validateFields(schema, schema.QueryType, doc.Selections)
}
func validateFields(schema *Schema, typeName string, fields []Field) []Error {
	errors := []Error{}
	seen := map[string]Field{}
	for _, field := range fields {
		key := field.ResponseKey()
		if prior, ok := seen[key]; ok && prior.Name != field.Name {
			errors = append(errors, Error{Message: fmt.Sprintf("Fields %q conflict because %q and %q are different fields. Use different aliases on the fields to fetch both if this was intentional.", key, prior.Name, field.Name), Locations: []Location{prior.Location, field.Location}})
		} else {
			seen[key] = field
		}
		ref, ok := fieldType(schema, typeName, field.Name)
		if !ok {
			errors = append(errors, Error{Message: fmt.Sprintf("Cannot query field %q on type %q.", field.Name, typeName), Locations: []Location{field.Location}})
			continue
		}
		scalar := isScalar(ref.Named())
		if scalar && len(field.Selections) > 0 {
			errors = append(errors, Error{Message: fmt.Sprintf("Field %q must not have a selection since type %q has no subfields.", field.Name, ref.String()), Locations: []Location{field.SelectionLocation}})
		} else if !scalar && len(field.Selections) == 0 {
			errors = append(errors, Error{Message: fmt.Sprintf("Field %q of type %q must have a selection of subfields. Did you mean %q?", field.Name, ref.String(), field.Name+" { ... }"), Locations: []Location{field.Location}})
		} else if !scalar {
			errors = append(errors, validateFields(schema, ref.Named(), field.Selections)...)
		}
	}
	return errors
}

// Execute parses, validates and resolves a query against static JSON-like root
// data. It never invokes functions, opens files, contacts a network or changes
// the supplied root map.
func Execute(schema *Schema, query string, root map[string]any) Result {
	doc, err := Parse(query)
	if err != nil {
		if e, ok := err.(*Error); ok {
			return Result{Errors: []Error{*e}}
		}
		return Result{Errors: []Error{{Message: err.Error()}}}
	}
	if errors := Validate(schema, doc); len(errors) != 0 {
		return Result{Errors: errors}
	}
	ctx := execution{schema: schema}
	data, bubble := ctx.object(schema.QueryType, doc.Selections, root, nil)
	if bubble {
		return Result{HasData: true, Errors: ctx.errors}
	}
	return Result{Data: data, HasData: true, Errors: ctx.errors}
}

type execution struct {
	schema *Schema
	errors []Error
}

func appendPath(path []any, key any) []any {
	out := make([]any, len(path), len(path)+1)
	copy(out, path)
	return append(out, key)
}
func mergeFields(fields []Field) []Field {
	merged := []Field{}
	index := map[string]int{}
	for _, field := range fields {
		key := field.ResponseKey()
		if i, ok := index[key]; ok {
			merged[i].Selections = append(merged[i].Selections, field.Selections...)
		} else {
			index[key] = len(merged)
			// Own each group's slice once so later appends are amortized
			// linear and cannot overwrite the parsed document.
			field.Selections = append([]Field(nil), field.Selections...)
			merged = append(merged, field)
		}
	}
	return merged
}
func (e *execution) object(typeName string, fields []Field, root map[string]any, path []any) (map[string]any, bool) {
	data := map[string]any{}
	for _, field := range mergeFields(fields) {
		key := field.ResponseKey()
		ref, _ := fieldType(e.schema, typeName, field.Name)
		raw := root[field.Name]
		if field.Name == "__typename" {
			raw = typeName
		}
		value, bubble := e.complete(ref, typeName, field, raw, appendPath(path, key))
		if bubble {
			return nil, true
		}
		data[key] = value
	}
	return data, false
}
func (e *execution) fail(field Field, path []any, message string) {
	e.errors = append(e.errors, Error{Message: message, Locations: []Location{field.Location}, Path: path})
}
func (e *execution) complete(ref TypeRef, parent string, field Field, raw any, path []any) (any, bool) {
	if raw == nil {
		if ref.NonNull {
			e.fail(field, path, fmt.Sprintf("Cannot return null for non-nullable field %s.%s.", parent, field.Name))
			return nil, true
		}
		return nil, false
	}
	if ref.List != nil {
		values := reflect.ValueOf(raw)
		if values.Kind() != reflect.Slice && values.Kind() != reflect.Array {
			e.fail(field, path, fmt.Sprintf("Expected Iterable, but did not find one for field %q.", parent+"."+field.Name))
			return nil, ref.NonNull
		}
		output := make([]any, values.Len())
		for i := 0; i < values.Len(); i++ {
			value, bubble := e.complete(*ref.List, parent, field, values.Index(i).Interface(), appendPath(path, i))
			if bubble {
				return nil, ref.NonNull
			}
			output[i] = value
		}
		return output, false
	}
	if !isScalar(ref.Name) {
		obj, ok := raw.(map[string]any)
		if !ok {
			e.fail(field, path, fmt.Sprintf("Expected object value for field %s.%s.", parent, field.Name))
			return nil, ref.NonNull
		}
		value, bubble := e.object(ref.Name, field.Selections, obj, path)
		if bubble {
			return nil, ref.NonNull
		}
		return value, false
	}
	value, err := coerceScalar(ref.Name, raw)
	if err != nil {
		e.fail(field, path, err.Error())
		return nil, ref.NonNull
	}
	return value, false
}
func inspect(v any) string {
	b, err := json.Marshal(v)
	if err == nil {
		return string(b)
	}
	return fmt.Sprint(v)
}
func number(v any) (float64, bool) {
	switch n := v.(type) {
	case int:
		return float64(n), true
	case int8:
		return float64(n), true
	case int16:
		return float64(n), true
	case int32:
		return float64(n), true
	case int64:
		return float64(n), true
	case uint:
		return float64(n), true
	case uint8:
		return float64(n), true
	case uint16:
		return float64(n), true
	case uint32:
		return float64(n), true
	case uint64:
		return float64(n), true
	case float32:
		return float64(n), true
	case float64:
		return n, true
	case json.Number:
		f, err := n.Float64()
		return f, err == nil
	}
	return 0, false
}
func coerceScalar(typ string, raw any) (any, error) {
	n, num := number(raw)
	finite := num && !math.IsNaN(n) && !math.IsInf(n, 0)
	str, isString := raw.(string)
	b, isBool := raw.(bool)
	switch typ {
	case "String":
		if isString {
			return str, nil
		}
		if isBool {
			return strconv.FormatBool(b), nil
		}
		if finite {
			return strconv.FormatFloat(n, 'f', -1, 64), nil
		}
		return nil, fmt.Errorf("String cannot represent value: %s", inspect(raw))
	case "ID":
		if isString {
			return str, nil
		}
		if finite && math.Trunc(n) == n {
			return strconv.FormatFloat(n, 'f', -1, 64), nil
		}
		return nil, fmt.Errorf("ID cannot represent value: %s", inspect(raw))
	case "Boolean":
		if isBool {
			return b, nil
		}
		if finite {
			return n != 0, nil
		}
		return nil, fmt.Errorf("Boolean cannot represent a non boolean value: %s", inspect(raw))
	case "Int", "Float":
		if isBool {
			n = 0
			if b {
				n = 1
			}
			finite = true
		}
		if isString && str != "" {
			var err error
			n, err = strconv.ParseFloat(strings.TrimSpace(str), 64)
			finite = err == nil && !math.IsNaN(n) && !math.IsInf(n, 0)
		}
		if typ == "Float" {
			if finite {
				return n, nil
			}
			return nil, fmt.Errorf("Float cannot represent non numeric value: %s", inspect(raw))
		}
		if !finite || math.Trunc(n) != n {
			return nil, fmt.Errorf("Int cannot represent non-integer value: %s", inspect(raw))
		}
		if n < math.MinInt32 || n > math.MaxInt32 {
			return nil, fmt.Errorf("Int cannot represent non 32-bit signed integer value: %s", inspect(raw))
		}
		return int32(n), nil
	}
	return nil, fmt.Errorf("unsupported scalar %s", typ)
}
