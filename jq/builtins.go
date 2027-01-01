package jq

import (
	"math"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// builtin is a filter implemented in Go rather than in jq itself.
type builtin struct {
	name  string
	arity int
	fn    func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error
}

// natives holds every Go-implemented builtin, keyed "name/arity".
var natives = map[string]*builtin{}

func reg(name string, arity int, fn func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error) {
	natives[name+"/"+itoa(arity)] = &builtin{name: name, arity: arity, fn: fn}
}

// regV registers a builtin whose arguments and result are plain values. The
// arguments are expanded as a cartesian product, as in jq.
func regV(name string, arity int, f func(in any, args []any) (any, error)) {
	reg(name, arity, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return cartesian(ev, args, in.v, func(vals []any) error {
			r, err := f(in.v, vals)
			if err != nil {
				return err
			}
			return emit(plain(r))
		})
	})
}

func cartesian(ev *evaluator, args []*closure, in any, k func([]any) error) error {
	vals := make([]any, len(args))
	var step func(i int) error
	step = func(i int) error {
		if i == len(args) {
			return k(vals)
		}
		return ev.call(args[i], plain(in), func(x val) error {
			vals[i] = x.v
			return step(i + 1)
		})
	}
	return step(0)
}

// envObject returns the process environment as a jq object, backing $ENV and
// the env builtin.
func envObject() map[string]any {
	out := map[string]any{}
	for _, kv := range os.Environ() {
		if k, v, ok := strings.Cut(kv, "="); ok {
			out[k] = v
		}
	}
	return out
}

func wantString(v any, who string) (string, error) {
	s, ok := v.(string)
	if !ok {
		return "", typeErrf("%s cannot be %s", describe(v), who)
	}
	return s, nil
}

func init() {
	registerCore()
	registerMath()
	registerStrings()
	registerCollections()
	registerRegex()
	registerTime()
}

