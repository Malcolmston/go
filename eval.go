package jq

import (
	"errors"
	"math"
	"strings"
	"unicode/utf8"
)

// val is a value flowing through the evaluator together with the path that
// produced it. ok reports whether path is meaningful; expressions that do not
// denote a location in the input (literals, arithmetic, ...) clear it, and
// path/1 rejects those.
type val struct {
	v    any
	path []any
	ok   bool
}

func plain(v any) val { return val{v: v} }

// child derives the value at key k of x, carrying the path when x has one.
func (x val) child(k any, v any) val {
	if !x.ok {
		return val{v: v}
	}
	return val{v: v, path: append(clonePath(x.path), k), ok: true}
}

// envKind distinguishes the three kinds of binding an environment frame holds.
type envKind int

const (
	envVar envKind = iota
	envFunc
	envLabel
)

// env is an immutable linked list of bindings. Sharing frames rather than maps
// keeps closures cheap and makes shadowing trivially correct.
type env struct {
	parent *env
	kind   envKind
	name   string
	value  any
	fn     *closure
	label  *labelToken
}

func (e *env) bindVar(name string, v any) *env {
	return &env{parent: e, kind: envVar, name: name, value: v}
}

func (e *env) bindFunc(key string, c *closure) *env {
	return &env{parent: e, kind: envFunc, name: key, fn: c}
}

func (e *env) bindLabel(name string, t *labelToken) *env {
	return &env{parent: e, kind: envLabel, name: name, label: t}
}

func (e *env) lookupVar(name string) (any, bool) {
	for f := e; f != nil; f = f.parent {
		if f.kind == envVar && f.name == name {
			return f.value, true
		}
	}
	return nil, false
}

func (e *env) lookupFunc(key string) (*closure, bool) {
	for f := e; f != nil; f = f.parent {
		if f.kind == envFunc && f.name == key {
			return f.fn, true
		}
	}
	return nil, false
}

func (e *env) lookupLabel(name string) (*labelToken, bool) {
	for f := e; f != nil; f = f.parent {
		if f.kind == envLabel && f.name == name {
			return f.label, true
		}
	}
	return nil, false
}

// closure is either a user-defined (or argument) filter together with the
// environment it was written in, or a native builtin.
type closure struct {
	params []string
	body   node
	env    *env
}

// downstreamErr wraps an error produced by a downstream consumer so that
// try/catch and "//" do not mistake it for an error raised by their own body.
type downstreamErr struct{ err error }

func (d *downstreamErr) Error() string { return d.err.Error() }
func (d *downstreamErr) Unwrap() error { return d.err }

func shield(emit func(val) error) func(val) error {
	return func(v val) error {
		if err := emit(v); err != nil {
			return &downstreamErr{err}
		}
		return nil
	}
}

func unshield(err error) error {
	var d *downstreamErr
	if errors.As(err, &d) {
		return d.err
	}
	return err
}

// isRaised reports whether err is an error raised by the jq program itself,
// which try/catch and "?" may intercept.
func isRaised(err error) (*errValue, bool) {
	if err == nil {
		return nil, false
	}
	var d *downstreamErr
	if errors.As(err, &d) {
		return nil, false
	}
	var e *errValue
	if errors.As(err, &e) {
		return e, true
	}
	return nil, false
}

// evaluator carries per-run state: the step budget and the root input, which
// "input"/"inputs" and $__loc__ style builtins consult.
type evaluator struct {
	steps    int64
	maxSteps int64
	depth    int
	maxDepth int
	// pathMode counts how many enclosing path expressions are being evaluated.
	// While it is non-zero, indexing a value that has no path is reported as an
	// invalid path expression rather than as a plain type error.
	pathMode int
}

// pathErr reports an attempt to index a value that does not denote a location
// in the input while a path expression is being evaluated.
func (ev *evaluator) pathErr(what string, key any, v any) error {
	if key == nil {
		return typeErrf("Invalid path expression near attempt to iterate through %s", truncDump(v))
	}
	return typeErrf("Invalid path expression near attempt to access element %s of %s", truncDump(key), truncDump(v))
}

func (ev *evaluator) tick() error {
	ev.steps++
	if ev.maxSteps > 0 && ev.steps > ev.maxSteps {
		return ErrStepLimit
	}
	if ev.maxDepth > 0 && ev.depth > ev.maxDepth {
		return ErrStepLimit
	}
	return nil
}

