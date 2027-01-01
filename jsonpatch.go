// Package jsonpatch implements RFC 6901 JSON pointers and RFC 6902 patches,
// with an API inspired by fast-json-patch.
package jsonpatch

import (
	"encoding/json"
	"fmt"
	"math/big"
	"reflect"
	"sort"
	"strconv"
	"strings"
)

// Operation is a single JSON Patch operation. Value is required for add,
// replace and test (nil represents an explicit JSON null). From is used for
// copy and move. An empty Path is the root pointer.
type Operation struct {
	Op    string `json:"op"`
	Path  string `json:"path"`
	From  string `json:"from,omitempty"`
	Value any    `json:"value,omitempty"`

	decoded, hasPath, hasFrom, hasValue bool
}

// UnmarshalJSON preserves absent versus explicit null values and absent paths.
func (op *Operation) UnmarshalJSON(data []byte) error {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	*op = Operation{decoded: true}
	if raw == nil {
		return fmt.Errorf("operation must be a JSON object")
	}
	for _, item := range []struct {
		key  string
		dest *string
	}{{"op", &op.Op}, {"path", &op.Path}, {"from", &op.From}} {
		if v, ok := raw[item.key]; ok {
			if string(v) == "null" || json.Unmarshal(v, item.dest) != nil {
				return fmt.Errorf("operation %s must be a string", item.key)
			}
		}
	}
	_, op.hasPath = raw["path"]
	_, op.hasFrom = raw["from"]
	if v, ok := raw["value"]; ok {
		op.hasValue = true
		d := json.NewDecoder(strings.NewReader(string(v)))
		d.UseNumber()
		if err := d.Decode(&op.Value); err != nil {
			return err
		}
	}
	return nil
}

// MarshalJSON emits required value even if nil and required from even if it
// points to the root.
func (op Operation) MarshalJSON() ([]byte, error) {
	out := map[string]any{"op": op.Op}
	if !op.decoded || op.hasPath {
		out["path"] = op.Path
	}
	if op.decoded && op.hasFrom || !op.decoded && (op.Op == "move" || op.Op == "copy" || op.From != "") {
		out["from"] = op.From
	}
	if op.decoded && op.hasValue || !op.decoded && (op.Op == "add" || op.Op == "replace" || op.Op == "test" || op.Value != nil) {
		out["value"] = op.Value
	}
	return json.Marshal(out)
}

// PatchError identifies the failed operation and its category. Index is -1 for
// failures outside a patch. Error messages are not intended to match upstream
// byte-for-byte.
type PatchError struct {
	Name      string    `json:"name"`
	Index     int       `json:"index"`
	Operation Operation `json:"operation"`
	Message   string    `json:"message"`
}

func (e *PatchError) Error() string {
	return fmt.Sprintf("%s (operation %d): %s", e.Name, e.Index, e.Message)
}

func fail(name, message string) *PatchError {
	return &PatchError{Name: name, Index: -1, Message: message}
}

func annotate(err error, i int, op Operation) error {
	if e, ok := err.(*PatchError); ok {
		e.Index, e.Operation = i, op
	}
	return err
}

// Options controls document mutation. Validation is always enabled. By
// default, ApplyPatch leaves the input and patch values unchanged.
type Options struct {
	MutateDocument bool
}

// OperationResult records an operation's outcome. A snapshot of the document
// after that operation is returned, rather than a mutable reference.
type OperationResult struct {
	NewDocument any
	Removed     any
	HasRemoved  bool
	Test        *bool
	Index       *int // set for add to an array
}

// PatchResult contains a final document and results in operation order.
type PatchResult struct {
	NewDocument any
	Results     []OperationResult
}