func registerCore() {
	reg("empty", 0, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return nil
	})

	reg("error", 0, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return &errValue{val: in.v}
	})
	reg("error", 1, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return ev.call(args[0], in, func(x val) error {
			return &errValue{val: x.v}
		})
	})

	reg("path", 1, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		saved := ev.pathMode
		ev.pathMode = saved + 1
		err := ev.eval(args[0].body, val{v: in.v, path: []any{}, ok: true}, args[0].env, func(x val) error {
			if !x.ok {
				return typeErrf("Invalid path expression with result %s", truncDump(x.v))
			}
			// The consumer of path/1 sees plain arrays, not path expressions.
			ev.pathMode = saved
			err := emit(plain(append([]any{}, x.path...)))
			ev.pathMode = saved + 1
			return err
		})
		ev.pathMode = saved
		return err
	})

	reg("getpath", 1, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return ev.call(args[0], in, func(p val) error {
			pa, ok := p.v.([]any)
			if !ok {
				return typeErrf("Path must be specified as an array")
			}
			r, err := getPath(in.v, pa)
			if err != nil {
				return err
			}
			if in.ok {
				return emit(val{v: r, path: append(clonePath(in.path), pa...), ok: true})
			}
			return emit(plain(r))
		})
	})

	regV("setpath", 2, func(in any, a []any) (any, error) {
		p, ok := a[0].([]any)
		if !ok {
			return nil, typeErrf("Path must be specified as an array")
		}
		return setPath(in, p, a[1])
	})

	regV("delpaths", 1, func(in any, a []any) (any, error) {
		ps, ok := a[0].([]any)
		if !ok {
			return nil, typeErrf("Paths must be specified as an array")
		}
		out := make([][]any, 0, len(ps))
		for _, p := range ps {
			pp, ok := p.([]any)
			if !ok {
				return nil, typeErrf("Path must be specified as an array")
			}
			out = append(out, pp)
		}
		return delPaths(in, out)
	})

	rangeFn := func(ev *evaluator, from, upto, by float64, emit func(val) error) error {
		if by == 0 || math.IsNaN(by) {
			return nil
		}
		step := func(x float64) error {
			if err := ev.tick(); err != nil {
				return err
			}
			return emit(plain(x))
		}
		if by > 0 {
			for x := from; x < upto; x += by {
				if err := step(x); err != nil {
					return err
				}
			}
			return nil
		}
		for x := from; x > upto; x += by {
			if err := step(x); err != nil {
				return err
			}
		}
		return nil
	}
	numArgs := func(a []any) ([]float64, error) {
		out := make([]float64, len(a))
		for i, v := range a {
			f, ok := v.(float64)
			if !ok {
				return nil, typeErrf("Range bounds must be numeric")
			}
			out[i] = f
		}
		return out, nil
	}
	reg("range", 1, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return cartesian(ev, args, in.v, func(a []any) error {
			n, err := numArgs(a)
			if err != nil {
				return err
			}
			return rangeFn(ev, 0, n[0], 1, emit)
		})
	})
	reg("range", 2, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return cartesian(ev, args, in.v, func(a []any) error {
			n, err := numArgs(a)
			if err != nil {
				return err
			}
			return rangeFn(ev, n[0], n[1], 1, emit)
		})
	})
	reg("range", 3, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return cartesian(ev, args, in.v, func(a []any) error {
			n, err := numArgs(a)
			if err != nil {
				return err
			}
			return rangeFn(ev, n[0], n[1], n[2], emit)
		})
	})

	regV("type", 0, func(in any, _ []any) (any, error) { return typeName(in), nil })

	regV("length", 0, func(in any, _ []any) (any, error) {
		switch t := in.(type) {
		case nil:
			return float64(0), nil
		case bool:
			return nil, typeErrf("boolean (%s) has no length", toString(in))
		case float64:
			return math.Abs(t), nil
		case string:
			return float64(utf8.RuneCountInString(t)), nil
		case []any:
			return float64(len(t)), nil
		case map[string]any:
			return float64(len(t)), nil
		}
		return nil, typeErrf("%s has no length", describe(in))
	})

	regV("utf8bytelength", 0, func(in any, _ []any) (any, error) {
		s, ok := in.(string)
		if !ok {
			return nil, typeErrf("%s only strings have UTF-8 byte length", describe(in))
		}
		return float64(len(s)), nil
	})

	keysOf := func(in any) (any, error) {
		switch t := in.(type) {
		case map[string]any:
			out := []any{}
			for _, k := range sortedKeys(t) {
				out = append(out, k)
			}
			return out, nil
		case []any:
			out := []any{}
			for i := range t {
				out = append(out, float64(i))
			}
			return out, nil
		}
		return nil, typeErrf("%s has no keys", describe(in))
	}
	regV("keys", 0, func(in any, _ []any) (any, error) { return keysOf(in) })
	regV("keys_unsorted", 0, func(in any, _ []any) (any, error) { return keysOf(in) })

	regV("has", 1, func(in any, a []any) (any, error) {
		switch t := in.(type) {
		case map[string]any:
			s, ok := a[0].(string)
			if !ok {
				return nil, typeErrf("Cannot check whether object has a key of type %s", typeName(a[0]))
			}
			_, present := t[s]
			return present, nil
		case []any:
			f, ok := a[0].(float64)
			if !ok {
				return nil, typeErrf("Cannot check whether array has a key of type %s", typeName(a[0]))
			}
			return f >= 0 && int(f) < len(t), nil
		}
		return nil, typeErrf("Cannot check whether %s has a key", typeName(in))
	})

	regV("contains", 1, func(in any, a []any) (any, error) { return containsValue(in, a[0]) })

	regV("tostring", 0, func(in any, _ []any) (any, error) { return toString(in), nil })

	regV("tojson", 0, func(in any, _ []any) (any, error) {
		b, err := Marshal(in)
		if err != nil {
			return nil, errf("%s", err.Error())
		}
		return string(b), nil
	})

	regV("fromjson", 0, func(in any, _ []any) (any, error) {
		s, ok := in.(string)
		if !ok {
			return nil, typeErrf("%s cannot be parsed as JSON", describe(in))
		}
		v, err := Unmarshal([]byte(s))
		if err != nil {
			return nil, errf("%s (while parsing '%s')", err.Error(), s)
		}
		return v, nil
	})

	regV("tonumber", 0, func(in any, _ []any) (any, error) {
		switch t := in.(type) {
		case float64:
			return t, nil
		case string:
			f, err := strconv.ParseFloat(t, 64)
			if err != nil {
				return nil, typeErrf("%s cannot be parsed as a number", describe(in))
			}
			return f, nil
		}
		return nil, typeErrf("%s cannot be parsed as a number", describe(in))
	})

	regV("input_line_number", 0, func(in any, _ []any) (any, error) { return float64(0), nil })
	regV("input_filename", 0, func(in any, _ []any) (any, error) { return nil, nil })

	reg("builtins", 0, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		out := []any{}
		seen := map[string]bool{}
		for k := range natives {
			if !strings.HasPrefix(k, "_") && !seen[k] {
				seen[k] = true
				out = append(out, k)
			}
		}
		for f := e; f != nil; f = f.parent {
			if f.kind == envFunc && !strings.HasPrefix(f.name, "_") && !seen[f.name] {
				seen[f.name] = true
				out = append(out, f.name)
			}
		}
		sort.Slice(out, func(i, j int) bool { return out[i].(string) < out[j].(string) })
		return emit(plain(out))
	})

	reg("halt", 0, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return errStopIteration
	})
}

