package markdown

import (
	"errors"
	"fmt"
)

// ErrMarkdown is the root sentinel for every error returned by this package.
// Every other sentinel wraps it, so errors.Is(err, ErrMarkdown) matches any
// error originating here.
var ErrMarkdown = errors.New("markdown")

// ErrWrite indicates that writing rendered output to an io.Writer failed. The
// underlying writer error is wrapped alongside it, so both
// errors.Is(err, markdown.ErrWrite) and errors.Is(err, io.ErrShortWrite) (for
// example) can succeed.
var ErrWrite = fmt.Errorf("%w: write output", ErrMarkdown)