func (ev *evaluator) eval(n node, in val, e *env, emit func(val) error) error {
	if err := ev.tick(); err != nil {
		return err
	}
	ev.depth++
	err := ev.eval1(n, in, e, emit)
	ev.depth--
	return err
}

// evalValue evaluates a sub-expression that is never itself part of the
// surrounding path: an index key, a slice bound, an operand, an object key.
// Path-mode diagnostics are suspended for its duration.
func (ev *evaluator) evalValue(n node, in val, e *env, emit func(val) error) error {
	saved := ev.pathMode
	ev.pathMode = 0
	err := ev.eval(n, in, e, func(x val) error {
		ev.pathMode = saved
		err := emit(x)
		ev.pathMode = 0
		return err
	})
	ev.pathMode = saved
	return err
}

func (ev *evaluator) eval1(n node, in val, e *env, emit func(val) error) error {
	switch t := n.(type) {
	case *identityNode:
		return emit(in)

	case *recurseDefaultNode:
		return ev.eval(&callNode{name: "recurse"}, in, e, emit)

	case *literalNode:
		return emit(plain(t.val))

	case *stringNode:
		return ev.evalString(t, in, e, emit)

	case *formatNode:
		s, err := applyFormat(t.name, in.v)
		if err != nil {
			return err
		}
		return emit(plain(s))

	case *locNode:
		return emit(plain(map[string]any{"file": "<top-level>", "line": float64(t.line)}))

	case *fieldNode:
		return ev.eval(t.target, in, e, func(x val) error {
			if ev.pathMode > 0 && !x.ok {
				if t.optional {
					return nil
				}
				return ev.pathErr("access", t.name, x.v)
			}
			r, err := indexValue(x.v, t.name)
			if err != nil {
				if t.optional {
					return nil
				}
				return err
			}
			return emit(x.child(t.name, r))
		})

	case *indexNode:
		return ev.eval(t.target, in, e, func(x val) error {
			return ev.evalValue(t.index, in, e, func(k val) error {
				if arr, ok := x.v.([]any); ok {
					if sub, ok := k.v.([]any); ok {
						return emit(plain(indicesOf(arr, sub)))
					}
				}
				if ev.pathMode > 0 && !x.ok {
					if t.optional {
						return nil
					}
					return ev.pathErr("access", k.v, x.v)
				}
				r, err := indexValue(x.v, k.v)
				if err != nil {
					if t.optional {
						return nil
					}
					return err
				}
				return emit(x.child(normalizeKey(k.v), r))
			})
		})

	case *sliceNode:
		return ev.evalSlice(t, in, e, emit)

	case *iterateNode:
		return ev.eval(t.target, in, e, func(x val) error {
			if ev.pathMode > 0 && !x.ok {
				if t.optional {
					return nil
				}
				return ev.pathErr("iterate", nil, x.v)
			}
			switch c := x.v.(type) {
			case []any:
				for i, el := range c {
					if err := emit(x.child(float64(i), el)); err != nil {
						return err
					}
				}
				return nil
			case map[string]any:
				for _, k := range sortedKeys(c) {
					if err := emit(x.child(k, c[k])); err != nil {
						return err
					}
				}
				return nil
			default:
				if t.optional {
					return nil
				}
				return typeErrf("Cannot iterate over %s", describe(x.v))
			}
		})

	case *pipeNode:
		return ev.eval(t.left, in, e, func(x val) error {
			return ev.eval(t.right, x, e, emit)
		})

	case *commaNode:
		if err := ev.eval(t.left, in, e, emit); err != nil {
			return err
		}
		return ev.eval(t.right, in, e, emit)

	case *negNode:
		return ev.evalValue(t.x, in, e, func(x val) error {
			f, ok := x.v.(float64)
			if !ok {
				return typeErrf("%s cannot be negated", describe(x.v))
			}
			return emit(plain(-f))
		})

	case *binopNode:
		return ev.evalBinop(t, in, e, emit)

	case *altNode:
		return ev.evalAlt(t, in, e, emit)

	case *assignNode:
		return ev.evalAssign(t, in, e, emit)

	case *ifNode:
		return ev.eval(t.cond, in, e, func(c val) error {
			if truthy(c.v) {
				return ev.eval(t.then, in, e, emit)
			}
			if t.els == nil {
				return emit(in)
			}
			return ev.eval(t.els, in, e, emit)
		})

	case *tryNode:
		err := ev.eval(t.body, in, e, shield(emit))
		if ev2, ok := isRaised(err); ok {
			if t.short || t.catch == nil {
				return nil
			}
			return ev.eval(t.catch, plain(errorPayload(ev2)), e, emit)
		}
		return unshield(err)

	case *arrayNode:
		out := []any{}
		if t.body != nil {
			err := ev.eval(t.body, in, e, func(x val) error {
				out = append(out, x.v)
				return nil
			})
			if err != nil {
				return err
			}
		}
		return emit(plain(out))

	case *objectNode:
		return ev.evalObject(t, 0, map[string]any{}, in, e, emit)

	case *varNode:
		if t.name == "ENV" {
			return emit(plain(envObject()))
		}
		v, ok := e.lookupVar(t.name)
		if !ok {
			return &CompileError{Offset: t.off, Msg: "$" + t.name + " is not defined"}
		}
		return emit(plain(v))

	case *funcDefNode:
		key := t.name + "/" + itoa(len(t.params))
		cl := &closure{params: t.params, body: t.body}
		e2 := e.bindFunc(key, cl)
		cl.env = e2
		return ev.eval(t.next, in, e2, emit)

	case *callNode:
		return ev.evalCall(t, in, e, emit)

	case *labelNode:
		tok := &labelToken{name: t.name}
		e2 := e.bindLabel(t.name, tok)
		err := ev.eval(t.body, in, e2, shield(emit))
		var b *breakErr
		if errors.As(err, &b) && b.label == tok {
			return nil
		}
		return unshield(err)

	case *breakNode:
		tok, ok := e.lookupLabel(t.name)
		if !ok {
			return &CompileError{Offset: t.off, Msg: "$*label-" + t.name + " is not defined"}
		}
		return &breakErr{label: tok}

	case *bindNode:
		return ev.evalBind(t, in, e, emit)

	case *reduceNode:
		return ev.evalReduce(t, in, e, emit)

	case *foreachNode:
		return ev.evalForeach(t, in, e, emit)
	}
	return errf("internal: unsupported expression")
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b [8]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}