// ApplyPatch validates and applies a patch in order. For root replacement and
// slice resizing, callers must use the returned NewDocument.
func ApplyPatch(document any, patch []Operation, options ...Options) (PatchResult, error) {
	var result PatchResult
	if len(options) > 1 {
		return result, fmt.Errorf("only one Options value may be provided")
	}
	if err := checkJSON(document); err != nil {
		return result, err
	}
	mutate := len(options) == 1 && options[0].MutateDocument
	current := document
	if !mutate {
		current = clone(current)
	}
	result.Results = make([]OperationResult, 0, len(patch))
	for i, op := range patch {
		if err := validateStructure(op); err != nil {
			return PatchResult{}, annotate(err, i, op)
		}
		next, item, err := applyOne(current, op)
		if err != nil {
			return PatchResult{}, annotate(err, i, op)
		}
		current = next
		item.NewDocument = clone(current)
		if item.HasRemoved {
			item.Removed = clone(item.Removed)
		}
		result.Results = append(result.Results, item)
	}
	result.NewDocument = current
	return result, nil
}

// ApplyOperation applies a single operation using ApplyPatch.
func ApplyOperation(document any, op Operation, options ...Options) (OperationResult, error) {
	result, err := ApplyPatch(document, []Operation{op}, options...)
	if err != nil {
		return OperationResult{}, err
	}
	item := result.Results[0]
	item.NewDocument = result.NewDocument
	return item, nil
}

// Validate checks the patch syntax, and optionally applies it to a copy of
// one supplied document to check its paths and tests.
func Validate(patch []Operation, document ...any) error {
	switch len(document) {
	case 0:
		for i, op := range patch {
			if err := validateStructure(op); err != nil {
				return annotate(err, i, op)
			}
		}
	case 1:
		_, err := ApplyPatch(document[0], patch)
		return err
	default:
		return fmt.Errorf("only one validation document may be supplied")
	}
	return nil
}

// GetValueByPointer returns the JSON value at the pointer.
func GetValueByPointer(document any, pointer string) (any, error) {
	if err := checkJSON(document); err != nil {
		return nil, err
	}
	path, err := parsePointer(pointer)
	if err != nil {
		return nil, err
	}
	return get(document, path)
}

func validateStructure(op Operation) error {
	switch op.Op {
	case "add", "remove", "replace", "move", "copy", "test":
	default:
		return fail("OPERATION_OP_INVALID", "unknown operation")
	}
	if op.decoded && !op.hasPath {
		return fail("OPERATION_PATH_INVALID", "path is missing")
	}
	if _, err := parsePointer(op.Path); err != nil {
		return err
	}
	switch op.Op {
	case "add", "replace", "test":
		if op.decoded && !op.hasValue {
			return fail("OPERATION_VALUE_REQUIRED", "value is missing")
		}
		if err := checkJSON(op.Value); err != nil {
			return err
		}
	case "move", "copy":
		if op.decoded && !op.hasFrom {
			return fail("OPERATION_FROM_REQUIRED", "from is missing")
		}
		if _, err := parsePointer(op.From); err != nil {
			return err
		}
	}
	return nil
}

// EscapePointerSegment escapes an object key for inclusion in a JSON pointer.
func EscapePointerSegment(key string) string {
	return strings.ReplaceAll(strings.ReplaceAll(key, "~", "~0"), "/", "~1")
}

func parsePointer(pointer string) ([]string, error) {
	if pointer == "" {
		return nil, nil
	}
	if !strings.HasPrefix(pointer, "/") {
		return nil, fail("OPERATION_PATH_INVALID", "pointer must begin with /")
	}
	raw := strings.Split(pointer[1:], "/")
	for i, segment := range raw {
		var b strings.Builder
		for j := 0; j < len(segment); j++ {
			if segment[j] != '~' {
				b.WriteByte(segment[j])
				continue
			}
			j++
			if j >= len(segment) {
				return nil, fail("OPERATION_PATH_INVALID", "invalid pointer escape")
			}
			switch segment[j] {
			case '0':
				b.WriteByte('~')
			case '1':
				b.WriteByte('/')
			default:
				return nil, fail("OPERATION_PATH_INVALID", "invalid pointer escape")
			}
		}
		raw[i] = b.String()
		// Match upstream's guarded key policy even though Go maps have no
		// JavaScript prototypes.
		if raw[i] == "__proto__" || i > 0 && raw[i] == "prototype" && raw[i-1] == "constructor" {
			return nil, fail("OPERATION_PATH_INVALID", "disallowed pointer segment")
		}
	}
	return raw, nil
}