func containsValue(a, b any) (any, error) {
	switch x := a.(type) {
	case string:
		y, ok := b.(string)
		if !ok {
			return nil, typeErrf("%s and %s cannot have their containment checked", describe(a), describe(b))
		}
		return strings.Contains(x, y), nil
	case []any:
		y, ok := b.([]any)
		if !ok {
			return nil, typeErrf("%s and %s cannot have their containment checked", describe(a), describe(b))
		}
		for _, want := range y {
			found := false
			for _, have := range x {
				if r, err := containsValue(have, want); err == nil {
					if ok, _ := r.(bool); ok {
						found = true
						break
					}
				}
			}
			if !found {
				return false, nil
			}
		}
		return true, nil
	case map[string]any:
		y, ok := b.(map[string]any)
		if !ok {
			return nil, typeErrf("%s and %s cannot have their containment checked", describe(a), describe(b))
		}
		for k, want := range y {
			have, present := x[k]
			if !present {
				return false, nil
			}
			r, err := containsValue(have, want)
			if err != nil {
				return nil, err
			}
			if ok, _ := r.(bool); !ok {
				return false, nil
			}
		}
		return true, nil
	}
	if typeName(a) != typeName(b) {
		return nil, typeErrf("%s and %s cannot have their containment checked", describe(a), describe(b))
	}
	return equalValues(a, b), nil
}

func registerMath() {
	unary := func(name string, f func(float64) float64) {
		regV(name, 0, func(in any, _ []any) (any, error) {
			x, ok := in.(float64)
			if !ok {
				return nil, typeErrf("%s number required (%s)", name, typeName(in))
			}
			return f(x), nil
		})
	}
	unary("floor", math.Floor)
	unary("ceil", math.Ceil)
	unary("round", math.Round)
	unary("rint", math.RoundToEven)
	unary("nearbyint", math.RoundToEven)
	unary("trunc", math.Trunc)
	unary("fabs", math.Abs)
	unary("sqrt", math.Sqrt)
	unary("cbrt", math.Cbrt)
	unary("exp", math.Exp)
	unary("exp2", math.Exp2)
	unary("exp10", func(x float64) float64 { return math.Pow(10, x) })
	unary("expm1", math.Expm1)
	unary("log", math.Log)
	unary("log2", math.Log2)
	unary("log10", math.Log10)
	unary("log1p", math.Log1p)
	unary("sin", math.Sin)
	unary("cos", math.Cos)
	unary("tan", math.Tan)
	unary("asin", math.Asin)
	unary("acos", math.Acos)
	unary("atan", math.Atan)
	unary("sinh", math.Sinh)
	unary("cosh", math.Cosh)
	unary("tanh", math.Tanh)
	unary("asinh", math.Asinh)
	unary("acosh", math.Acosh)
	unary("atanh", math.Atanh)

	binary := func(name string, f func(a, b float64) float64) {
		regV(name, 2, func(in any, a []any) (any, error) {
			x, ok1 := a[0].(float64)
			y, ok2 := a[1].(float64)
			if !ok1 || !ok2 {
				return nil, typeErrf("%s number required", name)
			}
			return f(x, y), nil
		})
	}
	binary("pow", math.Pow)
	binary("atan2", math.Atan2)
	binary("fmod", math.Mod)
	binary("hypot", math.Hypot)
	binary("ldexp", func(a, b float64) float64 { return math.Ldexp(a, int(b)) })
	binary("drem", func(a, b float64) float64 {
		r := math.Remainder(a, b)
		if r == 0 {
			return math.Copysign(r, a)
		}
		return r
	})

	regV("infinite", 0, func(any, []any) (any, error) { return math.Inf(1), nil })
	regV("nan", 0, func(any, []any) (any, error) { return math.NaN(), nil })
	regV("isinfinite", 0, func(in any, _ []any) (any, error) {
		f, ok := in.(float64)
		return ok && math.IsInf(f, 0), nil
	})
	regV("isnan", 0, func(in any, _ []any) (any, error) {
		f, ok := in.(float64)
		return ok && math.IsNaN(f), nil
	})
	regV("isnormal", 0, func(in any, _ []any) (any, error) {
		f, ok := in.(float64)
		if !ok {
			return false, nil
		}
		return !math.IsNaN(f) && !math.IsInf(f, 0) && f != 0 && math.Abs(f) >= 2.2250738585072014e-308, nil
	})
	regV("significand", 0, func(in any, _ []any) (any, error) {
		f, ok := in.(float64)
		if !ok {
			return nil, typeErrf("significand number required")
		}
		fr, _ := math.Frexp(f)
		return fr * 2, nil
	})
	regV("logb", 0, func(in any, _ []any) (any, error) {
		f, ok := in.(float64)
		if !ok {
			return nil, typeErrf("logb number required")
		}
		return math.Logb(f), nil
	})
}