// errorPayload is the value a catch clause sees.
func errorPayload(e *errValue) any {
	if e.msg != "" && e.val == nil {
		return e.msg
	}
	return e.val
}

func (ev *evaluator) evalString(t *stringNode, in val, e *env, emit func(val) error) error {
	// The last interpolation varies slowest, matching jq.
	var walk func(i int, suffix string) error
	walk = func(i int, suffix string) error {
		if i < 0 {
			return emit(plain(suffix))
		}
		p := t.parts[i]
		if !p.isExpr {
			return walk(i-1, p.lit+suffix)
		}
		return ev.evalValue(p.expr, in, e, func(x val) error {
			s, err := applyFormat(t.format, x.v)
			if err != nil {
				return err
			}
			return walk(i-1, s+suffix)
		})
	}
	return walk(len(t.parts)-1, "")
}

func (ev *evaluator) evalObject(t *objectNode, i int, acc map[string]any, in val, e *env, emit func(val) error) error {
	if i >= len(t.entries) {
		out := make(map[string]any, len(acc))
		for k, v := range acc {
			out[k] = v
		}
		return emit(plain(out))
	}
	ent := t.entries[i]
	return ev.evalValue(ent.key, in, e, func(k val) error {
		ks, ok := k.v.(string)
		if !ok {
			return typeErrf("Object keys must be strings, not %s", describe(k.v))
		}
		return ev.evalValue(ent.val, in, e, func(v val) error {
			prev, had := acc[ks]
			acc[ks] = v.v
			err := ev.evalObject(t, i+1, acc, in, e, emit)
			if had {
				acc[ks] = prev
			} else {
				delete(acc, ks)
			}
			return err
		})
	})
}

