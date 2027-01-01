// Package commander provides a fluent, Commander.js-inspired command-line
// parser using only the Go standard library. It never exits the process or
// launches a subprocess; applications retain control of output and exit codes.
package commander

import (
	"fmt"
	"regexp"
	"strings"
)

// Command describes a command line interface. Build commands before use; Parse
// starts with fresh option values, so one definition may be parsed repeatedly.
type Command struct {
	name          string
	description   string
	options       []option
	arguments     []argument
	children      []*Command
	parent        *Command
	action        func(*Result) error
	definitionErr error
}

type argument struct {
	name         string
	description  string
	required     bool
	variadic     bool
	hasDefault   bool
	defaultValue any
}

type option struct {
	flags        string
	short        string
	long         string
	key          string
	description  string
	value        bool
	required     bool
	variadic     bool
	negative     bool
	mandatory    bool
	hasDefault   bool
	defaultValue any
}

// ParseError describes a Commander.js-style parsing error or help request.
// Output contains help text for help-related codes. The caller decides whether
// to write it and which exit code (if any) to use.
type ParseError struct {
	Code    string
	Message string
	Output  string
}

func (e *ParseError) Error() string { return e.Message }

// Result describes the selected command and parsed input. Options only includes
// the selected command's options, while GlobalOptions includes its ancestors
// (root options first, then nearer ancestors, then selected command).
type Result struct {
	CommandPath        []string
	Options            map[string]any
	GlobalOptions      map[string]any
	OptionsByCommand   map[string]map[string]any
	Arguments          []string
	ProcessedArguments []any
}

// Opts returns a copy of the selected command's options.
func (r *Result) Opts() map[string]any { return copyOptions(r.Options) }

// OptsWithGlobals returns a copy of all inherited and selected options.
func (r *Result) OptsWithGlobals() map[string]any { return copyOptions(r.GlobalOptions) }

func copyOptions(m map[string]any) map[string]any {
	out := make(map[string]any, len(m))
	for k, v := range m {
		out[k] = copyValue(v)
	}
	return out
}

func copyValue(v any) any {
	switch vv := v.(type) {
	case []string:
		return append([]string{}, vv...)
	case []any:
		out := make([]any, len(vv))
		for i, element := range vv {
			out[i] = copyValue(element)
		}
		return out
	case map[string]any:
		return copyOptions(vv)
	default:
		return v
	}
}

// NewCommand creates a named command. The name may optionally be omitted.
func NewCommand(names ...string) *Command {
	name := ""
	if len(names) > 0 {
		name = names[0]
	}
	return &Command{name: name}
}

// Name sets the command's name.
func (c *Command) Name(name string) *Command {
	c.name = name
	return c
}

// Description sets the command's help description.
func (c *Command) Description(description string) *Command {
	c.description = description
	return c
}

// ConfigError returns the first malformed declaration, if any.
func (c *Command) ConfigError() error { return c.definitionErr }

func (c *Command) failDefinition(format string, values ...any) {
	if c.definitionErr == nil {
		c.definitionErr = &ParseError{
			Code:    "commander.invalidDefinition",
			Message: fmt.Sprintf(format, values...),
		}
	}
}

// Option registers short and/or long flags. Required option values use
// <value>, optional values use [value], and variadic values use <value...>
// or [value...]. A single optional default may be supplied.
func (c *Command) Option(flags, description string, defaults ...any) *Command {
	return c.addOption(flags, description, false, defaults)
}

// RequiredOption registers an option whose value must be present (defaults
// satisfy the requirement).
func (c *Command) RequiredOption(flags, description string, defaults ...any) *Command {
	return c.addOption(flags, description, true, defaults)
}

var shortPattern = regexp.MustCompile(`^-[A-Za-z0-9]$`)
var longPattern = regexp.MustCompile(`^--[A-Za-z0-9][A-Za-z0-9-]*$`)

func (c *Command) addOption(flags, description string, mandatory bool, defaults []any) *Command {
	fields := strings.Fields(strings.ReplaceAll(flags, ",", " "))
	o := option{flags: flags, description: description, mandatory: mandatory}
	invalid := func() *Command {
		c.failDefinition("invalid option declaration %q", flags)
		return c
	}
	if len(fields) == 0 || len(defaults) > 1 {
		return invalid()
	}
	for i, f := range fields {
		switch {
		case shortPattern.MatchString(f):
			if o.short != "" || o.value {
				return invalid()
			}
			o.short = f
		case longPattern.MatchString(f):
			if o.long != "" || o.value {
				return invalid()
			}
			o.long = f
		default:
			if i != len(fields)-1 {
				return invalid()
			}
			a, ok := argumentSpec(f)
			if !ok {
				return invalid()
			}
			o.value, o.required, o.variadic = true, a.required, a.variadic
		}
	}
	if o.short == "" && o.long == "" {
		return invalid()
	}
	o.negative = strings.HasPrefix(o.long, "--no-")
	if o.negative && o.value {
		return invalid()
	}
	base := strings.TrimPrefix(o.long, "--")
	if o.negative {
		base = strings.TrimPrefix(base, "no-")
	}
	if base == "" {
		base = strings.TrimPrefix(o.short, "-")
	}
	if base == "" {
		return invalid()
	}
	o.key = camelCase(base)
	if len(defaults) == 1 {
		o.hasDefault, o.defaultValue = true, copyValue(defaults[0])
	}
	for _, existing := range c.options {
		if (o.short != "" && existing.short == o.short) || (o.long != "" && existing.long == o.long) {
			c.failDefinition("duplicate option declaration %q", flags)
			return c
		}
	}
	if o.short == "-h" || o.long == "--help" {
		c.failDefinition("option %q conflicts with automatic help", flags)
		return c
	}
	c.options = append(c.options, o)
	return c
}

