// Package chalk is a Go port of Node's chalk — expressive terminal string
// styling. Like the original JavaScript library, it wraps text in ANSI SGR
// (Select Graphic Rendition) escape sequences so that terminals render it with
// color, weight and other attributes. Styles are chainable and compose
// naturally:
//
//	fmt.Println(chalk.New().Red().Bold().Sprint("error!"))
//	fmt.Println(chalk.Green("ok"))                 // package shortcut
//	fmt.Println(chalk.New().Hex("#ff8800").Sprint("orange"))
//
// Reach for chalk whenever a command-line program wants to highlight output —
// errors in red, success in green, hints in a dim gray — without hand-writing
// escape codes or pulling in a dependency. The package is standard-library only.
// Every entry point comes in two flavors: a fluent [Style] built with [New] and
// chained methods for reuse, and package-level shortcuts such as [Red] or [Hex]
// for one-off styling. A [Style] is immutable — each method returns a new value
// — so a configured style is safe to store and share across goroutines.
//
// Internally a [Style] records a list of open/close SGR code pairs. At render
// time the opening codes are concatenated in chain order and the closing
// codes in reverse order. Only closes that were present in the input text
// trigger a reopen, not the closes subsequently added by this chain.
// Foreground and background colors, the 16 basic and 16 bright ANSI colors, the
// 256-color palette ([Style.Ansi256]), 24-bit truecolor ([Style.RGB]) and hex
// strings ([Style.Hex]) are all supported.
//
// Color output is enabled automatically when stdout is a terminal and NO_COLOR
// is unset. Detection follows the same conventions as the Node ecosystem: the
// [Level] is derived from NO_COLOR, FORCE_COLOR, the CI provider variables,
// COLORTERM, TERM_PROGRAM and TERM, in the precedence documented on
// [GetLevel] and [SetLevel] (and in full on the unexported detectLevel). RGB color requests degrade
// to 256 or 16 colors based on the selected level, whereas an explicit
// [Style.Ansi256] request preserves the palette index at any positive level.
// Style codes are omitted when the level is [LevelNone]. Detection happens once and
// is cached; [ResetDetection] forces a re-detect and [SetLevel] pins a fixed
// level, which is the recommended way to get deterministic output in tests.
//
// A handful of edge cases are worth knowing. When color is disabled the render
// methods return the input text unchanged, so it is always safe to wrap output
// in a style. [Strip] removes escape sequences from a string, [VisibleLength]
// counts the visible runes and [VisibleWidth] counts the terminal cells they
// occupy — the last is the one to pad with when laying out tables or columns,
// because a CJK character or emoji is one rune but two cells wide.
// Because detection keys off os.Stdout, redirecting output to a file or pipe
// disables color automatically unless FORCE_COLOR overrides it.
//
// Parity with Node chalk is close but not exact. The chainable API, automatic
// level detection, the NO_COLOR/FORCE_COLOR conventions and the truecolor→256→16
// downgrade all match. The differences are idiomatic: styling is applied with
// Sprint/Sprintf/Println methods (and package shortcuts) rather than by calling
// the style as a function, template literal tagging is not provided, and the
// global level is process-wide rather than per-instance. Rarely supported
// attributes such as [Style.Italic] and [Style.Overline] are included for
// completeness even though not every terminal honors them.
package chalk

import (
	"fmt"
	"strings"
)

const esc = "\x1b["

// style is one open/close SGR pair applied to text.
//
// Most pairs are fixed strings ("31"/"39" for red). Color models that degrade
// with the terminal's capability — 256-color, truecolor, hex and the HSL/HSV/HWB
// wrappers — instead carry a dyn function so the concrete escape code is chosen
// at render time from the level in force then, not from the level that happened
// to be active when the style was built. That matters because a Style is a
// reusable value: chalk.New().RGB(…) stored in a package variable must still
// emit truecolor after a later SetLevel, and .Level() must be able to override a
// color that was chained before it.
type sgr struct {
	open  string
	close string
	dyn   func(Level) string
}

// openAt returns the opening SGR parameters for this pair at the given level.
func (p sgr) openAt(l Level) string {
	if p.dyn != nil {
		return p.dyn(l)
	}
	return p.open
}