func registerStrings() {
	regV("explode", 0, func(in any, _ []any) (any, error) {
		s, err := wantString(in, "exploded")
		if err != nil {
			return nil, err
		}
		out := []any{}
		for _, r := range s {
			out = append(out, float64(r))
		}
		return out, nil
	})

	regV("implode", 0, func(in any, _ []any) (any, error) {
		a, ok := in.([]any)
		if !ok {
			return nil, typeErrf("Cannot implode %s", describe(in))
		}
		var b strings.Builder
		for _, el := range a {
			f, ok := el.(float64)
			if !ok {
				return nil, typeErrf("Unicode codepoint must be numeric")
			}
			r := rune(int(f))
			if r < 0 || r > 0x10FFFF {
				return nil, errf("Invalid codepoint literal")
			}
			b.WriteRune(r)
		}
		return b.String(), nil
	})

	regV("ascii_downcase", 0, func(in any, _ []any) (any, error) {
		s, err := wantString(in, "downcased")
		if err != nil {
			return nil, err
		}
		return strings.Map(func(r rune) rune {
			if r >= 'A' && r <= 'Z' {
				return r + 32
			}
			return r
		}, s), nil
	})

	regV("ascii_upcase", 0, func(in any, _ []any) (any, error) {
		s, err := wantString(in, "upcased")
		if err != nil {
			return nil, err
		}
		return strings.Map(func(r rune) rune {
			if r >= 'a' && r <= 'z' {
				return r - 32
			}
			return r
		}, s), nil
	})

	regV("ltrimstr", 1, func(in any, a []any) (any, error) {
		s, ok1 := in.(string)
		p, ok2 := a[0].(string)
		if !ok1 || !ok2 {
			return in, nil
		}
		return strings.TrimPrefix(s, p), nil
	})

	regV("rtrimstr", 1, func(in any, a []any) (any, error) {
		s, ok1 := in.(string)
		p, ok2 := a[0].(string)
		if !ok1 || !ok2 {
			return in, nil
		}
		return strings.TrimSuffix(s, p), nil
	})

	regV("startswith", 1, func(in any, a []any) (any, error) {
		s, ok1 := in.(string)
		p, ok2 := a[0].(string)
		if !ok1 || !ok2 {
			return nil, typeErrf("startswith() requires string inputs")
		}
		return strings.HasPrefix(s, p), nil
	})

	regV("endswith", 1, func(in any, a []any) (any, error) {
		s, ok1 := in.(string)
		p, ok2 := a[0].(string)
		if !ok1 || !ok2 {
			return nil, typeErrf("endswith() requires string inputs")
		}
		return strings.HasSuffix(s, p), nil
	})
	regV("split", 1, func(in any, a []any) (any, error) {
		s, ok := in.(string)
		if !ok {
			return nil, typeErrf("split input must be a string")
		}
		sep, ok := a[0].(string)
		if !ok {
			return nil, typeErrf("split separator must be a string")
		}
		if s == "" {
			return []any{}, nil
		}
		out := []any{}
		for _, p := range strings.Split(s, sep) {
			out = append(out, p)
		}
		return out, nil
	})

	regV("join", 1, func(in any, a []any) (any, error) {
		arr, ok := in.([]any)
		if !ok {
			return nil, typeErrf("Cannot iterate over %s", describe(in))
		}
		sep, ok := a[0].(string)
		if !ok {
			return nil, typeErrf("join separator must be a string")
		}
		var b strings.Builder
		for i, el := range arr {
			if i > 0 {
				b.WriteString(sep)
			}
			switch el.(type) {
			case nil:
			case string, float64, bool:
				b.WriteString(toString(el))
			default:
				return nil, typeErrf("%s and %s cannot be added", describe(b.String()), describe(el))
			}
		}
		return b.String(), nil
	})

	trimFn := func(name string, left, right bool) {
		regV(name, 0, func(in any, _ []any) (any, error) {
			s, ok := in.(string)
			if !ok {
				return nil, typeErrf("trim input must be a string")
			}
			const cutset = " \t\n\v\f\r"
			if left {
				s = strings.TrimLeft(s, cutset)
			}
			if right {
				s = strings.TrimRight(s, cutset)
			}
			return s, nil
		})
	}
	trimFn("trim", true, true)
	trimFn("ltrim", true, false)
	trimFn("rtrim", false, true)

	regV("_strindices", 1, func(in any, a []any) (any, error) {
		s, ok1 := in.(string)
		if !ok1 {
			return nil, typeErrf("%s cannot be searched, as it is not a string", describe(in))
		}
		sub, ok2 := a[0].(string)
		if !ok2 {
			return nil, typeErrf("%s is not a string", describe(a[0]))
		}
		out := []any{}
		if sub == "" {
			return out, nil
		}
		for i := 0; i+len(sub) <= len(s); i++ {
			if s[i:i+len(sub)] == sub {
				out = append(out, runeOffset(s, i))
			}
		}
		return out, nil
	})

	// Format strings are also reachable as functions, e.g. @base64 "x".
	for _, name := range []string{"text", "json", "csv", "tsv", "html", "uri", "sh", "base64", "base64d"} {
		f := "@" + name
		regV(f, 0, func(in any, _ []any) (any, error) { return applyFormat(f, in) })
	}
	regV("format", 1, func(in any, a []any) (any, error) {
		s, ok := a[0].(string)
		if !ok {
			return nil, typeErrf("format name must be a string")
		}
		return applyFormat("@"+s, in)
	})
}

