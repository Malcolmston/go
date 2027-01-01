// Package jsonata evaluates a bounded JSONata expression subset against
// JSON-compatible data entirely in Go.
package jsonata

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Error carries a JSONata-style diagnostic code.
type Error struct{ Code, Message string }

func (e *Error) Error() string           { return e.Code + ": " + e.Message }
func failure(code, message string) error { return &Error{code, message} }

// Result distinguishes JSON null (Defined=true, Value=nil) from undefined.
type Result struct {
	Defined bool
	Value   any
}

func (r Result) MarshalJSON() ([]byte, error) {
	m := map[string]any{"defined": r.Defined}
	if r.Defined {
		m["value"] = r.Value
	}
	return json.Marshal(m)
}

// Expression is an immutable compiled expression. It may be evaluated repeatedly.
type Expression struct{ root *expr }

type token struct{ kind, text string }
type lexer struct {
	tokens []token
	i      int
}

var numberPattern = regexp.MustCompile(`^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?`)

func nameStart(b byte) bool { return b == '_' || b >= 'A' && b <= 'Z' || b >= 'a' && b <= 'z' }
func namePart(b byte) bool  { return nameStart(b) || b >= '0' && b <= '9' }
func scan(source string) (*lexer, error) {
	tokens := []token{}
	if len(source) > 65536 {
		return nil, failure("S0201", "expression exceeds 65536 bytes")
	}
	for i := 0; i < len(source); {
		b := source[i]
		if strings.ContainsRune(" \r\n\t", rune(b)) {
			i++
			continue
		}
		if b == '"' {
			start := i
			i++
			for i < len(source) && source[i] != '"' {
				if source[i] == '\\' {
					i++
				}
				i++
			}
			if i >= len(source) {
				return nil, failure("S0101", "unterminated string")
			}
			i++
			var value string
			if err := json.Unmarshal([]byte(source[start:i]), &value); err != nil {
				return nil, failure("S0101", "invalid string")
			}
			tokens = append(tokens, token{"string", value})
		} else if b == '`' {
			start := i + 1
			i++
			for i < len(source) && source[i] != '`' {
				i++
			}
			if i >= len(source) {
				return nil, failure("S0105", "unterminated quoted property")
			}
			tokens = append(tokens, token{"quoted-name", source[start:i]})
			i++
		} else if b == '$' {
			start := i
			i++
			if i < len(source) && source[i] == '$' {
				i++
			} else {
				for i < len(source) && namePart(source[i]) {
					i++
				}
			}
			tokens = append(tokens, token{"variable", source[start:i]})
		} else if nameStart(b) {
			start := i
			i++
			for i < len(source) && namePart(source[i]) {
				i++
			}
			tokens = append(tokens, token{"name", source[start:i]})
		} else if b >= '0' && b <= '9' {
			value := numberPattern.FindString(source[i:])
			if value == "" {
				return nil, failure("S0102", "invalid number")
			}
			tokens = append(tokens, token{"number", value})
			i += len(value)
		} else if strings.ContainsRune(".[]{}(),:+-*/&=!", rune(b)) {
			p := string(b)
			i++
			if b == '!' && i < len(source) && source[i] == '=' {
				p += "="
				i++
			}
			tokens = append(tokens, token{"symbol", p})
		} else {
			return nil, failure("S0201", fmt.Sprintf("unsupported token %q", b))
		}
		if len(tokens) > 8192 {
			return nil, failure("S0201", "expression exceeds token budget")
		}
	}
	tokens = append(tokens, token{"eof", ""})
	return &lexer{tokens: tokens}, nil
}
func (l *lexer) peek() token { return l.tokens[l.i] }
func (l *lexer) take() token {
	t := l.peek()
	if t.kind != "eof" {
		l.i++
	}
	return t
}
func (l *lexer) accept(s string) bool {
	if l.peek().kind == "symbol" && l.peek().text == s {
		l.take()
		return true
	}
	return false
}
func (l *lexer) expect(s string) error {
	if !l.accept(s) {
		return failure("S0202", "expected "+s)
	}
	return nil
}

