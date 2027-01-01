package yaml

import (
	"errors"
	"fmt"
	"strings"
)

// Sentinel errors returned by the package. Every error produced here wraps at
// least one of these, so callers can classify failures with errors.Is:
//
//	if errors.Is(err, yaml.ErrSyntax) { ... }
var (
	// ErrSyntax indicates the input was not well-formed YAML. Syntax errors are
	// reported as *SyntaxError values carrying a line and column.
	ErrSyntax = errors.New("yaml: syntax error")

	// ErrUnknownAnchor indicates an alias (*name) referred to an anchor that has
	// not been defined earlier in the same document.
	ErrUnknownAnchor = errors.New("yaml: unknown anchor")

	// ErrAliasBomb indicates that expanding aliases would produce more nodes
	// than the decoder is willing to materialize. It guards against the
	// "billion laughs" alias-expansion attack.
	ErrAliasBomb = errors.New("yaml: alias expansion exceeds node budget")

	// ErrTypeMismatch indicates a YAML value could not be decoded into the Go
	// value it was assigned to. Decoding collects these into a *TypeError
	// instead of stopping at the first one.
	ErrTypeMismatch = errors.New("yaml: cannot decode value into Go type")

	// ErrUnsupportedType indicates a Go value has no YAML representation, for
	// example a channel or a function.
	ErrUnsupportedType = errors.New("yaml: unsupported type")

	// ErrInvalidUnmarshal indicates Unmarshal or Decode was given something
	// other than a non-nil pointer.
	ErrInvalidUnmarshal = errors.New("yaml: Unmarshal expects a non-nil pointer")

	// ErrClosed indicates Encode was called on an Encoder that has already been
	// closed.
	ErrClosed = errors.New("yaml: encoder is closed")
)

// SyntaxError reports a malformed YAML construct together with the position at
// which it was detected. It wraps ErrSyntax.
type SyntaxError struct {
	// Line is the 1-based line number of the offending construct.
	Line int
	// Column is the 1-based column number of the offending construct.
	Column int
	// Msg describes the problem.
	Msg string
}

// Error implements the error interface.
func (e *SyntaxError) Error() string {
	return fmt.Sprintf("yaml: line %d: column %d: %s", e.Line, e.Column, e.Msg)
}

// Unwrap reports ErrSyntax so that errors.Is(err, yaml.ErrSyntax) succeeds.
func (e *SyntaxError) Unwrap() error { return ErrSyntax }

// TypeError holds the accumulated per-value decoding failures of a single
// Decode call. Decoding continues past a mismatched field, so a TypeError may
// describe several unrelated problems at once; every other field is still
// stored into the destination value.
type TypeError struct {
	// Errors holds one human-readable message per failure, in the order the
	// failures were encountered.
	Errors []string
}

// Error implements the error interface.
func (e *TypeError) Error() string {
	if len(e.Errors) == 1 {
		return "yaml: unmarshal error:\n  " + e.Errors[0]
	}
	return "yaml: unmarshal errors:\n  " + strings.Join(e.Errors, "\n  ")
}

// Unwrap reports ErrTypeMismatch so that errors.Is(err, yaml.ErrTypeMismatch)
// succeeds for any accumulated decode failure.
func (e *TypeError) Unwrap() error { return ErrTypeMismatch }

func syntaxErrorf(line, column int, format string, args ...any) *SyntaxError {
	return &SyntaxError{Line: line, Column: column, Msg: fmt.Sprintf(format, args...)}
}