func registerCollections() {
	regV("sort", 0, func(in any, _ []any) (any, error) {
		a, ok := in.([]any)
		if !ok {
			return nil, typeErrf("%s cannot be sorted, as it is not an array", describe(in))
		}
		out := make([]any, len(a))
		copy(out, a)
		sort.SliceStable(out, func(i, j int) bool { return compareValues(out[i], out[j]) < 0 })
		return out, nil
	})

	regV("reverse", 0, func(in any, _ []any) (any, error) {
		switch t := in.(type) {
		case nil:
			return []any{}, nil
		case string:
			rs := []rune(t)
			for i, j := 0, len(rs)-1; i < j; i, j = i+1, j-1 {
				rs[i], rs[j] = rs[j], rs[i]
			}
			return string(rs), nil
		case []any:
			out := make([]any, len(t))
			for i, el := range t {
				out[len(t)-1-i] = el
			}
			return out, nil
		}
		return nil, typeErrf("Cannot reverse %s", describe(in))
	})

	pairs := func(in any, a []any) ([]any, []any, error) {
		arr, ok := in.([]any)
		if !ok {
			return nil, nil, typeErrf("Cannot index %s with number", typeName(in))
		}
		keys, ok := a[0].([]any)
		if !ok || len(keys) != len(arr) {
			return nil, nil, typeErrf("invalid sort key array")
		}
		return arr, keys, nil
	}

	regV("_sort_by_impl", 1, func(in any, a []any) (any, error) {
		arr, keys, err := pairs(in, a)
		if err != nil {
			return nil, err
		}
		idx := make([]int, len(arr))
		for i := range idx {
			idx[i] = i
		}
		sort.SliceStable(idx, func(i, j int) bool {
			return compareValues(keys[idx[i]], keys[idx[j]]) < 0
		})
		out := make([]any, len(arr))
		for i, k := range idx {
			out[i] = arr[k]
		}
		return out, nil
	})

	regV("_group_by_impl", 1, func(in any, a []any) (any, error) {
		arr, keys, err := pairs(in, a)
		if err != nil {
			return nil, err
		}
		idx := make([]int, len(arr))
		for i := range idx {
			idx[i] = i
		}
		sort.SliceStable(idx, func(i, j int) bool {
			return compareValues(keys[idx[i]], keys[idx[j]]) < 0
		})
		out := []any{}
		var cur []any
		for n, k := range idx {
			if n > 0 && compareValues(keys[idx[n-1]], keys[k]) != 0 {
				out = append(out, cur)
				cur = nil
			}
			cur = append(cur, arr[k])
		}
		if cur != nil {
			out = append(out, cur)
		}
		return out, nil
	})

	regV("_min_by_impl", 1, func(in any, a []any) (any, error) {
		arr, keys, err := pairs(in, a)
		if err != nil {
			return nil, err
		}
		if len(arr) == 0 {
			return nil, nil
		}
		best := 0
		for i := 1; i < len(arr); i++ {
			if compareValues(keys[i], keys[best]) < 0 {
				best = i
			}
		}
		return arr[best], nil
	})

	regV("_max_by_impl", 1, func(in any, a []any) (any, error) {
		arr, keys, err := pairs(in, a)
		if err != nil {
			return nil, err
		}
		if len(arr) == 0 {
			return nil, nil
		}
		best := 0
		for i := 1; i < len(arr); i++ {
			if compareValues(keys[i], keys[best]) >= 0 {
				best = i
			}
		}
		return arr[best], nil
	})

	regV("_flatten", 1, func(in any, a []any) (any, error) {
		arr, ok := in.([]any)
		if !ok {
			return nil, typeErrf("Cannot flatten %s", describe(in))
		}
		depth, ok := a[0].(float64)
		if !ok {
			return nil, typeErrf("flatten depth must be a number")
		}
		if depth < 0 {
			return nil, errf("flatten depth must not be negative")
		}
		var walk func(items []any, d float64) []any
		walk = func(items []any, d float64) []any {
			out := []any{}
			for _, el := range items {
				if sub, ok := el.([]any); ok && d > 0 {
					out = append(out, walk(sub, d-1)...)
					continue
				}
				out = append(out, el)
			}
			return out
		}
		return walk(arr, depth), nil
	})

	regV("min", 0, func(in any, _ []any) (any, error) {
		a, ok := in.([]any)
		if !ok {
			return nil, typeErrf("Cannot iterate over %s", describe(in))
		}
		if len(a) == 0 {
			return nil, nil
		}
		best := a[0]
		for _, el := range a[1:] {
			if compareValues(el, best) < 0 {
				best = el
			}
		}
		return best, nil
	})

	regV("max", 0, func(in any, _ []any) (any, error) {
		a, ok := in.([]any)
		if !ok {
			return nil, typeErrf("Cannot iterate over %s", describe(in))
		}
		if len(a) == 0 {
			return nil, nil
		}
		best := a[0]
		for _, el := range a[1:] {
			if compareValues(el, best) >= 0 {
				best = el
			}
		}
		return best, nil
	})
}