type entry struct {
	key   string
	value *expr
}
type expr struct {
	kind, text  string
	literal     any
	left, right *expr
	args        []*expr
	entries     []entry
}

// Compile parses a bounded JSONata expression. It rejects unsupported syntax
// rather than silently interpreting it as a different expression.
func Compile(source string) (*Expression, error) {
	l, err := scan(source)
	if err != nil {
		return nil, err
	}
	root, err := l.parse(0, 0)
	if err != nil {
		return nil, err
	}
	if l.peek().kind != "eof" {
		return nil, failure("S0201", "unexpected token "+l.peek().text)
	}
	return &Expression{root}, nil
}
func precedence(t token) int {
	if t.kind != "symbol" {
		return 0
	}
	switch t.text {
	case "=", "!=":
		return 1
	case "&":
		return 2
	case "+", "-":
		return 3
	case "*", "/":
		return 4
	}
	return 0
}
func (l *lexer) parse(min, depth int) (*expr, error) {
	if depth > 128 {
		return nil, failure("S0201", "expression nesting exceeds 128 levels")
	}
	left, err := l.unary(depth + 1)
	if err != nil {
		return nil, err
	}
	for prec := precedence(l.peek()); prec > min; prec = precedence(l.peek()) {
		op := l.take()
		right, err := l.parse(prec, depth+1)
		if err != nil {
			return nil, err
		}
		left = &expr{kind: "binary", text: op.text, left: left, right: right}
	}
	return left, nil
}
func (l *lexer) unary(depth int) (*expr, error) {
	if depth > 128 {
		return nil, failure("S0201", "expression nesting exceeds 128 levels")
	}
	if l.accept("-") {
		node, err := l.unary(depth + 1)
		return &expr{kind: "negate", left: node}, err
	}
	return l.path(depth + 1)
}
func (l *lexer) path(depth int) (*expr, error) {
	left, err := l.step(depth)
	if err != nil {
		return nil, err
	}
	for l.accept(".") {
		right, err := l.step(depth)
		if err != nil {
			return nil, err
		}
		left = &expr{kind: "path", left: left, right: right}
	}
	return left, nil
}
func (l *lexer) step(depth int) (*expr, error) {
	left, err := l.primary(depth)
	if err != nil {
		return nil, err
	}
	for l.accept("[") {
		index, err := l.parse(0, depth+1)
		if err != nil {
			return nil, err
		}
		if err = l.expect("]"); err != nil {
			return nil, err
		}
		left = &expr{kind: "index", left: left, right: index}
	}
	return left, nil
}
func (l *lexer) list(close string, depth int) ([]*expr, error) {
	items := []*expr{}
	if l.accept(close) {
		return items, nil
	}
	for {
		x, err := l.parse(0, depth+1)
		if err != nil {
			return nil, err
		}
		items = append(items, x)
		if l.accept(close) {
			return items, nil
		}
		if err = l.expect(","); err != nil {
			return nil, err
		}
	}
}
func (l *lexer) primary(depth int) (*expr, error) {
	t := l.take()
	switch t.kind {
	case "number":
		n, err := strconv.ParseFloat(t.text, 64)
		if err != nil || !finite(n) {
			return nil, failure("S0102", "invalid number")
		}
		return &expr{kind: "literal", literal: n}, nil
	case "string":
		return &expr{kind: "literal", literal: t.text}, nil
	case "quoted-name":
		return &expr{kind: "property", text: t.text}, nil
	case "name":
		switch t.text {
		case "true":
			return &expr{kind: "literal", literal: true}, nil
		case "false":
			return &expr{kind: "literal", literal: false}, nil
		case "null":
			return &expr{kind: "literal", literal: nil}, nil
		}
		return &expr{kind: "property", text: t.text}, nil
	case "variable":
		if t.text == "$" || t.text == "$$" {
			return &expr{kind: "context", text: t.text}, nil
		}
		if !l.accept("(") {
			return nil, failure("S0201", "only built-in function calls and $/$$ variables are supported")
		}
		args, err := l.list(")", depth)
		if err != nil {
			return nil, err
		}
		return &expr{kind: "function", text: t.text, args: args}, nil
	case "symbol":
		switch t.text {
		case "(":
			value, err := l.parse(0, depth+1)
			if err != nil {
				return nil, err
			}
			if err = l.expect(")"); err != nil {
				return nil, err
			}
			return value, nil
		case "[":
			items, err := l.list("]", depth)
			if err != nil {
				return nil, err
			}
			return &expr{kind: "array", args: items}, nil
		case "{":
			items := []entry{}
			if l.accept("}") {
				return &expr{kind: "object", entries: items}, nil
			}
			for {
				key := l.take()
				if key.kind != "string" {
					return nil, failure("S0201", "object constructor keys must be quoted strings")
				}
				if err := l.expect(":"); err != nil {
					return nil, err
				}
				value, err := l.parse(0, depth+1)
				if err != nil {
					return nil, err
				}
				items = append(items, entry{key.text, value})
				if l.accept("}") {
					return &expr{kind: "object", entries: items}, nil
				}
				if err = l.expect(","); err != nil {
					return nil, err
				}
			}
		}
	}
	return nil, failure("S0201", "expected an expression")
}

