package jq

import "errors"

// DefaultMaxSteps is the number of evaluation steps a Query is allowed to take
// before it fails with ErrStepLimit. It bounds otherwise non-terminating
// programs such as "repeat(.)" or "recurse(.+1)". Change it per query with
// Query.WithMaxSteps.
const DefaultMaxSteps int64 = 10_000_000

// DefaultMaxDepth bounds how deeply expressions may nest at run time, which
// keeps a runaway recursive definition from exhausting the goroutine stack
// before the step budget notices.
const DefaultMaxDepth = 100_000

// Query is a compiled jq program. A Query is immutable and safe for concurrent
// use by multiple goroutines; the option methods return a modified copy.
type Query struct {
	program  string
	ast      node
	vars     map[string]any
	maxSteps int64
	maxDepth int
}

// Compile parses and compiles a jq program. The returned *Query may be run any
// number of times, against any number of inputs. Syntax errors and references
// to undefined functions or variables are reported as *CompileError, which
// matches errors.Is(err, jq.ErrCompile).
func Compile(program string) (*Query, error) {
	p, err := newParser(program, 0)
	if err != nil {
		var ce *CompileError
		if errors.As(err, &ce) {
			ce.Program = program
		}
		return nil, err
	}
	n, err := p.parseProgram()
	if err != nil {
		var ce *CompileError
		if errors.As(err, &ce) {
			ce.Program = program
		}
		return nil, err
	}
	return &Query{
		program:  program,
		ast:      n,
		maxSteps: DefaultMaxSteps,
		maxDepth: DefaultMaxDepth,
	}, nil
}

// MustCompile is like Compile but panics if the program does not compile. It
// is intended for package-level variables holding known-good programs.
func MustCompile(program string) *Query {
	q, err := Compile(program)
	if err != nil {
		panic(err)
	}
	return q
}

// Eval compiles program and runs it against input in one call, returning every
// output value the program produces.
func Eval(program string, input any) ([]any, error) {
	q, err := Compile(program)
	if err != nil {
		return nil, err
	}
	return q.Run(input)
}

// String returns the program text the Query was compiled from.
func (q *Query) String() string { return q.program }

// WithVariables returns a copy of q in which the given names are bound as jq
// variables, so a program may refer to them as $name. The values must be jq
// values (nil, bool, float64, string, []any or map[string]any).
func (q *Query) WithVariables(vars map[string]any) *Query {
	c := *q
	c.vars = make(map[string]any, len(vars))
	for k, v := range vars {
		c.vars[k] = v
	}
	return &c
}

// WithMaxSteps returns a copy of q with a different evaluation step budget. A
// value of zero or less disables the budget entirely, in which case the caller
// is responsible for stopping runaway programs from RunFunc.
func (q *Query) WithMaxSteps(n int64) *Query {
	c := *q
	c.maxSteps = n
	return &c
}

// Run executes the program against input and collects every output value.
func (q *Query) Run(input any) ([]any, error) {
	out := []any{}
	err := q.RunFunc(input, func(v any) error {
		out = append(out, v)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// RunFunc executes the program against input, calling fn once for every output
// value in order. If fn returns a non-nil error, iteration stops and that error
// is returned unchanged, which lets a caller take the first N results or impose
// its own deadline on a long-running program.
//
// Errors raised by the program itself are returned as *RuntimeError; a step
// budget overrun is returned as ErrStepLimit.
func (q *Query) RunFunc(input any, fn func(any) error) error {
	ev := &evaluator{maxSteps: q.maxSteps, maxDepth: q.maxDepth}
	e := rootEnv
	for k, v := range q.vars {
		e = e.bindVar(k, v)
	}
	var userErr error
	err := ev.eval(q.ast, plain(input), e, func(x val) error {
		if err := fn(x.v); err != nil {
			userErr = err
			return errUserStop
		}
		return nil
	})
	if userErr != nil {
		return userErr
	}
	return convertError(err, q.program)
}

var errUserStop = errors.New("jq: consumer stopped iteration")

func convertError(err error, program string) error {
	if err == nil || err == errStopIteration || err == errUserStop {
		return nil
	}
	err = unshield(err)
	if err == errStopIteration || err == errUserStop {
		return nil
	}
	var ev *errValue
	if errors.As(err, &ev) {
		return ev.toRuntime()
	}
	var ce *CompileError
	if errors.As(err, &ce) {
		if ce.Program == "" {
			ce.Program = program
		}
		return ce
	}
	return err
}
