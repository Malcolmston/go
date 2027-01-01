package markdown

import (
	"fmt"
	"io"
	"strings"
)

// Options configures a Markdown renderer.
//
// The zero value is not the CommonMark default: [Render] and [RenderTo] use
// Options{HTML: true}, which is CommonMark-strict. Construct a renderer with
// [New] to change any of these.
type Options struct {
	// HTML allows raw HTML blocks and inline HTML through to the output.
	// CommonMark requires this (default true for the package-level Render).
	// When false, raw HTML is escaped rather than passed through.
	HTML bool
	// Typographer enables smart quotes, en/em dashes and ellipses.
	Typographer bool
	// LineBreaks renders soft line breaks inside paragraphs as <br />.
	LineBreaks bool
	// LinkTarget, when non-empty, is emitted as the target attribute of every
	// generated <a> element, e.g. "_blank".
	LinkTarget string
}

// DefaultOptions returns the CommonMark-strict configuration used by the
// package-level [Render] and [RenderTo]: raw HTML enabled, everything else
// disabled.
func DefaultOptions() Options { return Options{HTML: true} }

// Markdown is a reusable, configured CommonMark renderer. A Markdown value is
// safe for concurrent use by multiple goroutines.
type Markdown struct {
	opts Options
}

// New returns a renderer configured by opts.
func New(opts Options) *Markdown { return &Markdown{opts: opts} }

// Render converts CommonMark source to an HTML fragment using the renderer's
// options.
func (m *Markdown) Render(src string) string {
	doc := parseWith(src, m.opts)
	r := &htmlRenderer{opts: m.opts}
	return r.render(doc)
}

// RenderTo writes the HTML rendering of src to w. Any error returned by w is
// wrapped and can be tested with errors.Is against [ErrWrite].
func (m *Markdown) RenderTo(w io.Writer, src string) error {
	if _, err := io.WriteString(w, m.Render(src)); err != nil {
		return fmt.Errorf("%w: %w", ErrWrite, err)
	}
	return nil
}

// Parse returns the CommonMark AST of src, using the renderer's options.
func (m *Markdown) Parse(src string) *Node { return parseWith(src, m.opts) }

// Render converts CommonMark source to an HTML fragment using the
// CommonMark-strict defaults (raw HTML enabled, no typographic
// substitutions, soft breaks preserved as newlines).
func Render(src string) string { return New(DefaultOptions()).Render(src) }

// RenderTo writes the HTML rendering of src to w using the CommonMark-strict
// defaults. Errors from w are wrapped and can be tested with errors.Is against
// [ErrWrite].
func RenderTo(w io.Writer, src string) error {
	return New(DefaultOptions()).RenderTo(w, src)
}

// Parse returns the document AST for src, using the CommonMark-strict
// defaults. The returned [Node] always has Type [Document].
func Parse(src string) *Node { return parseWith(src, DefaultOptions()) }

func parseWith(src string, opts Options) *Node {
	p := newBlockParser(opts)
	for _, line := range splitLines(src) {
		if strings.IndexByte(line, 0) >= 0 {
			line = strings.ReplaceAll(line, "\x00", "�")
		}
		p.processLine([]byte(line))
	}
	doc := p.finish()

	ip := &inlineParser{refmap: p.refmap, opts: opts}
	var walk func(*Node)
	walk = func(n *Node) {
		for _, c := range n.Children {
			walk(c)
		}
		if n.Type == Paragraph || n.Type == Heading {
			ip.parse(n)
		}
	}
	walk(doc)
	materializeInlines(doc)
	return doc
}

// splitLines splits src on CRLF, LF or CR, dropping the empty final element
// produced by a trailing line ending.
func splitLines(src string) []string {
	var lines []string
	start := 0
	for i := 0; i < len(src); i++ {
		switch src[i] {
		case '\r':
			lines = append(lines, src[start:i])
			if i+1 < len(src) && src[i+1] == '\n' {
				i++
			}
			start = i + 1
		case '\n':
			lines = append(lines, src[start:i])
			start = i + 1
		}
	}
	if start < len(src) {
		lines = append(lines, src[start:])
	}
	return lines
}
