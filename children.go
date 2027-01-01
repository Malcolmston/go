package react

import (
	"fmt"
	"reflect"
	"strconv"
	"strings"
)

// React.Children traverses the opaque input shape, not the filtered render
// list. Null and boolean slots inside a collection are visited as nil;
// nested arrays contribute path segments and fragments are opaque elements.
// NormalizeChildren and Props.Children remain the rendered-leaf conveniences.
const childrenKeyPrefix = "."

var childKeyEscaper = strings.NewReplacer("=", "=0", ":", "=2")

func childKeySegment(child Node, index int) string {
	if el, ok := child.(*Element); ok && el != nil && el.Key != "" {
		key := childKeyEscaper.Replace(el.Key)
		return "$" + key
	}
	return strconv.FormatInt(int64(index), 36)
}

func childrenSourceKey(child Node, i int) string {
	return childrenKeyPrefix + childKeySegment(child, i)
}

// escapeMappedPrefix distinguishes an author's slashes from the separator
// between the mapped key and the source path.
func escapeMappedPrefix(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		b.WriteByte(s[i])
		if s[i] == '/' && (i+1 == len(s) || s[i+1] != '/') {
			b.WriteByte('/')
		}
	}
	return b.String()
}

func nilChild(n Node) bool {
	if n == nil {
		return true
	}
	el, ok := n.(*Element)
	return ok && el == nil
}

func collection(n Node) (reflect.Value, bool) {
	if n == nil {
		return reflect.Value{}, false
	}
	v := reflect.ValueOf(n)
	return v, v.Kind() == reflect.Slice || v.Kind() == reflect.Array
}

func walkChildren(raw Node, visit func(Node, string)) {
	if nilChild(raw) {
		return
	}
	walkChild(raw, "", visit)
}

// walkChild retains structural indexes, including holes, rather than deriving
// them from a flattened array. A fragment is already an element and is not
// descended into.
func walkChild(n Node, path string, visit func(Node, string)) {
	if seq, ok := collection(n); ok {
		for i := 0; i < seq.Len(); i++ {
			child := seq.Index(i).Interface()
			part := childKeySegment(child, i)
			if path == "" {
				walkChild(child, childrenKeyPrefix+part, visit)
			} else {
				walkChild(child, path+":"+part, visit)
			}
		}
		return
	}
	if path == "" {
		path = childrenSourceKey(n, 0)
	}
	if nilChild(n) {
		visit(nil, path)
		return
	}
	switch reflect.ValueOf(n).Kind() {
	case reflect.Bool:
		visit(nil, path)
	case reflect.String, reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64, reflect.Float32, reflect.Float64:
		visit(n, path)
	default:
		switch n.(type) {
		case *Element, fmt.Stringer:
			visit(n, path)
		default:
			panic(fmt.Sprintf("react: unsupported child value %T", n))
		}
	}
}

func childrenWithKey(el *Element, key string) *Element {
	clone := *el
	clone.Key = key
	return &clone
}

// ChildrenToSlice mirrors React.Children.toArray: it omits empty child slots,
// flattens nested arrays and assigns escaped, structural keys to elements.
// Input elements and their props are not mutated. The returned slice is nonnil.
func ChildrenToSlice(children Node) []Node {
	return ChildrenMap(children, func(child Node, _ int) Node { return child })
}

// ChildrenToArray is the React-name alias of ChildrenToSlice.
func ChildrenToArray(children Node) []Node { return ChildrenToSlice(children) }

// ChildrenCount counts input slots rather than rendered leaves. A nil root is
// empty; a boolean root or a nil/boolean array entry counts as one. Use
// len(NormalizeChildren(children)) to count renderable leaves instead.
func ChildrenCount(children Node) int {
	count := 0
	walkChildren(children, func(Node, string) { count++ })
	return count
}

// ChildrenForEach invokes fn for every input slot in traversal order. Empty
// slots are represented by nil. A nil callback is a Go convenience/no-op.
func ChildrenForEach(children Node, fn func(child Node, i int)) {
	if fn == nil {
		return
	}
	i := 0
	walkChildren(children, func(n Node, _ string) {
		fn(n, i)
		i++
	})
}

// ChildrenMap transforms the opaque children input. Nil mapped results are
// omitted, mapped collections are flattened, and element keys incorporate
// both the source path and a distinct mapper key. As in React, a direct boolean
// mapper result is retained, though it renders as nothing. A nil input or
// callback returns an empty nonnil Go slice.
func ChildrenMap(children Node, fn func(child Node, i int) Node) []Node {
	out := []Node{}
	if fn == nil {
		return out
	}
	i := 0
	walkChildren(children, func(n Node, source string) {
		result := fn(n, i)
		i++
		if _, ok := collection(result); ok {
			prefix := escapeMappedPrefix(source) + "/"
			walkChildren(result, func(child Node, nestedPath string) {
				if child == nil {
					return
				}
				if el, ok := child.(*Element); ok {
					out = append(out, childrenWithKey(el, prefix+nestedPath))
				} else {
					out = append(out, child)
				}
			})
			return
		}
		if nilChild(result) {
			return
		}
		if el, ok := result.(*Element); ok {
			key := source
			inKey := ""
			if original, ok := n.(*Element); ok && original != nil {
				inKey = original.Key
			}
			if el.Key != "" && el.Key != inKey {
				key = escapeMappedPrefix(el.Key) + "/" + source
			}
			out = append(out, childrenWithKey(el, key))
			return
		}
		out = append(out, result)
	})
	return out
}

// ChildrenOnly requires the raw input to be an element, as React.Children.only
// does. An array containing one element is not an element. Go reports misuse
// as an error rather than throwing.
func ChildrenOnly(children Node) (*Element, error) {
	if el, ok := children.(*Element); ok && el != nil {
		return el, nil
	}
	return nil, fmt.Errorf("react: ChildrenOnly expected exactly one element, got %T", children)
}