// Style is an immutable, chainable set of terminal styles. Build one with New()
// and the fluent methods, then render with Sprint/Sprintf/Print/Println.
type Style struct {
	parts []sgr
	// level overrides the global color level for this style when non-nil.
	level *Level
	// visibleOnly, when set, suppresses all output while color is disabled
	// (the chalk ".visible" modifier).
	visibleOnly bool
}

// New returns an empty Style.
func New() *Style { return &Style{} }

// with returns a copy of the style with an additional fixed SGR pair.
func (s *Style) with(open, close string) *Style {
	return s.withPair(sgr{open: open, close: close})
}

// withDyn returns a copy of the style with an additional SGR pair whose opening
// code is resolved at render time from the effective color level.
func (s *Style) withDyn(dyn func(Level) string, close string) *Style {
	return s.withPair(sgr{close: close, dyn: dyn})
}

func (s *Style) withPair(p sgr) *Style {
	cp := &Style{parts: make([]sgr, len(s.parts), len(s.parts)+1), level: s.level, visibleOnly: s.visibleOnly}
	copy(cp.parts, s.parts)
	cp.parts = append(cp.parts, p)
	return cp
}

// Level pins this style to a specific color level regardless of the global
// setting (useful for testing or forcing output).
func (s *Style) Level(l Level) *Style {
	cp := *s
	cp.level = &l
	return &cp
}

// effectiveLevel resolves the color level for rendering.
func (s *Style) effectiveLevel() Level {
	if s.level != nil {
		return *s.level
	}
	return currentLevel()
}

// render wraps text in this style's SGR codes, repairing embedded style
// closes and line breaks. Build the chain's complete open/close sequences
// separately so its own closing codes never trigger spurious reopens.
func (s *Style) render(text string) string {
	level := s.effectiveLevel()
	if s.visibleOnly && level == LevelNone {
		return ""
	}
	if level == LevelNone || len(s.parts) == 0 || text == "" {
		return text
	}
	var open, close strings.Builder
	for _, part := range s.parts {
		open.WriteString(esc + part.openAt(level) + "m")
	}
	for i := len(s.parts) - 1; i >= 0; i-- {
		part := s.parts[i]
		closeSeq := esc + part.close + "m"
		close.WriteString(closeSeq)
		// Restore this style when the *input* contains a matching close.
		if strings.Contains(text, closeSeq) {
			text = strings.ReplaceAll(text, closeSeq, closeSeq+esc+part.openAt(level)+"m")
		}
	}
	opening, closing := open.String(), close.String()
	if strings.IndexByte(text, '\n') >= 0 {
		text = strings.NewReplacer("\r\n", closing+"\r\n"+opening, "\n", closing+"\n"+opening).Replace(text)
	}
	return opening + text + closing
}

// Apply renders operands separated by one space, following Chalk's scalar
// argument-joining behavior. A single nil is rendered as "null"; nil among
// multiple operands contributes an empty string. Sprint retains fmt.Sprint's
// Go-native behavior for programs which already depend on it.
func (s *Style) Apply(a ...any) string {
	if len(a) == 1 && a[0] == nil {
		return s.render("null")
	}
	parts := make([]string, len(a))
	for i, arg := range a {
		if arg != nil {
			parts[i] = fmt.Sprint(arg)
		}
	}
	return s.render(strings.Join(parts, " "))
}

// Sprint styles the concatenation of its operands (like fmt.Sprint).
func (s *Style) Sprint(a ...any) string { return s.render(fmt.Sprint(a...)) }

// Sprintf styles a formatted string.
func (s *Style) Sprintf(format string, a ...any) string {
	return s.render(fmt.Sprintf(format, a...))
}

// Sprintln styles its operands with a trailing newline (the newline is outside
// the style codes).
func (s *Style) Sprintln(a ...any) string {
	return s.render(strings.TrimSuffix(fmt.Sprintln(a...), "\n")) + "\n"
}

// Print writes the styled operands to stdout.
func (s *Style) Print(a ...any) (int, error) { return fmt.Print(s.Sprint(a...)) }

// Printf writes a styled formatted string to stdout.
func (s *Style) Printf(format string, a ...any) (int, error) {
	return fmt.Print(s.Sprintf(format, a...))
}

// Println writes the styled operands and a newline to stdout.
func (s *Style) Println(a ...any) (int, error) { return fmt.Print(s.Sprintln(a...)) }
