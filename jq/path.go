package jq

import (
	"math"
	"sort"
)

// maxArrayIndex bounds how far setpath may extend an array, so that a silly
// index fails instead of allocating without limit.
const maxArrayIndex = 10_000_000

// normalizeKey converts an index value into the form used inside paths.
func normalizeKey(k any) any {
	if f, ok := k.(float64); ok {
		return math.Trunc(f)
	}
	return k
}

// indexValue implements ".[k]" for a single key.
func indexValue(v any, k any) (any, error) {
	switch key := k.(type) {
	case string:
		switch c := v.(type) {
		case nil:
			return nil, nil
		case map[string]any:
			return c[key], nil
		default:
			return nil, typeErrf("Cannot index %s with %s", typeName(v), describe(k))
		}
	case float64:
		switch c := v.(type) {
		case nil:
			return nil, nil
		case []any:
			if math.IsNaN(key) {
				return nil, nil
			}
			i := int(math.Trunc(key))
			if i < 0 {
				i += len(c)
			}
			if i < 0 || i >= len(c) {
				return nil, nil
			}
			return c[i], nil
		default:
			return nil, typeErrf("Cannot index %s with %s", typeName(v), describe(k))
		}
	case nil:
		return nil, typeErrf("Cannot index %s with null", typeName(v))
	case map[string]any:
		start, hasStart := key["start"]
		end, hasEnd := key["end"]
		if hasStart || hasEnd {
			return sliceValue(v, start, end)
		}
		return nil, typeErrf("Cannot index %s with object", typeName(v))
	}
	return nil, typeErrf("Cannot index %s with %s", typeName(v), typeName(k))
}

// sliceValue implements ".[from:to]".
func sliceValue(v any, from, to any) (any, error) {
	toIdx := func(x any, def, n int, upper bool) (int, error) {
		if x == nil {
			return def, nil
		}
		f, ok := x.(float64)
		if !ok {
			return 0, typeErrf("Start and end indices of an array slice must be numbers")
		}
		if math.IsNaN(f) {
			return def, nil
		}
		// jq rounds a fractional lower bound down and an upper bound up, so
		// that ".[1.2:3.5]" covers indices 1 through 3.
		i := int(math.Floor(f))
		if upper {
			i = int(math.Ceil(f))
		}
		if i < 0 {
			i += n
			if i < 0 {
				i = 0
			}
		}
		if i > n {
			i = n
		}
		return i, nil
	}
	switch c := v.(type) {
	case nil:
		return nil, nil
	case []any:
		n := len(c)
		a, err := toIdx(from, 0, n, false)
		if err != nil {
			return nil, err
		}
		b, err := toIdx(to, n, n, true)
		if err != nil {
			return nil, err
		}
		if b < a {
			b = a
		}
		out := make([]any, b-a)
		copy(out, c[a:b])
		return out, nil
	case string:
		rs := []rune(c)
		n := len(rs)
		a, err := toIdx(from, 0, n, false)
		if err != nil {
			return nil, err
		}
		b, err := toIdx(to, n, n, true)
		if err != nil {
			return nil, err
		}
		if b < a {
			b = a
		}
		return string(rs[a:b]), nil
	}
	return nil, typeErrf("Cannot index %s with object", typeName(v))
}

// getPath walks a path expression, returning null for missing locations.
func getPath(v any, path []any) (any, error) {
	cur := v
	for _, p := range path {
		r, err := indexValue(cur, p)
		if err != nil {
			return nil, err
		}
		cur = r
	}
	return cur, nil
}

// setPath returns a copy of v with the location named by path replaced by nv.
// Missing intermediate containers are created, as in jq.
func setPath(v any, path []any, nv any) (any, error) {
	if len(path) == 0 {
		return nv, nil
	}
	switch key := path[0].(type) {
	case string:
		var m map[string]any
		switch c := v.(type) {
		case nil:
			m = map[string]any{}
		case map[string]any:
			m = make(map[string]any, len(c)+1)
			for k, val := range c {
				m[k] = val
			}
		default:
			return nil, typeErrf("Cannot index %s with %s", typeName(v), describe(key))
		}
		sub, err := setPath(m[key], path[1:], nv)
		if err != nil {
			return nil, err
		}
		m[key] = sub
		return m, nil
	case float64:
		var a []any
		switch c := v.(type) {
		case nil:
			a = nil
		case []any:
			a = c
		default:
			return nil, typeErrf("Cannot index %s with %s", typeName(v), describe(key))
		}
		if math.IsNaN(key) {
			return nil, errf("Cannot set array element at NaN index")
		}
		i := int(math.Trunc(key))
		if i < 0 {
			i += len(a)
			if i < 0 {
				return nil, errf("Out of bounds negative array index")
			}
		}
		if i > maxArrayIndex {
			return nil, errf("Array index too large")
		}
		out := make([]any, len(a))
		copy(out, a)
		for len(out) <= i {
			out = append(out, nil)
		}
		sub, err := setPath(out[i], path[1:], nv)
		if err != nil {
			return nil, err
		}
		out[i] = sub
		return out, nil
	case map[string]any:
		start, end := key["start"], key["end"]
		var a []any
		switch c := v.(type) {
		case nil:
		case []any:
			a = c
		case string:
			return nil, typeErrf("Cannot update string slices")
		default:
			return nil, typeErrf("Cannot update field at object index of %s", typeName(v))
		}
		n := len(a)
		from := clampIndex(start, 0, n)
		to := clampIndex(end, n, n)
		if to < from {
			to = from
		}
		old := make([]any, to-from)
		copy(old, a[from:to])
		sub, err := setPath(old, path[1:], nv)
		if err != nil {
			return nil, err
		}
		repl, ok := sub.([]any)
		if !ok {
			return nil, typeErrf("A slice of an array can only be assigned another array")
		}
		out := make([]any, 0, len(a)-(to-from)+len(repl))
		out = append(out, a[:from]...)
		out = append(out, repl...)
		out = append(out, a[to:]...)
		return out, nil
	}
	return nil, typeErrf("Cannot update field at %s index of %s", typeName(path[0]), typeName(v))
}