func arrayIndex(part string, length int, add bool) (int, error) {
	if part == "-" && add {
		return length, nil
	}
	invalid := func() (int, error) {
		name := "OPERATION_PATH_UNRESOLVABLE"
		if add {
			name = "OPERATION_PATH_ILLEGAL_ARRAY_INDEX"
		}
		return 0, fail(name, "invalid array index")
	}
	if part == "" || len(part) > 1 && part[0] == '0' {
		return invalid()
	}
	for i := 0; i < len(part); i++ {
		if part[i] < '0' || part[i] > '9' {
			return invalid()
		}
	}
	index, err := strconv.Atoi(part)
	if err != nil {
		return 0, fail("OPERATION_VALUE_OUT_OF_BOUNDS", "array index is too large")
	}
	if index > length && add {
		return 0, fail("OPERATION_VALUE_OUT_OF_BOUNDS", "array index is out of bounds")
	}
	if index >= length && !add {
		return 0, fail("OPERATION_PATH_UNRESOLVABLE", "array index does not exist")
	}
	return index, nil
}

func get(document any, path []string) (any, error) {
	current := document
	for _, key := range path {
		switch node := current.(type) {
		case map[string]any:
			value, ok := node[key]
			if !ok {
				return nil, fail("OPERATION_PATH_UNRESOLVABLE", "missing object member")
			}
			current = value
		case []any:
			i, err := arrayIndex(key, len(node), false)
			if err != nil {
				return nil, err
			}
			current = node[i]
		default:
			return nil, fail("OPERATION_PATH_UNRESOLVABLE", "cannot descend into scalar")
		}
	}
	return current, nil
}

// change returns the possibly replaced node. Descendant changes are assigned
// to their parent so Go slice resizing works correctly.
func change(node any, path []string, action string, value any) (any, any, bool, error) {
	if len(path) == 0 {
		switch action {
		case "add":
			return value, nil, false, nil
		case "replace":
			return value, node, true, nil
		case "remove":
			return nil, node, true, nil
		}
	}
	key := path[0]
	switch object := node.(type) {
	case map[string]any:
		if object == nil {
			return nil, nil, false, fail("OPERATION_PATH_UNRESOLVABLE", "cannot modify null")
		}
		previous, exists := object[key]
		if len(path) > 1 {
			if !exists {
				name := "OPERATION_PATH_UNRESOLVABLE"
				if action == "add" {
					name = "OPERATION_PATH_CANNOT_ADD"
				}
				return nil, nil, false, fail(name, "missing parent")
			}
			next, removed, hadRemoved, err := change(previous, path[1:], action, value)
			if err != nil {
				return nil, nil, false, err
			}
			object[key] = next
			return object, removed, hadRemoved, nil
		}
		switch action {
		case "add":
			object[key] = value
			return object, nil, false, nil
		case "replace":
			if exists {
				object[key] = value
				return object, previous, true, nil
			}
		case "remove":
			if exists {
				delete(object, key)
				return object, previous, true, nil
			}
		}
	case []any:
		if object == nil {
			return nil, nil, false, fail("OPERATION_PATH_UNRESOLVABLE", "cannot modify null")
		}
		index, err := arrayIndex(key, len(object), len(path) == 1 && action == "add")
		if err != nil {
			return nil, nil, false, err
		}
		if len(path) > 1 {
			next, removed, hadRemoved, err := change(object[index], path[1:], action, value)
			if err != nil {
				return nil, nil, false, err
			}
			object[index] = next
			return object, removed, hadRemoved, nil
		}
		switch action {
		case "add":
			object = append(object, nil)
			copy(object[index+1:], object[index:])
			object[index] = value
			return object, nil, false, nil
		case "replace":
			removed := object[index]
			object[index] = value
			return object, removed, true, nil
		case "remove":
			removed := object[index]
			copy(object[index:], object[index+1:])
			object[len(object)-1] = nil
			return object[:len(object)-1], removed, true, nil
		}
	}
	return nil, nil, false, fail("OPERATION_PATH_UNRESOLVABLE", "missing target or parent")
}