type value struct {
	data                 any
	defined, constructed bool
}

func defined(v any) value { return value{data: v, defined: true} }

// A fresh budget is shared by all evaluation branches, never by compiled
// expressions. It limits both computation and materialized data.
const maxEvaluationWork = 1_000_000
const maxEvaluationBytes = 16 << 20
const maxInputBytes = 8 << 20
const maxValueDepth = 256

type evaluationBudget struct {
	work, bytes int
}

func (b *evaluationBudget) take(work int) error {
	if work < 0 || work > b.work {
		return failure("D9001", "evaluation work limit exceeded")
	}
	b.work -= work
	return nil
}

func (b *evaluationBudget) takeBytes(size int) error {
	if size < 0 || size > b.bytes {
		return failure("D9001", "evaluation data limit exceeded")
	}
	b.bytes -= size
	return nil
}

// Check logical value size before traversing, comparing, serializing or
// returning it. Shared subtrees count each time they would be visited.
func (b *evaluationBudget) inspect(v any, depth int) error {
	if depth > maxValueDepth {
		return failure("D9001", "evaluation value depth limit exceeded")
	}
	if err := b.take(1); err != nil {
		return err
	}
	switch x := v.(type) {
	case string:
		return b.takeBytes(len(x))
	case []any:
		for _, item := range x {
			if err := b.inspect(item, depth+1); err != nil {
				return err
			}
		}
	case map[string]any:
		for key, item := range x {
			if err := b.takeBytes(len(key)); err != nil {
				return err
			}
			if err := b.inspect(item, depth+1); err != nil {
				return err
			}
		}
	}
	return nil
}

type context struct {
	current value
	root    value
	budget  *evaluationBudget
}

func finite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }

// Evaluate normalizes input with encoding/json, preserving undefined in the returned Result.
func (e *Expression) Evaluate(data any) (Result, error) {
	if e == nil || e.root == nil {
		return Result{}, failure("S0201", "no compiled expression")
	}
	b, err := json.Marshal(data)
	if err != nil {
		return Result{}, err
	}
	if len(b) > maxInputBytes {
		return Result{}, failure("D9001", "input data limit exceeded")
	}
	var normalized any
	if err = json.Unmarshal(b, &normalized); err != nil {
		return Result{}, err
	}
	budget := &evaluationBudget{work: maxEvaluationWork, bytes: maxEvaluationBytes}
	v, err := e.root.eval(context{defined(normalized), defined(normalized), budget})
	if err != nil {
		return Result{}, err
	}
	if err := budget.inspect(v.data, 0); err != nil {
		return Result{}, err
	}
	return Result{v.defined, v.data}, nil
}