func (ev *evaluator) evalSlice(t *sliceNode, in val, e *env, emit func(val) error) error {
	withOpt := func(err error) error {
		if t.optional {
			if _, ok := isRaised(err); ok {
				return nil
			}
		}
		return err
	}
	return ev.eval(t.target, in, e, func(x val) error {
		evalBound := func(n node, k func(any) error) error {
			if n == nil {
				return k(nil)
			}
			return ev.evalValue(n, in, e, func(b val) error { return k(b.v) })
		}
		return evalBound(t.to, func(to any) error {
			return evalBound(t.from, func(from any) error {
				r, err := sliceValue(x.v, from, to)
				if err != nil {
					return withOpt(err)
				}
				key := map[string]any{"start": from, "end": to}
				return emit(x.child(key, r))
			})
		})
	})
}

func (ev *evaluator) evalBinop(t *binopNode, in val, e *env, emit func(val) error) error {
	switch t.op {
	case "and":
		return ev.eval(t.left, in, e, func(a val) error {
			if !truthy(a.v) {
				return emit(plain(false))
			}
			return ev.eval(t.right, in, e, func(b val) error {
				return emit(plain(truthy(b.v)))
			})
		})
	case "or":
		return ev.eval(t.left, in, e, func(a val) error {
			if truthy(a.v) {
				return emit(plain(true))
			}
			return ev.eval(t.right, in, e, func(b val) error {
				return emit(plain(truthy(b.v)))
			})
		})
	}
	// jq iterates the right operand in the outer loop.
	return ev.evalValue(t.right, in, e, func(b val) error {
		return ev.evalValue(t.left, in, e, func(a val) error {
			r, err := binop(t.op, a.v, b.v)
			if err != nil {
				return err
			}
			return emit(plain(r))
		})
	})
}

func (ev *evaluator) evalAlt(t *altNode, in val, e *env, emit func(val) error) error {
	found := false
	err := ev.eval(t.left, in, e, func(x val) error {
		if !truthy(x.v) {
			return nil
		}
		found = true
		if err := emit(x); err != nil {
			return &downstreamErr{err}
		}
		return nil
	})
	if err != nil {
		if _, ok := isRaised(err); !ok {
			return unshield(err)
		}
	}
	if found {
		return nil
	}
	return ev.eval(t.right, in, e, emit)
}

func (ev *evaluator) evalBind(t *bindNode, in val, e *env, emit func(val) error) error {
	var allVars []string
	for _, p := range t.pats {
		allVars = patternVars(p, allVars)
	}
	return ev.eval(t.src, in, e, func(x val) error {
		var try func(i int) error
		try = func(i int) error {
			pat := t.pats[i]
			last := i == len(t.pats)-1
			base := e
			if len(t.pats) > 1 {
				for _, name := range allVars {
					base = base.bindVar(name, nil)
				}
			}
			err := ev.bindPattern(pat, x.v, base, in, e, func(e2 *env) error {
				return ev.eval(t.body, in, e2, shield(emit))
			})
			if err != nil {
				if _, ok := isRaised(err); ok && !last {
					return try(i + 1)
				}
				return unshield(err)
			}
			return nil
		}
		return try(0)
	})
}

// bindPattern binds pat against v, extending base, and calls k with the
// extended environment for every combination the pattern generates. in and e
// give the input and environment key expressions are evaluated against.
func (ev *evaluator) bindPattern(pat *pattern, v any, base *env, in val, e *env, k func(*env) error) error {
	switch pat.kind {
	case patVar:
		return k(base.bindVar(pat.name, v))
	case patArray:
		if v != nil {
			if _, ok := v.([]any); !ok {
				return typeErrf("Cannot index %s with number", typeName(v))
			}
		}
		var step func(i int, cur *env) error
		step = func(i int, cur *env) error {
			if i >= len(pat.arr) {
				return k(cur)
			}
			el, err := indexValue(v, float64(i))
			if err != nil {
				return err
			}
			return ev.bindPattern(pat.arr[i], el, cur, in, e, func(next *env) error {
				return step(i+1, next)
			})
		}
		return step(0, base)
	case patObject:
		var step func(i int, cur *env) error
		step = func(i int, cur *env) error {
			if i >= len(pat.obj) {
				return k(cur)
			}
			ent := pat.obj[i]
			return ev.eval(ent.key, in, cur, func(kv val) error {
				ks, ok := kv.v.(string)
				if !ok {
					return typeErrf("Cannot index object with %s", typeName(kv.v))
				}
				el, err := indexValue(v, ks)
				if err != nil {
					return err
				}
				next := cur
				if ent.keyVar != "" {
					next = next.bindVar(ent.keyVar, el)
				}
				if ent.val == nil {
					return step(i+1, next)
				}
				return ev.bindPattern(ent.val, el, next, in, e, func(n2 *env) error {
					return step(i+1, n2)
				})
			})
		}
		return step(0, base)
	}
	return errf("internal: bad pattern")
}