func registerRegex() {
	reg("_match_impl", 3, func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return cartesian(ev, args, in.v, func(a []any) error {
			s, ok := in.v.(string)
			if !ok {
				return typeErrf("%s cannot be matched, as it is not a string", describe(in.v))
			}
			expr, ok := a[0].(string)
			if !ok {
				return typeErrf("%s cannot be matched, as it is not a string", describe(a[0]))
			}
			f, err := parseRegexFlags(a[1])
			if err != nil {
				return err
			}
			re, err := compileRegex(expr, f)
			if err != nil {
				return err
			}
			if truthy(a[2]) {
				return emit(plain(re.MatchString(s)))
			}
			return emit(plain(matchAll(re, s, f)))
		})
	})

	subImpl := func(global bool) func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
		return func(ev *evaluator, in val, args []*closure, e *env, emit func(val) error) error {
			flagArg := func(k func(any) error) error {
				if len(args) < 3 {
					return k(nil)
				}
				return ev.call(args[2], in, func(x val) error { return k(x.v) })
			}
			return flagArg(func(flags any) error {
				return ev.call(args[0], in, func(rx val) error {
					s, ok := in.v.(string)
					if !ok {
						return typeErrf("%s cannot be matched, as it is not a string", describe(in.v))
					}
					expr, ok := rx.v.(string)
					if !ok {
						return typeErrf("%s cannot be matched, as it is not a string", describe(rx.v))
					}
					f, err := parseRegexFlags(flags)
					if err != nil {
						return err
					}
					f.global = f.global || global
					re, err := compileRegex(expr, f)
					if err != nil {
						return err
					}
					n := 1
					if f.global {
						n = -1
					}
					ms := re.FindAllStringSubmatchIndex(s, n)
					names := re.SubexpNames()
					// Build every combination the replacement filter yields.
					var walk func(i int, pos int, acc string) error
					walk = func(i int, pos int, acc string) error {
						if i >= len(ms) {
							return emit(plain(acc + s[pos:]))
						}
						m := ms[i]
						obj := captureObject(matchObject(s, m, names))
						prefix := acc + s[pos:m[0]]
						return ev.call(args[1], plain(obj), func(r val) error {
							rs, ok := r.v.(string)
							if !ok {
								return typeErrf("%s cannot be added to a string", describe(r.v))
							}
							return walk(i+1, m[1], prefix+rs)
						})
					}
					return walk(0, 0, "")
				})
			})
		}
	}
	reg("sub", 2, subImpl(false))
	reg("sub", 3, subImpl(false))
	reg("gsub", 2, subImpl(true))
	reg("gsub", 3, subImpl(true))
}