func applyOne(document any, op Operation) (any, OperationResult, error) {
	var result OperationResult
	path, err := parsePointer(op.Path)
	if err != nil {
		return nil, result, err
	}
	if op.Op == "test" {
		value, err := get(document, path)
		if err != nil {
			return nil, result, fail("TEST_OPERATION_FAILED", "target not found")
		}
		passed := equal(value, op.Value)
		if !passed {
			return nil, result, fail("TEST_OPERATION_FAILED", "values differ")
		}
		result.Test = &passed
		return document, result, nil
	}
	if op.Op == "copy" || op.Op == "move" {
		from, err := parsePointer(op.From)
		if err != nil {
			return nil, result, err
		}
		value, err := get(document, from)
		if err != nil {
			return nil, result, fail("OPERATION_FROM_UNRESOLVABLE", err.Error())
		}
		if op.Op == "move" {
			if len(from) < len(path) && samePath(from, path[:len(from)]) {
				return nil, result, fail("OPERATION_PATH_INVALID", "cannot move a value into its own child")
			}
			if previous, getErr := get(document, path); getErr == nil {
				result.Removed, result.HasRemoved = clone(previous), true
			}
			document, _, _, err = change(document, from, "remove", nil)
			if err != nil {
				return nil, result, err
			}
		} else {
			value = clone(value)
		}
		next, _, _, err := change(document, path, "add", value)
		return next, result, err
	}
	if op.Op == "add" && len(path) > 0 {
		parent, getErr := get(document, path[:len(path)-1])
		if arr, ok := parent.([]any); getErr == nil && ok {
			i, indexErr := arrayIndex(path[len(path)-1], len(arr), true)
			if indexErr == nil {
				result.Index = &i
			}
		}
	}
	next, removed, hadRemoved, err := change(document, path, op.Op, clone(op.Value))
	result.Removed, result.HasRemoved = removed, hadRemoved
	return next, result, err
}