func camelCase(s string) string {
	parts := strings.Split(s, "-")
	var b strings.Builder
	b.WriteString(parts[0])
	for _, part := range parts[1:] {
		if part == "" {
			continue
		}
		b.WriteString(strings.ToUpper(part[:1]))
		b.WriteString(part[1:])
	}
	return b.String()
}

func argumentSpec(spec string) (argument, bool) {
	if len(spec) < 3 {
		return argument{}, false
	}
	required := spec[0] == '<' && spec[len(spec)-1] == '>'
	optional := spec[0] == '[' && spec[len(spec)-1] == ']'
	if !required && !optional {
		return argument{}, false
	}
	name := spec[1 : len(spec)-1]
	variadic := strings.HasSuffix(name, "...")
	if variadic {
		name = strings.TrimSuffix(name, "...")
	}
	if name == "" || strings.ContainsAny(name, " \t\r\n[]<>") {
		return argument{}, false
	}
	return argument{name: name, required: required, variadic: variadic}, true
}

// Argument registers a positional argument, for example "<file>" or
// "[extras...]". A variadic argument must be the last declared argument.
func (c *Command) Argument(spec, description string, defaults ...any) *Command {
	a, ok := argumentSpec(spec)
	if !ok || len(defaults) > 1 {
		c.failDefinition("invalid argument declaration %q", spec)
		return c
	}
	if len(c.arguments) > 0 && c.arguments[len(c.arguments)-1].variadic {
		c.failDefinition("variadic argument must be the last argument")
		return c
	}
	if a.required && len(defaults) != 0 {
		c.failDefinition("required argument %q cannot have a default", a.name)
		return c
	}
	a.description = description
	if len(defaults) == 1 {
		a.hasDefault, a.defaultValue = true, copyValue(defaults[0])
	}
	c.arguments = append(c.arguments, a)
	return c
}

// Command creates and registers a child command from a name and optional
// inline arguments, returning the child for further configuration.
func (c *Command) Command(spec string) *Command {
	fields := strings.Fields(spec)
	if len(fields) == 0 {
		c.failDefinition("command name is required")
		return NewCommand()
	}
	child := NewCommand(fields[0])
	for _, field := range fields[1:] {
		child.Argument(field, "")
	}
	c.AddCommand(child)
	return child
}

// AddCommand registers an existing child command and returns the parent.
func (c *Command) AddCommand(child *Command) *Command {
	if child == nil || child.name == "" || strings.HasPrefix(child.name, "-") || strings.ContainsAny(child.name, " \t\r\n") {
		c.failDefinition("invalid subcommand")
		return c
	}
	for parent := c; parent != nil; parent = parent.parent {
		if parent == child {
			c.failDefinition("cannot create a command cycle")
			return c
		}
	}
	if child.parent != nil || c.findChild(child.name) != nil {
		c.failDefinition("duplicate or already attached command %q", child.name)
		return c
	}
	child.parent = c
	c.children = append(c.children, child)
	return c
}

func (c *Command) findChild(name string) *Command {
	for _, child := range c.children {
		if child.name == name {
			return child
		}
	}
	return nil
}

// Action registers a handler called once after successful parsing of exactly
// this command. Handlers are not invoked on parse errors or help requests.
func (c *Command) Action(handler func(*Result) error) *Command {
	c.action = handler
	return c
}

func (c *Command) checkDefinition() error {
	if c.definitionErr != nil {
		return c.definitionErr
	}
	for _, child := range c.children {
		if err := child.checkDefinition(); err != nil {
			return err
		}
	}
	return nil
}

func (c *Command) path() []string {
	var path []string
	for current := c; current != nil; current = current.parent {
		path = append(path, current.name)
	}
	for i, j := 0, len(path)-1; i < j; i, j = i+1, j-1 {
		path[i], path[j] = path[j], path[i]
	}
	return path
}

func (c *Command) defaults() map[string]any {
	values := map[string]any{}
	for _, option := range c.options {
		if option.hasDefault {
			values[option.key] = copyValue(option.defaultValue)
			continue
		}
		if option.negative {
			// A previously declared positive option prevents the automatic
			// true default for its matching negation.
			positive := false
			for _, previous := range c.options {
				if previous.flags == option.flags {
					break
				}
				if previous.key == option.key && !previous.negative {
					positive = true
					break
				}
			}
			if !positive {
				values[option.key] = true
			}
		}
	}
	return values
}