// Evaluate compiles source and evaluates it against data.
func Evaluate(source string, data any) (Result, error) {
	e, err := Compile(source)
	if err != nil {
		return Result{}, err
	}
	return e.Evaluate(data)
}

func sequence(values []value, budget *evaluationBudget) (value, error) {
	if len(values) == 0 {
		return value{}, nil
	}
	if len(values) == 1 {
		return values[0], nil
	}
	out := []any{}
	for _, v := range values {
		if a, ok := v.data.([]any); ok && !v.constructed {
			if err := budget.take(len(a)); err != nil {
				return value{}, err
			}
			out = append(out, a...)
		} else {
			if err := budget.take(1); err != nil {
				return value{}, err
			}
			out = append(out, v.data)
		}
	}
	if len(out) == 0 {
		return value{}, nil
	}
	if len(out) == 1 {
		return defined(out[0]), nil
	}
	return defined(out), nil
}
func projection(base value, eval func(context) (value, error), ctx context) (value, error) {
	if !base.defined {
		return value{}, nil
	}
	if arr, ok := base.data.([]any); ok {
		if err := ctx.budget.take(len(arr)); err != nil {
			return value{}, err
		}
		values := []value{}
		for _, item := range arr {
			v, err := eval(context{defined(item), ctx.root, ctx.budget})
			if err != nil {
				return value{}, err
			}
			if v.defined {
				values = append(values, v)
			}
		}
		return sequence(values, ctx.budget)
	}
	return eval(context{base, ctx.root, ctx.budget})
}
func property(ctx context, name string) (value, error) {
	if err := ctx.budget.take(1); err != nil {
		return value{}, err
	}
	if obj, ok := ctx.current.data.(map[string]any); ok {
		if v, exists := obj[name]; exists {
			return defined(v), nil
		}
		return value{}, nil
	}
	if _, ok := ctx.current.data.([]any); ok {
		return projection(ctx.current, func(c context) (value, error) { return property(c, name) }, ctx)
	}
	return value{}, nil
}
func numeric(v value) (float64, bool) { n, ok := v.data.(float64); return n, ok && v.defined }
func (e *expr) eval(ctx context) (value, error) {
	if err := ctx.budget.take(1); err != nil {
		return value{}, err
	}
	switch e.kind {
	case "literal":
		return defined(e.literal), nil
	case "context":
		if e.text == "$$" {
			return ctx.root, nil
		}
		return ctx.current, nil
	case "property":
		return property(ctx, e.text)
	case "path":
		base, err := e.left.eval(ctx)
		if err != nil {
			return value{}, err
		}
		return projection(base, e.right.eval, ctx)
	case "index":
		base, err := e.left.eval(ctx)
		if err != nil || !base.defined {
			return base, err
		}
		index, err := e.right.eval(ctx)
		if err != nil {
			return value{}, err
		}
		n, ok := numeric(index)
		if !ok || !finite(n) {
			return value{}, failure("T2010", "only numeric indexes are supported")
		}
		items, ok := base.data.([]any)
		if !ok {
			items = []any{base.data}
		}
		n = math.Floor(n)
		if n < 0 {
			n += float64(len(items))
		}
		if n < 0 || n >= float64(len(items)) {
			return value{}, nil
		}
		return defined(items[int(n)]), nil
	case "array":
		arr := []any{}
		for _, node := range e.args {
			v, err := node.eval(ctx)
			if err != nil {
				return value{}, err
			}
			if !v.defined {
				continue
			}
			if xs, ok := v.data.([]any); ok && !v.constructed {
				if err := ctx.budget.take(len(xs)); err != nil {
					return value{}, err
				}
				arr = append(arr, xs...)
			} else {
				arr = append(arr, v.data)
			}
		}
		return value{data: arr, defined: true, constructed: true}, nil
	case "object":
		obj := map[string]any{}
		for _, entry := range e.entries {
			v, err := entry.value.eval(ctx)
			if err != nil {
				return value{}, err
			}
			if v.defined {
				obj[entry.key] = v.data
			}
		}
		return defined(obj), nil
	case "negate":
		v, err := e.left.eval(ctx)
		if err != nil || !v.defined {
			return v, err
		}
		n, ok := numeric(v)
		if !ok {
			return value{}, failure("D1002", "unary minus requires a number")
		}
		return defined(-n), nil
	case "binary":
		a, err := e.left.eval(ctx)
		if err != nil {
			return value{}, err
		}
		b, err := e.right.eval(ctx)
		if err != nil {
			return value{}, err
		}
		return binary(e.text, a, b, ctx.budget)
	case "function":
		args := []value{}
		for _, node := range e.args {
			v, err := node.eval(ctx)
			if err != nil {
				return value{}, err
			}
			args = append(args, v)
		}
		return call(e.text, args, ctx)
	}
	return value{}, failure("S0201", "unsupported expression")
}
func jsonString(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if enc.Encode(v) != nil {
		return ""
	}
	return strings.TrimSuffix(buf.String(), "\n")
}
func binary(op string, a, b value, budget *evaluationBudget) (value, error) {
	if op == "=" || op == "!=" || op == "&" {
		for _, v := range []value{a, b} {
			if err := budget.inspect(v.data, 0); err != nil {
				return value{}, err
			}
		}
	}
	if op == "=" || op == "!=" {
		if !a.defined || !b.defined {
			return defined(false), nil
		}
		equal := reflect.DeepEqual(a.data, b.data)
		if op == "!=" {
			equal = !equal
		}
		return defined(equal), nil
	}
	if op == "&" {
		left, right := "", ""
		if a.defined {
			left = jsonString(a.data)
		}
		if b.defined {
			right = jsonString(b.data)
		}
		if err := budget.takeBytes(len(left) + len(right)); err != nil {
			return value{}, err
		}
		return defined(left + right), nil
	}
	if !a.defined || !b.defined {
		return value{}, nil
	}
	x, ok := numeric(a)
	if !ok {
		return value{}, failure("T2001", "left operand must be numeric")
	}
	y, ok := numeric(b)
	if !ok {
		return value{}, failure("T2002", "right operand must be numeric")
	}
	var n float64
	switch op {
	case "+":
		n = x + y
	case "-":
		n = x - y
	case "*":
		n = x * y
	case "/":
		n = x / y
	}
	if !finite(n) {
		return value{}, failure("D1001", "non-finite number is not supported")
	}
	return defined(n), nil
}
func boolValue(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case bool:
		return x
	case float64:
		return x != 0
	case string:
		return x != ""
	case []any:
		for _, e := range x {
			if boolValue(e) {
				return true
			}
		}
		return false
	case map[string]any:
		return len(x) > 0
	}
	return false
}
func arrayOf(v value) []any {
	if a, ok := v.data.([]any); ok {
		return a
	}
	return []any{v.data}
}
func call(name string, args []value, ctx context) (value, error) {
	switch name {
	case "$exists", "$count", "$sum", "$min", "$max", "$average", "$length", "$uppercase", "$lowercase", "$join", "$string", "$boolean", "$not", "$number":
	default:
		return value{}, failure("T1006", "attempted to invoke an unsupported function")
	}
	implicit := len(args) == 0
	signatureFailure := func(message string) error {
		if implicit {
			return failure("T0411", message)
		}
		return failure("T0410", message)
	}
	// String and boolean conversion functions accept the current context as an
	// implicit argument in upstream's signatures.
	switch name {
	case "$length", "$uppercase", "$lowercase", "$string", "$number", "$boolean", "$not":
		if len(args) == 0 {
			args = append(args, ctx.current)
		}
	}
	if name == "$join" {
		if len(args) < 1 || len(args) > 2 {
			return value{}, failure("T0410", "join expects one or two arguments")
		}
	} else if len(args) != 1 {
		return value{}, failure("T0410", "function expects one argument")
	}
	v := args[0]
	// Built-ins can traverse or serialize their arguments; charge these
	// traversals before invoking them, including repeated logical subtrees.
	for _, arg := range args {
		if err := ctx.budget.inspect(arg.data, 0); err != nil {
			return value{}, err
		}
	}
	switch name {
	case "$exists":
		return defined(v.defined), nil
	case "$count":
		if !v.defined {
			return defined(float64(0)), nil
		}
		return defined(float64(len(arrayOf(v)))), nil
	case "$sum", "$min", "$max", "$average":
		if !v.defined {
			return value{}, nil
		}
		arr := arrayOf(v)
		sum, min, max := float64(0), math.Inf(1), math.Inf(-1)
		for _, item := range arr {
			n, ok := item.(float64)
			if !ok {
				return value{}, failure("T0412", "expected an array of numbers")
			}
			sum += n
			if n < min {
				min = n
			}
			if n > max {
				max = n
			}
		}
		if name == "$sum" {
			if !finite(sum) {
				return value{}, failure("D1001", "non-finite sum")
			}
			return defined(sum), nil
		}
		if len(arr) == 0 {
			return value{}, nil
		}
		switch name {
		case "$min":
			return defined(min), nil
		case "$max":
			return defined(max), nil
		default:
			return defined(sum / float64(len(arr))), nil
		}
	case "$length", "$uppercase", "$lowercase":
		if !v.defined {
			return value{}, nil
		}
		s, ok := v.data.(string)
		if !ok {
			return value{}, signatureFailure("expected string")
		}
		switch name {
		case "$length":
			return defined(float64(utf8.RuneCountInString(s))), nil
		case "$uppercase":
			return defined(strings.ToUpper(s)), nil
		default:
			return defined(strings.ToLower(s)), nil
		}
	case "$join":
		if !v.defined {
			return value{}, nil
		}
		sep := ""
		if len(args) == 2 && args[1].defined {
			var ok bool
			sep, ok = args[1].data.(string)
			if !ok {
				return value{}, failure("T0410", "join separator must be a string")
			}
		}
		a := arrayOf(v)
		ss := make([]string, len(a))
		for i, item := range a {
			var ok bool
			ss[i], ok = item.(string)
			if !ok {
				return value{}, failure("T0412", "join requires strings")
			}
		}
		for i, item := range ss {
			if err := ctx.budget.takeBytes(len(item)); err != nil {
				return value{}, err
			}
			if i > 0 {
				if err := ctx.budget.takeBytes(len(sep)); err != nil {
					return value{}, err
				}
			}
		}
		return defined(strings.Join(ss, sep)), nil
	case "$string":
		if !v.defined {
			return value{}, nil
		}
		return defined(jsonString(v.data)), nil
	case "$boolean", "$not":
		if !v.defined {
			return value{}, nil
		}
		b := boolValue(v.data)
		if name == "$not" {
			b = !b
		}
		return defined(b), nil
	case "$number":
		if !v.defined {
			return value{}, nil
		}
		switch n := v.data.(type) {
		case float64:
			return v, nil
		case bool:
			if n {
				return defined(float64(1)), nil
			}
			return defined(float64(0)), nil
		case string:
			if n == "" || strings.TrimSpace(n) != n {
				return value{}, failure("D3030", "cannot cast string to a number")
			}
			if len(n) > 2 && (strings.HasPrefix(strings.ToLower(n), "0x") || strings.HasPrefix(strings.ToLower(n), "0b") || strings.HasPrefix(strings.ToLower(n), "0o")) {
				num, err := strconv.ParseUint(n, 0, 64)
				if err == nil {
					return defined(float64(num)), nil
				}
			}
			num, err := strconv.ParseFloat(n, 64)
			if err != nil || !finite(num) {
				return value{}, failure("D3030", "cannot cast value to a number")
			}
			return defined(num), nil
		default:
			return value{}, signatureFailure("invalid number argument")
		}
	}
	return value{}, failure("T1006", "attempted to invoke an unsupported function")
}
