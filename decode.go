package yaml

import (
	"encoding"
	"encoding/base64"
	"fmt"
	"math"
	"reflect"
	"strconv"
	"time"
)

// defaultAliasBudget caps the number of nodes a single Decode call may visit.
// Alias expansion is the only way for the visited-node count to exceed the size
// of the input, so this is what stops "billion laughs" style documents.
const defaultAliasBudget = 1 << 21

// Unmarshaler is implemented by types that decode themselves from a YAML node.
// The node is the fully parsed subtree assigned to the value, with its tag,
// style and comments intact.
type Unmarshaler interface {
	// UnmarshalYAML decodes value into the receiver.
	UnmarshalYAML(value *Node) error
}

var (
	nodeType            = reflect.TypeOf(Node{})
	timeType            = reflect.TypeOf(time.Time{})
	durationType        = reflect.TypeOf(time.Duration(0))
	unmarshalerType     = reflect.TypeOf((*Unmarshaler)(nil)).Elem()
	textUnmarshalerType = reflect.TypeOf((*encoding.TextUnmarshaler)(nil)).Elem()
	mapStringAnyType    = reflect.TypeOf(map[string]any{})
	anySliceType        = reflect.TypeOf([]any{})
)

type decoder struct {
	terrors []string
	count   int
	budget  int
	fatal   error
}

func newDecoder() *decoder { return &decoder{budget: defaultAliasBudget} }

// finish converts the accumulated state into the error Decode should return.
func (d *decoder) finish() error {
	if d.fatal != nil {
		return d.fatal
	}
	if len(d.terrors) > 0 {
		return &TypeError{Errors: d.terrors}
	}
	return nil
}

func (d *decoder) terrorf(n *Node, out reflect.Value, format string, args ...any) {
	_ = out
	d.terrors = append(d.terrors, fmt.Sprintf("line %d: "+format, append([]any{n.Line}, args...)...))
}

func (d *decoder) typeError(n *Node, out reflect.Value) {
	tag := n.ShortTag()
	value := n.Value
	if n.Kind != ScalarNode {
		value = ""
	}
	if value != "" {
		d.terrors = append(d.terrors, fmt.Sprintf("line %d: cannot unmarshal %s `%s` into %s", n.Line, tag, value, out.Type()))
	} else {
		d.terrors = append(d.terrors, fmt.Sprintf("line %d: cannot unmarshal %s into %s", n.Line, tag, out.Type()))
	}
}

// unmarshal decodes n into out, returning whether a value was stored.
func (d *decoder) unmarshal(n *Node, out reflect.Value) bool {
	if d.fatal != nil || n == nil {
		return false
	}
	d.count++
	if d.count > d.budget {
		d.fatal = fmt.Errorf("%w: refusing to expand more than %d nodes", ErrAliasBomb, d.budget)
		return false
	}
	if out.Type() == nodeType || (out.Kind() == reflect.Pointer && out.Type().Elem() == nodeType) {
		_, unmarshaled, good := d.prepare(n, out)
		if unmarshaled {
			return good
		}
	}
	switch n.Kind {
	case DocumentNode:
		if len(n.Content) == 0 {
			return d.null(out)
		}
		return d.unmarshal(n.Content[0], out)
	case AliasNode:
		if n.Alias == nil {
			d.fatal = fmt.Errorf("%w %q", ErrUnknownAnchor, n.Value)
			return false
		}
		return d.unmarshal(n.Alias, out)
	}

	out, unmarshaled, good := d.prepare(n, out)
	if unmarshaled {
		return good
	}
	if d.fatal != nil {
		return false
	}

	switch n.Kind {
	case ScalarNode:
		return d.scalar(n, out)
	case SequenceNode:
		return d.sequence(n, out)
	case MappingNode:
		return d.mapping(n, out)
	}
	d.terrorf(n, out, "cannot decode node of unknown kind")
	return false
}

// null stores the zero value for a null node.
func (d *decoder) null(out reflect.Value) bool {
	if out.CanAddr() {
		switch out.Kind() {
		case reflect.Interface, reflect.Pointer, reflect.Map, reflect.Slice:
			out.Set(reflect.Zero(out.Type()))
			return true
		}
	}
	return false
}