func (ev *evaluator) evalReduce(t *reduceNode, in val, e *env, emit func(val) error) error {
	return ev.eval(t.init, in, e, func(initv val) error {
		acc := initv.v
		err := ev.eval(t.src, in, e, func(x val) error {
			return ev.bindPattern(t.pat, x.v, e, in, e, func(e2 *env) error {
				var next any
				got := false
				err := ev.eval(t.update, plain(acc), e2, func(u val) error {
					next = u.v
					got = true
					return nil
				})
				if err != nil {
					return err
				}
				if got {
					acc = next
				} else {
					acc = nil
				}
				return nil
			})
		})
		if err != nil {
			return err
		}
		return emit(plain(acc))
	})
}

func (ev *evaluator) evalForeach(t *foreachNode, in val, e *env, emit func(val) error) error {
	return ev.eval(t.init, in, e, func(initv val) error {
		acc := initv.v
		return ev.eval(t.src, in, e, func(x val) error {
			return ev.bindPattern(t.pat, x.v, e, in, e, func(e2 *env) error {
				return ev.eval(t.update, plain(acc), e2, func(u val) error {
					acc = u.v
					if t.extract == nil {
						return emit(u)
					}
					return ev.eval(t.extract, u, e2, emit)
				})
			})
		})
	})
}

func (ev *evaluator) evalCall(t *callNode, in val, e *env, emit func(val) error) error {
	key := t.name + "/" + itoa(len(t.args))
	if cl, ok := e.lookupFunc(key); ok {
		callEnv := cl.env
		for i, p := range cl.params {
			callEnv = callEnv.bindFunc(p+"/0", &closure{body: t.args[i], env: e})
		}
		return ev.eval(cl.body, in, callEnv, emit)
	}
	if b, ok := natives[key]; ok {
		return b.fn(ev, in, argClosures(t.args, e), e, emit)
	}
	return &CompileError{Offset: t.off, Msg: t.name + "/" + itoa(len(t.args)) + " is not defined"}
}

func argClosures(args []node, e *env) []*closure {
	out := make([]*closure, len(args))
	for i, a := range args {
		out[i] = &closure{body: a, env: e}
	}
	return out
}

// call runs a zero-argument closure with the given input.
func (ev *evaluator) call(c *closure, in val, emit func(val) error) error {
	return ev.eval(c.body, in, c.env, emit)
}

// errStopIteration unwinds evaluation without reporting a failure. It backs
// "halt" and the internal "take the first output" helpers.
var errStopIteration = errors.New("jq: stop")

// describe renders a value for an error message the way jq does: the type name
// followed by a truncated JSON rendering.
func describe(v any) string { return typeName(v) + " (" + truncDump(v) + ")" }

// truncDump renders a value as JSON, truncated the way jq truncates values
// embedded in error messages.
func truncDump(v any) string {
	b, err := Marshal(v)
	if err != nil {
		return "?"
	}
	s := string(b)
	if len(s) <= 29 {
		return s
	}
	cut := 25
	for cut > 0 && !utf8.RuneStart(s[cut]) {
		cut--
	}
	s = s[:cut] + "..."
	if _, isStr := v.(string); isStr {
		s += `"`
	}
	return s
}

// binop applies a binary arithmetic or comparison operator.
func binop(op string, a, b any) (any, error) {
	switch op {
	case "==":
		return equalValues(a, b), nil
	case "!=":
		return !equalValues(a, b), nil
	case "<":
		return compareValues(a, b) < 0, nil
	case "<=":
		return compareValues(a, b) <= 0, nil
	case ">":
		return compareValues(a, b) > 0, nil
	case ">=":
		return compareValues(a, b) >= 0, nil
	case "+":
		return addValues(a, b)
	case "-":
		return subValues(a, b)
	case "*":
		return mulValues(a, b)
	case "/":
		return divValues(a, b)
	case "%":
		return modValues(a, b)
	}
	return nil, errf("internal: unknown operator %s", op)
}

