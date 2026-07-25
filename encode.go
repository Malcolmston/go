package yaml

import (
	"encoding"
	"encoding/base64"
	"fmt"
	"math"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Marshaler is implemented by types that choose their own YAML representation.
// The returned value is marshalled in place of the receiver; returning a *Node
// gives complete control over tag, style and comments.
type Marshaler interface {
	// MarshalYAML returns the value that should be encoded in place of the
	// receiver.
	MarshalYAML() (any, error)
}

var (
	marshalerType     = reflect.TypeOf((*Marshaler)(nil)).Elem()
	textMarshalerType = reflect.TypeOf((*encoding.TextMarshaler)(nil)).Elem()
)

// maxEncodeDepth bounds recursion so that a cyclic Go value fails with an error
// instead of overflowing the stack.
const maxEncodeDepth = 10000

type encoder struct{ depth int }

// marshal converts a Go value into a node tree.
func (e *encoder) marshal(v reflect.Value, flow bool) (*Node, error) {
	e.depth++
	defer func() { e.depth-- }()
	if e.depth > maxEncodeDepth {
		return nil, fmt.Errorf("%w: value nests too deeply (cycle?)", ErrUnsupportedType)
	}
	if !v.IsValid() {
		return &Node{Kind: ScalarNode, Tag: NullTag, Value: "null"}, nil
	}
	if v.Type() == nodeType {
		n := v.Interface().(Node)
		return &n, nil
	}
	if v.Kind() == reflect.Pointer && v.Type().Elem() == nodeType {
		if v.IsNil() {
			return &Node{Kind: ScalarNode, Tag: NullTag, Value: "null"}, nil
		}
		return v.Interface().(*Node), nil
	}
	if v.Type() == timeType {
		t := v.Interface().(time.Time)
		return &Node{Kind: ScalarNode, Tag: TimestampTag, Value: t.Format(time.RFC3339Nano)}, nil
	}
	if v.Type() == durationType {
		return &Node{Kind: ScalarNode, Tag: StringTag, Value: v.Interface().(time.Duration).String()}, nil
	}
	if m, ok := marshalerFor(v, marshalerType); ok {
		out, err := m.(Marshaler).MarshalYAML()
		if err != nil {
			return nil, err
		}
		if out == nil {
			return &Node{Kind: ScalarNode, Tag: NullTag, Value: "null"}, nil
		}
		return e.marshal(reflect.ValueOf(out), flow)
	}
	if m, ok := marshalerFor(v, textMarshalerType); ok {
		text, err := m.(encoding.TextMarshaler).MarshalText()
		if err != nil {
			return nil, err
		}
		return &Node{Kind: ScalarNode, Tag: StringTag, Value: string(text)}, nil
	}

	switch v.Kind() {
	case reflect.Pointer, reflect.Interface:
		if v.IsNil() {
			return &Node{Kind: ScalarNode, Tag: NullTag, Value: "null"}, nil
		}
		return e.marshal(v.Elem(), flow)
	case reflect.Bool:
		return scalarNode(BoolTag, strconv.FormatBool(v.Bool())), nil
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return scalarNode(IntTag, strconv.FormatInt(v.Int(), 10)), nil
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64, reflect.Uintptr:
		return scalarNode(IntTag, strconv.FormatUint(v.Uint(), 10)), nil
	case reflect.Float32, reflect.Float64:
		bits := 64
		if v.Kind() == reflect.Float32 {
			bits = 32
		}
		return scalarNode(FloatTag, formatFloat(v.Float(), bits)), nil
	case reflect.String:
		return scalarNode(StringTag, v.String()), nil
	case reflect.Slice, reflect.Array:
		if v.Kind() == reflect.Slice && v.Type().Elem().Kind() == reflect.Uint8 {
			return scalarNode(BinaryTag, base64.StdEncoding.EncodeToString(v.Bytes())), nil
		}
		if v.Kind() == reflect.Slice && v.IsNil() {
			return &Node{Kind: ScalarNode, Tag: NullTag, Value: "null"}, nil
		}
		n := &Node{Kind: SequenceNode, Tag: SequenceTag}
		if flow {
			n.Style = FlowStyle
		}
		for i := 0; i < v.Len(); i++ {
			item, err := e.marshal(v.Index(i), flow)
			if err != nil {
				return nil, err
			}
			n.Content = append(n.Content, item)
		}
		return n, nil
	case reflect.Map:
		if v.IsNil() {
			return &Node{Kind: ScalarNode, Tag: NullTag, Value: "null"}, nil
		}
		n := &Node{Kind: MappingNode, Tag: MappingTag}
		if flow {
			n.Style = FlowStyle
		}
		keys := v.MapKeys()
		sortValues(keys)
		for _, k := range keys {
			kn, err := e.marshal(k, flow)
			if err != nil {
				return nil, err
			}
			vn, err := e.marshal(v.MapIndex(k), flow)
			if err != nil {
				return nil, err
			}
			n.Content = append(n.Content, kn, vn)
		}
		return n, nil
	case reflect.Struct:
		return e.marshalStruct(v, flow)
	}
	return nil, fmt.Errorf("%w: %s", ErrUnsupportedType, v.Type())
}

func scalarNode(tag, value string) *Node {
	return &Node{Kind: ScalarNode, Tag: tag, Value: value}
}

// marshalerFor returns v (or its address) as an interface implementing iface.
func marshalerFor(v reflect.Value, iface reflect.Type) (any, bool) {
	if v.Kind() == reflect.Pointer && v.IsNil() {
		return nil, false
	}
	if v.Type().Implements(iface) {
		return v.Interface(), true
	}
	if v.CanAddr() && v.Addr().Type().Implements(iface) {
		return v.Addr().Interface(), true
	}
	return nil, false
}

func (e *encoder) marshalStruct(v reflect.Value, flow bool) (*Node, error) {
	sinfo, err := getStructInfo(v.Type())
	if err != nil {
		return nil, err
	}
	n := &Node{Kind: MappingNode, Tag: MappingTag}
	if flow {
		n.Style = FlowStyle
	}
	for _, field := range sinfo.FieldsList {
		fv, ok := fieldByIndex(v, field.Index)
		if !ok {
			continue
		}
		if field.OmitEmpty && isZeroValue(fv) {
			continue
		}
		vn, err := e.marshal(fv, flow || field.Flow)
		if err != nil {
			return nil, err
		}
		n.Content = append(n.Content, scalarNode(StringTag, field.Name), vn)
	}
	if sinfo.InlineMap >= 0 {
		m := v.Field(sinfo.InlineMap)
		if m.Len() > 0 {
			keys := m.MapKeys()
			sortValues(keys)
			for _, k := range keys {
				vn, err := e.marshal(m.MapIndex(k), flow)
				if err != nil {
					return nil, err
				}
				n.Content = append(n.Content, scalarNode(StringTag, k.String()), vn)
			}
		}
	}
	return n, nil
}

// fieldByIndex walks an index path, reporting false if a nil embedded pointer
// makes the field unreachable.
func fieldByIndex(v reflect.Value, index []int) (reflect.Value, bool) {
	for i, x := range index {
		if i > 0 {
			for v.Kind() == reflect.Pointer {
				if v.IsNil() {
					return reflect.Value{}, false
				}
				v = v.Elem()
			}
		}
		v = v.Field(x)
	}
	return v, true
}

// formatFloat renders a float the way the YAML core schema expects, including
// the .inf and .nan spellings.
func formatFloat(f float64, bits int) string {
	switch {
	case math.IsNaN(f):
		return ".nan"
	case math.IsInf(f, 1):
		return ".inf"
	case math.IsInf(f, -1):
		return "-.inf"
	}
	s := strconv.FormatFloat(f, 'g', -1, bits)
	if !strings.ContainsAny(s, ".eE") && !strings.Contains(s, "inf") {
		s += ".0"
	}
	// Go writes exponents as 1e+10; YAML readers accept that, but the canonical
	// core-schema spelling has no plus sign padding issues, so keep it as is.
	return s
}

// sortValues orders map keys so that encoding is deterministic: numbers first
// in numeric order, then strings in lexicographic order, then everything else.
func sortValues(vals []reflect.Value) {
	sort.SliceStable(vals, func(i, j int) bool {
		return lessValue(deref(vals[i]), deref(vals[j]))
	})
}

func deref(v reflect.Value) reflect.Value {
	for v.Kind() == reflect.Interface || v.Kind() == reflect.Pointer {
		if v.IsNil() {
			return v
		}
		v = v.Elem()
	}
	return v
}

func lessValue(a, b reflect.Value) bool {
	ra, rb := rankOf(a), rankOf(b)
	if ra != rb {
		return ra < rb
	}
	switch ra {
	case 1:
		return a.Int() < b.Int()
	case 2:
		return a.Uint() < b.Uint()
	case 3:
		return a.Float() < b.Float()
	case 4:
		return a.String() < b.String()
	case 5:
		return !a.Bool() && b.Bool()
	}
	return false
}

func rankOf(v reflect.Value) int {
	switch v.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return 1
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64, reflect.Uintptr:
		return 2
	case reflect.Float32, reflect.Float64:
		return 3
	case reflect.String:
		return 4
	case reflect.Bool:
		return 5
	}
	return 6
}

// Encode builds the node tree for v and stores it in n, replacing whatever the
// node held before. It is the inverse of Node.Decode.
func (n *Node) Encode(v any) error {
	e := &encoder{}
	out, err := e.marshal(reflect.ValueOf(v), false)
	if err != nil {
		return err
	}
	*n = *out
	return nil
}