// prepare dereferences pointers, allocates as needed and gives custom
// unmarshalers a chance to take over.
func (d *decoder) prepare(n *Node, out reflect.Value) (reflect.Value, bool, bool) {
	if out.Type() == nodeType {
		out.Set(reflect.ValueOf(*n))
		return out, true, true
	}
	if out.Kind() == reflect.Pointer && out.Type().Elem() == nodeType {
		if out.IsNil() {
			out.Set(reflect.New(nodeType))
		}
		out.Elem().Set(reflect.ValueOf(*n))
		return out, true, true
	}
	isNull := n.Kind == ScalarNode && n.ShortTag() == NullTag
	for {
		if out.Kind() != reflect.Pointer {
			break
		}
		if isNull {
			if out.CanSet() {
				out.Set(reflect.Zero(out.Type()))
			}
			return out, true, true
		}
		if out.IsNil() {
			if !out.CanSet() {
				break
			}
			out.Set(reflect.New(out.Type().Elem()))
		}
		if out.Type().Implements(unmarshalerType) {
			u := out.Interface().(Unmarshaler)
			return out, true, d.callUnmarshaler(n, u)
		}
		if n.Kind == ScalarNode && out.Type().Implements(textUnmarshalerType) {
			u := out.Interface().(encoding.TextUnmarshaler)
			return out, true, d.callTextUnmarshaler(n, u)
		}
		out = out.Elem()
	}
	if out.CanAddr() {
		addr := out.Addr()
		if addr.Type().Implements(unmarshalerType) {
			u := addr.Interface().(Unmarshaler)
			return out, true, d.callUnmarshaler(n, u)
		}
		if n.Kind == ScalarNode && addr.Type().Implements(textUnmarshalerType) && n.ShortTag() != NullTag {
			u := addr.Interface().(encoding.TextUnmarshaler)
			return out, true, d.callTextUnmarshaler(n, u)
		}
	}
	return out, false, false
}

func (d *decoder) callUnmarshaler(n *Node, u Unmarshaler) bool {
	if err := u.UnmarshalYAML(n); err != nil {
		var te *TypeError
		if ok := asTypeError(err, &te); ok {
			d.terrors = append(d.terrors, te.Errors...)
			return false
		}
		d.fatal = err
		return false
	}
	return true
}

func (d *decoder) callTextUnmarshaler(n *Node, u encoding.TextUnmarshaler) bool {
	if err := u.UnmarshalText([]byte(n.Value)); err != nil {
		d.terrors = append(d.terrors, fmt.Sprintf("line %d: %s", n.Line, err.Error()))
		return false
	}
	return true
}

func asTypeError(err error, target **TypeError) bool {
	for err != nil {
		if te, ok := err.(*TypeError); ok {
			*target = te
			return true
		}
		u, ok := err.(interface{ Unwrap() error })
		if !ok {
			return false
		}
		err = u.Unwrap()
	}
	return false
}

// --- scalars ---------------------------------------------------------------

// scalarValue resolves a scalar node to a Go value honouring any explicit tag.
func (d *decoder) scalarValue(n *Node) (tag string, value any, ok bool) {
	tag = n.Tag
	if tag == "" || tag == "!" {
		t, v := resolveScalar(n.Value, n.Style)
		return t, v, true
	}
	switch tag {
	case StringTag:
		return tag, n.Value, true
	case BinaryTag:
		data, err := base64.StdEncoding.DecodeString(n.Value)
		if err != nil {
			return tag, nil, false
		}
		return tag, string(data), true
	case NullTag:
		return tag, nil, true
	case BoolTag:
		switch n.Value {
		case "true", "True", "TRUE":
			return tag, true, true
		case "false", "False", "FALSE":
			return tag, false, true
		}
		return tag, nil, false
	case IntTag:
		if v, ok := parseInt(n.Value); ok {
			return tag, v, true
		}
		if f, ok := parseFloat(n.Value); ok {
			return tag, int(f), true
		}
		return tag, nil, false
	case FloatTag:
		if f, ok := parseFloat(n.Value); ok {
			return tag, f, true
		}
		if v, ok := parseInt(n.Value); ok {
			switch x := v.(type) {
			case int:
				return tag, float64(x), true
			case uint64:
				return tag, float64(x), true
			case float64:
				return tag, x, true
			}
		}
		return tag, nil, false
	case TimestampTag:
		if t, ok := parseTimestamp(n.Value); ok {
			return tag, t, true
		}
		return tag, n.Value, true
	}
	// Unknown or custom tag: fall back to the core schema for the text.
	_, v := resolveScalar(n.Value, n.Style)
	return tag, v, true
}