func addValues(a, b any) (any, error) {
	if a == nil {
		return b, nil
	}
	if b == nil {
		return a, nil
	}
	switch x := a.(type) {
	case float64:
		if y, ok := b.(float64); ok {
			return x + y, nil
		}
	case string:
		if y, ok := b.(string); ok {
			return x + y, nil
		}
	case []any:
		if y, ok := b.([]any); ok {
			out := make([]any, 0, len(x)+len(y))
			out = append(out, x...)
			out = append(out, y...)
			return out, nil
		}
	case map[string]any:
		if y, ok := b.(map[string]any); ok {
			out := make(map[string]any, len(x)+len(y))
			for k, v := range x {
				out[k] = v
			}
			for k, v := range y {
				out[k] = v
			}
			return out, nil
		}
	}
	return nil, typeErrf("%s and %s cannot be added", describe(a), describe(b))
}

func subValues(a, b any) (any, error) {
	switch x := a.(type) {
	case float64:
		if y, ok := b.(float64); ok {
			return x - y, nil
		}
	case []any:
		if y, ok := b.([]any); ok {
			out := []any{}
			for _, el := range x {
				keep := true
				for _, r := range y {
					if equalValues(el, r) {
						keep = false
						break
					}
				}
				if keep {
					out = append(out, el)
				}
			}
			return out, nil
		}
	}
	return nil, typeErrf("%s and %s cannot be subtracted", describe(a), describe(b))
}

func mulValues(a, b any) (any, error) {
	switch x := a.(type) {
	case float64:
		if y, ok := b.(float64); ok {
			return x * y, nil
		}
		if y, ok := b.(string); ok {
			return repeatString(y, x)
		}
	case string:
		if y, ok := b.(float64); ok {
			return repeatString(x, y)
		}
	case map[string]any:
		if y, ok := b.(map[string]any); ok {
			return deepMerge(x, y), nil
		}
	}
	return nil, typeErrf("%s and %s cannot be multiplied", describe(a), describe(b))
}

// maxRepeatLength bounds the result of "string * number" so that a huge
// multiplier fails with an error instead of exhausting memory.
const maxRepeatLength = 1 << 26

func repeatString(s string, n float64) (any, error) {
	if n < 0 || math.IsNaN(n) {
		return nil, nil
	}
	count := int(n)
	if len(s)*count > maxRepeatLength {
		return nil, errf("Repeat string result too long")
	}
	return strings.Repeat(s, count), nil
}

func deepMerge(a, b map[string]any) map[string]any {
	out := make(map[string]any, len(a)+len(b))
	for k, v := range a {
		out[k] = v
	}
	for k, v := range b {
		if av, ok := out[k]; ok {
			am, aok := av.(map[string]any)
			bm, bok := v.(map[string]any)
			if aok && bok {
				out[k] = deepMerge(am, bm)
				continue
			}
		}
		out[k] = v
	}
	return out
}

func divValues(a, b any) (any, error) {
	switch x := a.(type) {
	case float64:
		if y, ok := b.(float64); ok {
			if y == 0 {
				return nil, typeErrf("%s and %s cannot be divided because the divisor is zero", describe(a), describe(b))
			}
			return x / y, nil
		}
	case string:
		if y, ok := b.(string); ok {
			return splitString(x, y), nil
		}
	}
	return nil, typeErrf("%s and %s cannot be divided", describe(a), describe(b))
}

func splitString(s, sep string) []any {
	out := []any{}
	if s == "" {
		return out
	}
	if sep == "" {
		return out
	}
	for _, p := range strings.Split(s, sep) {
		out = append(out, p)
	}
	return out
}

func modValues(a, b any) (any, error) {
	x, ok1 := a.(float64)
	y, ok2 := b.(float64)
	if !ok1 || !ok2 {
		return nil, typeErrf("%s and %s cannot be divided", describe(a), describe(b))
	}
	if math.IsNaN(x) || math.IsNaN(y) {
		return math.NaN(), nil
	}
	xi, yi := toInt(x), toInt(y)
	if yi == 0 {
		return nil, typeErrf("%s and %s cannot be divided (remainder) because the divisor is zero", describe(a), describe(b))
	}
	return float64(xi % yi), nil
}

func toInt(f float64) int {
	if math.IsNaN(f) {
		return 0
	}
	if f > math.MaxInt32 {
		return math.MaxInt32
	}
	if f < math.MinInt32 {
		return math.MinInt32
	}
	return int(f)
}