func registerTime() {
	regV("now", 0, func(any, []any) (any, error) {
		return float64(time.Now().UnixNano()) / 1e9, nil
	})

	regV("gmtime", 0, func(in any, _ []any) (any, error) {
		f, ok := in.(float64)
		if !ok {
			return nil, typeErrf("gmtime() requires a number")
		}
		return brokenDown(f), nil
	})
	regV("localtime", 0, func(in any, _ []any) (any, error) {
		f, ok := in.(float64)
		if !ok {
			return nil, typeErrf("localtime() requires a number")
		}
		return brokenDownIn(f, time.Local), nil
	})

	regV("mktime", 0, func(in any, _ []any) (any, error) {
		t, err := fromBrokenDown(in)
		if err != nil {
			return nil, err
		}
		return float64(t.Unix()), nil
	})

	regV("strftime", 1, func(in any, a []any) (any, error) {
		fmtStr, ok := a[0].(string)
		if !ok {
			return nil, typeErrf("strftime/1 requires a string format")
		}
		var t time.Time
		switch v := in.(type) {
		case float64:
			t = time.Unix(int64(math.Floor(v)), 0).UTC()
		case []any:
			var err error
			t, err = fromBrokenDownNamed(v, "strftime/1")
			if err != nil {
				return nil, err
			}
		default:
			return nil, typeErrf("strftime/1 requires parsed datetime inputs")
		}
		return strftime(t, fmtStr), nil
	})

	regV("strflocaltime", 1, func(in any, a []any) (any, error) {
		fmtStr, ok := a[0].(string)
		if !ok {
			return nil, typeErrf("strflocaltime/1 requires a string format")
		}
		f, ok := in.(float64)
		if !ok {
			return nil, typeErrf("strflocaltime/1 requires parsed datetime inputs")
		}
		return strftime(time.Unix(int64(f), 0).Local(), fmtStr), nil
	})

	regV("strptime", 1, func(in any, a []any) (any, error) {
		s, ok := in.(string)
		if !ok {
			return nil, typeErrf("strptime/1 requires string inputs and arguments")
		}
		layout, ok := a[0].(string)
		if !ok {
			return nil, typeErrf("strptime/1 requires string inputs and arguments")
		}
		t, err := strptime(s, layout)
		if err != nil {
			return nil, err
		}
		return brokenDown(float64(t.Unix())), nil
	})
}

// brokenDown renders a Unix timestamp as jq's "broken down time" array:
// [year, month (0-based), day, hour, minute, second, weekday, yearday].
func brokenDown(f float64) []any { return brokenDownIn(f, time.UTC) }

func brokenDownIn(f float64, loc *time.Location) []any {
	sec := math.Floor(f)
	frac := f - sec
	t := time.Unix(int64(sec), 0).In(loc)
	return []any{
		float64(t.Year()),
		float64(int(t.Month()) - 1),
		float64(t.Day()),
		float64(t.Hour()),
		float64(t.Minute()),
		float64(t.Second()) + frac,
		float64(int(t.Weekday())),
		float64(t.YearDay() - 1),
	}
}

func fromBrokenDown(v any) (time.Time, error) { return fromBrokenDownNamed(v, "mktime") }

func fromBrokenDownNamed(v any, who string) (time.Time, error) {
	a, ok := v.([]any)
	if !ok || len(a) < 3 {
		return time.Time{}, typeErrf("%s requires array of at least 3 numbers", who)
	}
	nums := make([]float64, 6)
	for i := 0; i < 6 && i < len(a); i++ {
		f, ok := a[i].(float64)
		if !ok {
			return time.Time{}, typeErrf("%s requires parsed datetime inputs", who)
		}
		nums[i] = f
	}
	return time.Date(int(nums[0]), time.Month(int(nums[1])+1), int(nums[2]),
		int(nums[3]), int(nums[4]), int(nums[5]), 0, time.UTC), nil
}

var shortDays = []string{"Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"}
var longDays = []string{"Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"}
var shortMonths = []string{"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"}
var longMonths = []string{"January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"}