func (d *decoder) scalar(n *Node, out reflect.Value) bool {
	tag, resolved, ok := d.scalarValue(n)
	if !ok {
		d.terrors = append(d.terrors, fmt.Sprintf("line %d: cannot decode %s value `%s`", n.Line, tag, n.Value))
		return false
	}
	if resolved == nil {
		return d.null(out)
	}

	if out.Type() == timeType {
		if t, ok := resolved.(time.Time); ok {
			out.Set(reflect.ValueOf(t))
			return true
		}
		if s, ok := resolved.(string); ok {
			if t, ok := parseTimestamp(s); ok {
				out.Set(reflect.ValueOf(t))
				return true
			}
		}
		d.typeError(n, out)
		return false
	}
	if out.Type() == durationType {
		if s, ok := resolved.(string); ok {
			dur, err := time.ParseDuration(s)
			if err != nil {
				d.terrors = append(d.terrors, fmt.Sprintf("line %d: invalid duration %q", n.Line, s))
				return false
			}
			out.SetInt(int64(dur))
			return true
		}
	}

	switch out.Kind() {
	case reflect.String:
		if tag == BinaryTag {
			out.SetString(resolved.(string))
			return true
		}
		out.SetString(n.Value)
		return true

	case reflect.Interface:
		if out.NumMethod() > 0 {
			d.typeError(n, out)
			return false
		}
		out.Set(reflect.ValueOf(resolved))
		return true

	case reflect.Bool:
		if b, ok := resolved.(bool); ok {
			out.SetBool(b)
			return true
		}

	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		switch v := resolved.(type) {
		case int:
			if !out.OverflowInt(int64(v)) {
				out.SetInt(int64(v))
				return true
			}
		case uint64:
			if v <= math.MaxInt64 && !out.OverflowInt(int64(v)) {
				out.SetInt(int64(v))
				return true
			}
		case float64:
			if v == math.Trunc(v) && !out.OverflowInt(int64(v)) {
				out.SetInt(int64(v))
				return true
			}
		case string:
			if i, err := strconv.ParseInt(v, 0, 64); err == nil && !out.OverflowInt(i) {
				out.SetInt(i)
				return true
			}
		}

	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64, reflect.Uintptr:
		switch v := resolved.(type) {
		case int:
			if v >= 0 && !out.OverflowUint(uint64(v)) {
				out.SetUint(uint64(v))
				return true
			}
		case uint64:
			if !out.OverflowUint(v) {
				out.SetUint(v)
				return true
			}
		case float64:
			if v >= 0 && v == math.Trunc(v) && !out.OverflowUint(uint64(v)) {
				out.SetUint(uint64(v))
				return true
			}
		}

	case reflect.Float32, reflect.Float64:
		switch v := resolved.(type) {
		case int:
			out.SetFloat(float64(v))
			return true
		case uint64:
			out.SetFloat(float64(v))
			return true
		case float64:
			out.SetFloat(v)
			return true
		}

	case reflect.Slice:
		if out.Type().Elem().Kind() == reflect.Uint8 {
			s, ok := resolved.(string)
			if !ok {
				break
			}
			if tag == BinaryTag {
				out.SetBytes([]byte(s))
				return true
			}
			data, err := base64.StdEncoding.DecodeString(s)
			if err == nil {
				out.SetBytes(data)
			} else {
				out.SetBytes([]byte(s))
			}
			return true
		}
	}
	d.typeError(n, out)
	return false
}