func clampIndex(x any, def, n int) int {
	f, ok := x.(float64)
	if !ok {
		return def
	}
	i := int(math.Trunc(f))
	if i < 0 {
		i += n
		if i < 0 {
			i = 0
		}
	}
	if i > n {
		i = n
	}
	return i
}

// delPath removes a single location.
func delPath(v any, path []any) (any, error) {
	if len(path) == 0 {
		return nil, nil
	}
	if v == nil {
		return nil, nil
	}
	if len(path) > 1 {
		sub, err := indexValue(v, path[0])
		if err != nil {
			return nil, err
		}
		if sub == nil {
			// Nothing to delete beneath a missing container.
			if _, isMap := v.(map[string]any); isMap {
				if _, present := v.(map[string]any)[path[0].(string)]; !present {
					return v, nil
				}
			}
		}
		nv, err := delPath(sub, path[1:])
		if err != nil {
			return nil, err
		}
		return setPath(v, path[:1], nv)
	}
	switch key := path[0].(type) {
	case string:
		m, ok := v.(map[string]any)
		if !ok {
			return nil, typeErrf("Cannot delete field at object index of %s", typeName(v))
		}
		out := make(map[string]any, len(m))
		for k, val := range m {
			if k != key {
				out[k] = val
			}
		}
		return out, nil
	case float64:
		a, ok := v.([]any)
		if !ok {
			return nil, typeErrf("Cannot delete element at index of %s", typeName(v))
		}
		if math.IsNaN(key) {
			return a, nil
		}
		i := int(math.Trunc(key))
		if i < 0 {
			i += len(a)
		}
		if i < 0 || i >= len(a) {
			return a, nil
		}
		out := make([]any, 0, len(a)-1)
		out = append(out, a[:i]...)
		out = append(out, a[i+1:]...)
		return out, nil
	case map[string]any:
		a, ok := v.([]any)
		if !ok {
			return nil, typeErrf("Cannot delete slice of %s", typeName(v))
		}
		n := len(a)
		from := clampIndex(key["start"], 0, n)
		to := clampIndex(key["end"], n, n)
		if to < from {
			to = from
		}
		out := make([]any, 0, n-(to-from))
		out = append(out, a[:from]...)
		out = append(out, a[to:]...)
		return out, nil
	}
	return nil, typeErrf("Invalid path component")
}

// delPaths deletes several locations at once, deepest and last first so that
// earlier deletions cannot invalidate later paths.
func delPaths(v any, paths [][]any) (any, error) {
	sorted := make([][]any, len(paths))
	copy(sorted, paths)
	sort.SliceStable(sorted, func(i, j int) bool {
		return comparePaths(sorted[i], sorted[j]) > 0
	})
	cur := v
	var prev []any
	for _, p := range sorted {
		if prev != nil && comparePaths(prev, p) == 0 {
			continue
		}
		prev = p
		var err error
		cur, err = delPath(cur, p)
		if err != nil {
			return nil, err
		}
	}
	return cur, nil
}

func comparePaths(a, b []any) int {
	return compareValues(a, b)
}

// indicesOf returns the indices at which sub occurs as a contiguous subsequence
// of arr.
func indicesOf(arr []any, sub []any) []any {
	out := []any{}
	if len(sub) == 0 {
		return nil
	}
	for i := 0; i+len(sub) <= len(arr); i++ {
		match := true
		for j := range sub {
			if !equalValues(arr[i+j], sub[j]) {
				match = false
				break
			}
		}
		if match {
			out = append(out, float64(i))
		}
	}
	return out
}