func samePath(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

// checkJSON rejects unsupported Go containers, cyclic references, non-finite
// numbers, and invalid json.Number values. Marshal detects cycles before the
// shape walk below.
func checkJSON(value any) error {
	if _, err := json.Marshal(value); err != nil {
		return fail("INVALID_JSON_VALUE", err.Error())
	}
	var visit func(any) bool
	visit = func(v any) bool {
		switch n := v.(type) {
		case nil, bool, string, json.Number,
			float64, float32, int, int8, int16, int32, int64,
			uint, uint8, uint16, uint32, uint64:
			return true
		case map[string]any:
			for _, item := range n {
				if !visit(item) {
					return false
				}
			}
			return true
		case []any:
			for _, item := range n {
				if !visit(item) {
					return false
				}
			}
			return true
		default:
			return false
		}
	}
	if !visit(value) {
		return fail("INVALID_JSON_VALUE", "use map[string]any, []any and JSON scalar values")
	}
	return nil
}

func clone(value any) any {
	switch obj := value.(type) {
	case map[string]any:
		if obj == nil {
			return nil
		}
		out := make(map[string]any, len(obj))
		for key, item := range obj {
			out[key] = clone(item)
		}
		return out
	case []any:
		if obj == nil {
			return nil
		}
		out := make([]any, len(obj))
		for i, item := range obj {
			out[i] = clone(item)
		}
		return out
	default:
		return value
	}
}

// DeepClone copies the standard JSON representation accepted by ApplyPatch.
func DeepClone(value any) (any, error) {
	if err := checkJSON(value); err != nil {
		return nil, err
	}
	return clone(value), nil
}

// Canonicalize JSON decimal notation as sign + coefficient + base-ten
// exponent without expanding enormous powers into arbitrary-precision integers.
type decimalNumber struct {
	coefficient string
	exponent    string
}

func number(v any) (decimalNumber, bool) {
	switch v.(type) {
	case json.Number, float64, float32, int, int8, int16, int32, int64,
		uint, uint8, uint16, uint32, uint64:
		raw, err := json.Marshal(v)
		if err != nil {
			return decimalNumber{}, false
		}
		s := string(raw)
		sign := ""
		if strings.HasPrefix(s, "-") {
			sign, s = "-", s[1:]
		}
		e := new(big.Int)
		if i := strings.IndexAny(s, "eE"); i >= 0 {
			if _, ok := e.SetString(s[i+1:], 10); !ok {
				return decimalNumber{}, false
			}
			s = s[:i]
		}
		if i := strings.IndexByte(s, '.'); i >= 0 {
			e.Sub(e, big.NewInt(int64(len(s)-i-1)))
			s = s[:i] + s[i+1:]
		}
		s = strings.TrimLeft(s, "0")
		if s == "" {
			return decimalNumber{coefficient: "0", exponent: "0"}, true
		}
		trimmed := strings.TrimRight(s, "0")
		e.Add(e, big.NewInt(int64(len(s)-len(trimmed))))
		return decimalNumber{coefficient: sign + trimmed, exponent: e.String()}, true
	}
	return decimalNumber{}, false
}

func isNull(v any) bool {
	if v == nil {
		return true
	}
	switch n := v.(type) {
	case map[string]any:
		return n == nil
	case []any:
		return n == nil
	}
	return false
}

func equal(a, b any) bool {
	if isNull(a) || isNull(b) {
		return isNull(a) && isNull(b)
	}
	if x, ok := number(a); ok {
		y, ok := number(b)
		return ok && x == y
	}
	switch x := a.(type) {
	case map[string]any:
		y, ok := b.(map[string]any)
		if !ok || len(x) != len(y) {
			return false
		}
		for key, v := range x {
			w, ok := y[key]
			if !ok || !equal(v, w) {
				return false
			}
		}
		return true
	case []any:
		y, ok := b.([]any)
		if !ok || len(x) != len(y) {
			return false
		}
		for i, v := range x {
			if !equal(v, y[i]) {
				return false
			}
		}
		return true
	}
	return reflect.DeepEqual(a, b)
}

// Compare produces a deterministic patch that transforms before into after.
// With invertible=true it includes test guards before remove/replace.
func Compare(before, after any, invertible ...bool) ([]Operation, error) {
	if len(invertible) > 1 {
		return nil, fmt.Errorf("only one invertible value may be provided")
	}
	if err := checkJSON(before); err != nil {
		return nil, err
	}
	if err := checkJSON(after); err != nil {
		return nil, err
	}
	patch := make([]Operation, 0)
	guard := len(invertible) == 1 && invertible[0]
	emit := func(op, path string, value, old any) {
		if guard && (op == "remove" || op == "replace") {
			patch = append(patch, Operation{Op: "test", Path: path, Value: clone(old)})
		}
		patch = append(patch, Operation{Op: op, Path: path, Value: clone(value)})
	}
	var walk func(any, any, string)
	walk = func(a, b any, path string) {
		if equal(a, b) {
			return
		}
		if !isNull(a) && !isNull(b) {
			switch x := a.(type) {
			case map[string]any:
				if y, ok := b.(map[string]any); ok {
					keys := sortedKeys(x)
					for i := len(keys) - 1; i >= 0; i-- {
						k := keys[i]
						child := path + "/" + EscapePointerSegment(k)
						if v, ok := y[k]; ok {
							walk(x[k], v, child)
						} else {
							emit("remove", child, nil, x[k])
						}
					}
					for _, k := range sortedKeys(y) {
						if _, ok := x[k]; !ok {
							emit("add", path+"/"+EscapePointerSegment(k), y[k], nil)
						}
					}
					return
				}
			case []any:
				if y, ok := b.([]any); ok {
					for i := len(x) - 1; i >= 0; i-- {
						child := path + "/" + strconv.Itoa(i)
						if i >= len(y) {
							emit("remove", child, nil, x[i])
						} else {
							walk(x[i], y[i], child)
						}
					}
					for i := len(x); i < len(y); i++ {
						emit("add", path+"/"+strconv.Itoa(i), y[i], nil)
					}
					return
				}
			}
		}
		emit("replace", path, b, a)
	}
	walk(before, after, "")
	// Ensure the result respects the same pointer restrictions as ApplyPatch.
	if err := Validate(patch); err != nil {
		return nil, err
	}
	return patch, nil
}

func sortedKeys(object map[string]any) []string {
	keys := make([]string, 0, len(object))
	for key := range object {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}