// parseTimestamp accepts the timestamp formats of the YAML timestamp type.
func parseTimestamp(s string) (time.Time, bool) {
	formats := []string{
		time.RFC3339Nano,
		"2006-1-2T15:4:5.999999999Z07:00",
		"2006-1-2 15:4:5.999999999",
		"2006-1-2",
	}
	for _, f := range formats {
		if t, err := time.Parse(f, s); err == nil {
			return t, true
		}
	}
	return time.Time{}, false
}

// --- sequences -------------------------------------------------------------

func (d *decoder) sequence(n *Node, out reflect.Value) bool {
	l := len(n.Content)
	var iface reflect.Value
	switch out.Kind() {
	case reflect.Slice:
		out.Set(reflect.MakeSlice(out.Type(), l, l))
	case reflect.Array:
		if l != out.Len() {
			d.terrors = append(d.terrors, fmt.Sprintf("line %d: invalid array: want %d elements but got %d", n.Line, out.Len(), l))
			return false
		}
	case reflect.Interface:
		if out.NumMethod() > 0 {
			d.typeError(n, out)
			return false
		}
		iface = out
		out = reflect.New(anySliceType).Elem()
		out.Set(reflect.MakeSlice(anySliceType, l, l))
	default:
		d.typeError(n, out)
		return false
	}
	et := out.Type().Elem()
	j := 0
	for i := 0; i < l; i++ {
		e := reflect.New(et).Elem()
		if ok := d.unmarshal(n.Content[i], e); ok {
			out.Index(j).Set(e)
			j++
		}
	}
	if out.Kind() != reflect.Array {
		out.Set(out.Slice(0, j))
	}
	if iface.IsValid() {
		iface.Set(out)
	}
	return true
}

// --- mappings --------------------------------------------------------------

// mappingPairs returns the key/value pairs of a mapping with merge keys ("<<")
// expanded. Explicit keys win over merged ones, and earlier merge sources win
// over later ones, as specified by the merge key type.
func (d *decoder) mappingPairs(n *Node) []*Node {
	hasMerge := false
	for i := 0; i+1 < len(n.Content); i += 2 {
		if isMergeKey(n.Content[i]) {
			hasMerge = true
			break
		}
	}
	if !hasMerge {
		return n.Content
	}
	seen := map[string]bool{}
	var out []*Node
	add := func(k, v *Node) {
		id := nodeKeyID(k)
		if seen[id] {
			return
		}
		seen[id] = true
		out = append(out, k, v)
	}
	var merges []*Node
	for i := 0; i+1 < len(n.Content); i += 2 {
		k, v := n.Content[i], n.Content[i+1]
		if isMergeKey(k) {
			merges = append(merges, v)
			continue
		}
		add(k, v)
	}
	var expand func(v *Node, depth int)
	expand = func(v *Node, depth int) {
		if v == nil || depth > 100 || d.fatal != nil {
			return
		}
		d.count++
		if d.count > d.budget {
			d.fatal = fmt.Errorf("%w: refusing to expand more than %d nodes", ErrAliasBomb, d.budget)
			return
		}
		v = v.resolved()
		switch v.Kind {
		case MappingNode:
			for _, kv := range chunk2(d.mappingPairs(v)) {
				add(kv[0], kv[1])
			}
		case SequenceNode:
			for _, item := range v.Content {
				expand(item, depth+1)
			}
		}
	}
	for _, m := range merges {
		expand(m, 0)
	}
	return out
}

func chunk2(content []*Node) [][2]*Node {
	var out [][2]*Node
	for i := 0; i+1 < len(content); i += 2 {
		out = append(out, [2]*Node{content[i], content[i+1]})
	}
	return out
}

// nodeKeyID produces a comparable identity for a mapping key node.
func nodeKeyID(n *Node) string {
	n = n.resolved()
	if n == nil {
		return "?"
	}
	if n.Kind == ScalarNode {
		return n.ShortTag() + "\x00" + n.Value
	}
	return fmt.Sprintf("%p", n)
}