// strftime implements the subset of C strftime that jq programs commonly use.
func strftime(t time.Time, format string) string {
	var b strings.Builder
	pad2 := func(n int) { b.WriteString(zeroPad(n, 2)) }
	for i := 0; i < len(format); i++ {
		if format[i] != '%' || i+1 >= len(format) {
			b.WriteByte(format[i])
			continue
		}
		i++
		switch format[i] {
		case 'Y':
			b.WriteString(strconv.Itoa(t.Year()))
		case 'C':
			pad2(t.Year() / 100)
		case 'y':
			pad2(t.Year() % 100)
		case 'm':
			pad2(int(t.Month()))
		case 'd':
			pad2(t.Day())
		case 'e':
			s := strconv.Itoa(t.Day())
			if len(s) < 2 {
				s = " " + s
			}
			b.WriteString(s)
		case 'H':
			pad2(t.Hour())
		case 'I':
			h := t.Hour() % 12
			if h == 0 {
				h = 12
			}
			pad2(h)
		case 'M':
			pad2(t.Minute())
		case 'S':
			pad2(t.Second())
		case 'j':
			b.WriteString(zeroPad(t.YearDay(), 3))
		case 'Z':
			zone, _ := t.Zone()
			b.WriteString(zone)
		case 'z':
			b.WriteString(t.Format("-0700"))
		case 'a':
			b.WriteString(shortDays[int(t.Weekday())])
		case 'A':
			b.WriteString(longDays[int(t.Weekday())])
		case 'b', 'h':
			b.WriteString(shortMonths[int(t.Month())-1])
		case 'B':
			b.WriteString(longMonths[int(t.Month())-1])
		case 'p':
			if t.Hour() < 12 {
				b.WriteString("AM")
			} else {
				b.WriteString("PM")
			}
		case 'T':
			b.WriteString(strftime(t, "%H:%M:%S"))
		case 'D':
			b.WriteString(strftime(t, "%m/%d/%y"))
		case 'F':
			b.WriteString(strftime(t, "%Y-%m-%d"))
		case 'R':
			b.WriteString(strftime(t, "%H:%M"))
		case 'c':
			b.WriteString(strftime(t, "%a %b %e %H:%M:%S %Y"))
		case 'u':
			d := int(t.Weekday())
			if d == 0 {
				d = 7
			}
			b.WriteString(strconv.Itoa(d))
		case 'w':
			b.WriteString(strconv.Itoa(int(t.Weekday())))
		case 's':
			b.WriteString(strconv.FormatInt(t.Unix(), 10))
		case 'n':
			b.WriteByte('\n')
		case 't':
			b.WriteByte('\t')
		case 'G':
			y, _ := t.ISOWeek()
			b.WriteString(strconv.Itoa(y))
		case 'V':
			_, w := t.ISOWeek()
			pad2(w)
		case '%':
			b.WriteByte('%')
		default:
			b.WriteByte('%')
			b.WriteByte(format[i])
		}
	}
	return b.String()
}

func zeroPad(n, width int) string {
	s := strconv.Itoa(n)
	neg := ""
	if n < 0 {
		neg = "-"
		s = s[1:]
	}
	for len(s) < width {
		s = "0" + s
	}
	return neg + s
}

// strptime parses a timestamp using a C-style format string, translating it to
// a Go reference layout.
func strptime(s, format string) (time.Time, error) {
	var layout strings.Builder
	for i := 0; i < len(format); i++ {
		if format[i] != '%' || i+1 >= len(format) {
			layout.WriteByte(format[i])
			continue
		}
		i++
		switch format[i] {
		case 'Y':
			layout.WriteString("2006")
		case 'y':
			layout.WriteString("06")
		case 'm':
			layout.WriteString("01")
		case 'd':
			layout.WriteString("02")
		case 'e':
			layout.WriteString("_2")
		case 'H':
			layout.WriteString("15")
		case 'I':
			layout.WriteString("03")
		case 'M':
			layout.WriteString("04")
		case 'S':
			layout.WriteString("05")
		case 'j':
			layout.WriteString("002")
		case 'Z':
			layout.WriteString("MST")
		case 'z':
			layout.WriteString("-0700")
		case 'a':
			layout.WriteString("Mon")
		case 'A':
			layout.WriteString("Monday")
		case 'b', 'h':
			layout.WriteString("Jan")
		case 'B':
			layout.WriteString("January")
		case 'p':
			layout.WriteString("PM")
		case 'T':
			layout.WriteString("15:04:05")
		case 'F':
			layout.WriteString("2006-01-02")
		case 'D':
			layout.WriteString("01/02/06")
		case '%':
			layout.WriteByte('%')
		default:
			return time.Time{}, errf("date \"%s\" does not match format \"%s\"", s, format)
		}
	}
	t, err := time.Parse(layout.String(), s)
	if err != nil {
		return time.Time{}, errf("date \"%s\" does not match format \"%s\"", s, format)
	}
	return t.UTC(), nil
}
