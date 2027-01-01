package jq

import (
	"errors"
	"fmt"
)

// Sentinel errors returned by the package. Every error produced by Compile,
// Eval, Query.Run and Query.RunFunc wraps one of these, so callers can classify
// a failure with errors.Is without type-asserting the concrete error value.
var (
	// ErrCompile indicates a program could not be parsed or compiled. Errors
	// wrapping it are of concrete type *CompileError.
	ErrCompile = errors.New("jq: compile error")

	// ErrSyntax indicates the lexer or parser rejected the program text. It is
	// wrapped by *CompileError in addition to ErrCompile.
	ErrSyntax = errors.New("jq: syntax error")

	// ErrUndefined indicates the program referenced a function, variable or
	// label that is not defined.
	ErrUndefined = errors.New("jq: undefined symbol")

	// ErrRuntime indicates the program failed while running. Errors wrapping it
	// are of concrete type *RuntimeError.
	ErrRuntime = errors.New("jq: runtime error")

	// ErrType indicates a value of the wrong type reached an operator or
	// builtin, for example "1 + {}".
	ErrType = errors.New("jq: type error")

	// ErrStepLimit indicates evaluation exceeded the step budget (see
	// Query.WithMaxSteps). It guards against non-terminating programs such as
	// "repeat(.)" and cannot be caught by the program's own try/catch.
	ErrStepLimit = errors.New("jq: step limit exceeded")

	// ErrBreak indicates a "break $label" escaped its enclosing "label $label"
	// expression, which jq reports as an uncaught break.
	ErrBreak = errors.New("jq: break outside of label")
)

// CompileError reports a program that could not be parsed or compiled. Offset
// is the byte offset into Program at which the problem was detected, or -1 when
// no position is available.
type CompileError struct {
	// Program is the full jq program text that failed to compile.
	Program string
	// Offset is the byte offset within Program where the error was detected.
	Offset int
	// Msg describes the problem.
	Msg string
}

// Error implements the error interface.
func (e *CompileError) Error() string {
	if e.Offset < 0 {
		return "jq: syntax error: " + e.Msg
	}
	return fmt.Sprintf("jq: syntax error at offset %d: %s", e.Offset, e.Msg)
}

// Unwrap reports ErrCompile so that errors.Is(err, jq.ErrCompile) matches.
func (e *CompileError) Unwrap() error { return ErrCompile }

// Is reports whether the error matches ErrCompile or ErrSyntax.
func (e *CompileError) Is(target error) bool {
	return target == ErrCompile || target == ErrSyntax
}

// RuntimeError reports a failure raised while a program was running: a type
// error from an operator or builtin, or an uncaught value raised by the
// program's own error/0 or error/1 builtin.
type RuntimeError struct {
	// Msg is the human readable message, matching jq's wording where practical.
	Msg string

	// value is the raw jq value carried by error/1. It is nil for errors that
	// originated inside this package.
	value any
	// hasValue distinguishes "error(null)" from an internally raised error.
	hasValue bool
	// typeErr marks errors that also match ErrType.
	typeErr bool
}

// Error implements the error interface.
func (e *RuntimeError) Error() string { return "jq: error: " + e.Msg }

// Unwrap reports ErrRuntime so that errors.Is(err, jq.ErrRuntime) matches.
func (e *RuntimeError) Unwrap() error { return ErrRuntime }

// Is reports whether the error matches ErrRuntime, or ErrType when the failure
// was caused by a value of the wrong type.
func (e *RuntimeError) Is(target error) bool {
	if target == ErrRuntime {
		return true
	}
	return e.typeErr && target == ErrType
}

// Value returns the jq value carried by the program's error/1 builtin and
// whether one was present. Errors raised inside this package report false.
func (e *RuntimeError) Value() (any, bool) { return e.value, e.hasValue }

// errValue is the internal control-flow signal for a raised jq error. It is the
// only error type that try/catch and "?" intercept.
type errValue struct {
	val     any
	typeErr bool
	// nullish marks "error" invoked with no message at all (jq's error/0 on a
	// null input) so that the top-level message matches jq's.
	msg string
}

func (e *errValue) Error() string { return "jq: error: " + e.message() }

func (e *errValue) message() string {
	if e.msg != "" {
		return e.msg
	}
	if s, ok := e.val.(string); ok {
		return s
	}
	b, err := Marshal(e.val)
	if err != nil {
		return fmt.Sprintf("%v (not a string)", e.val)
	}
	return string(b) + " (not a string)"
}

func (e *errValue) toRuntime() *RuntimeError {
	return &RuntimeError{Msg: e.message(), value: e.val, hasValue: true, typeErr: e.typeErr}
}

// typeErrf raises a jq type error carrying a formatted message.
func typeErrf(format string, a ...any) error {
	return &errValue{val: fmt.Sprintf(format, a...), typeErr: true}
}

// errf raises a generic jq error carrying a formatted message.
func errf(format string, a ...any) error {
	return &errValue{val: fmt.Sprintf(format, a...)}
}

// breakErr unwinds to the matching label expression.
type breakErr struct {
	label *labelToken
}

func (b *breakErr) Error() string { return ErrBreak.Error() }

// Unwrap allows errors.Is(err, jq.ErrBreak) on an escaped break.
func (b *breakErr) Unwrap() error { return ErrBreak }

type labelToken struct{ name string }