func (d *decoder) mapping(n *Node, out reflect.Value) bool {
	content := d.mappingPairs(n)
	if d.fatal != nil {
		return false
	}
	switch out.Kind() {
	case reflect.Struct:
		return d.mappingStruct(n, content, out)
	case reflect.Map:
	case reflect.Interface:
		if out.NumMethod() > 0 {
			d.typeError(n, out)
			return false
		}
		iface := out
		v := d.mappingAny(n, content)
		if !v.IsValid() {
			return false
		}
		iface.Set(v)
		return true
	default:
		d.typeError(n, out)
		return false
	}

	mt := out.Type()
	kt, et := mt.Key(), mt.Elem()
	if out.IsNil() {
		out.Set(reflect.MakeMap(mt))
	}
	for _, kv := range chunk2(content) {
		k := reflect.New(kt).Elem()
		if !d.unmarshal(kv[0], k) {
			continue
		}
		v := reflect.New(et).Elem()
		if d.unmarshal(kv[1], v) {
			out.SetMapIndex(k, v)
		}
	}
	return true
}

// mappingAny decodes a mapping into map[string]any where possible, falling back
// to map[any]any when a key is not a string.
func (d *decoder) mappingAny(n *Node, content []*Node) reflect.Value {
	stringKeys := true
	for _, kv := range chunk2(content) {
		k := kv[0].resolved()
		if k == nil || k.Kind != ScalarNode || k.ShortTag() != StringTag {
			stringKeys = false
			break
		}
	}
	if stringKeys {
		m := reflect.MakeMap(mapStringAnyType)
		for _, kv := range chunk2(content) {
			var key string
			kv0 := kv[0].resolved()
			key = kv0.Value
			v := reflect.New(anyType).Elem()
			if d.unmarshal(kv[1], v) {
				m.SetMapIndex(reflect.ValueOf(key), v)
			}
		}
		return m
	}
	mt := reflect.MapOf(anyType, anyType)
	m := reflect.MakeMap(mt)
	for _, kv := range chunk2(content) {
		k := reflect.New(anyType).Elem()
		if !d.unmarshal(kv[0], k) {
			continue
		}
		if !k.Elem().IsValid() || k.Elem().Type().Comparable() {
			v := reflect.New(anyType).Elem()
			if d.unmarshal(kv[1], v) {
				m.SetMapIndex(k, v)
			}
			continue
		}
		d.terrors = append(d.terrors, fmt.Sprintf("line %d: invalid map key: %v", n.Line, k.Elem().Type()))
	}
	return m
}

var anyType = reflect.TypeOf((*any)(nil)).Elem()

func (d *decoder) mappingStruct(n *Node, content []*Node, out reflect.Value) bool {
	sinfo, err := getStructInfo(out.Type())
	if err != nil {
		d.fatal = err
		return false
	}
	var inlineMap reflect.Value
	var elemType reflect.Type
	if sinfo.InlineMap != -1 {
		inlineMap = out.Field(sinfo.InlineMap)
		if inlineMap.IsNil() {
			inlineMap.Set(reflect.MakeMap(inlineMap.Type()))
		}
		elemType = inlineMap.Type().Elem()
	}
	for _, kv := range chunk2(content) {
		kn := kv[0].resolved()
		var name string
		if kn != nil && kn.Kind == ScalarNode {
			name = kn.Value
		} else {
			var s string
			ks := reflect.ValueOf(&s).Elem()
			if !d.unmarshal(kv[0], ks) {
				continue
			}
			name = s
		}
		if field, ok := sinfo.FieldsMap[name]; ok {
			var fv reflect.Value
			if len(field.Index) > 1 {
				fv = out.FieldByIndex(field.Index)
			} else {
				fv = out.Field(field.Index[0])
			}
			d.unmarshal(kv[1], fv)
			continue
		}
		if inlineMap.IsValid() {
			ev := reflect.New(elemType).Elem()
			if d.unmarshal(kv[1], ev) {
				inlineMap.SetMapIndex(reflect.ValueOf(name), ev)
			}
		}
	}
	return true
}

// Decode decodes the node and its children into v, which must be a non-nil
// pointer. It is the entry point used by Unmarshal for each document, and it
// may also be called on any subtree obtained from a previously decoded Node.
func (n *Node) Decode(v any) error {
	rv := reflect.ValueOf(v)
	if rv.Kind() != reflect.Pointer || rv.IsNil() {
		return ErrInvalidUnmarshal
	}
	d := newDecoder()
	d.unmarshal(n, rv.Elem())
	return d.finish()
}
