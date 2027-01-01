package commander

import (
	"fmt"
	"regexp"
	"strings"
)

type parseState struct {
	command *Command
	values  map[string]any
	seen    map[string]bool
	args    []string
}

func newParseState(c *Command) *parseState {
	return &parseState{
		command: c, values: c.defaults(), seen: map[string]bool{}, args: []string{},
	}
}

func optionError(code, message string) error {
	return &ParseError{Code: code, Message: message}
}

func missingOption(o option) error {
	return optionError("commander.optionMissingArgument", fmt.Sprintf("error: option '%s' argument missing", o.flags))
}

func unknownOption(token string) error {
	return optionError("commander.unknownOption", fmt.Sprintf("error: unknown option '%s'", token))
}

// Commander recognizes decimal numeric literals as operands, unless an option
// declaration claims the exact flag.
var negativeNumber = regexp.MustCompile(`^-(?:\d+|\d*\.\d+)(?:e[+-]?\d+)?$`)

func optionLike(states []*parseState, s string) bool {
	if len(s) <= 1 || !strings.HasPrefix(s, "-") {
		return false
	}
	if !negativeNumber.MatchString(s) {
		return true
	}
	// A numeric short flag in the active hierarchy makes negative
	// numerals flag-shaped rather than generic numeric operands.
	for _, state := range states {
		for _, o := range state.command.options {
			if len(o.short) == 2 && o.short[1] >= '0' && o.short[1] <= '9' {
				return true
			}
		}
	}
	return false
}

func findOption(states []*parseState, flag string) (*parseState, option, bool) {
	// Parent options retain priority after selecting a subcommand.
	for _, state := range states {
		for _, option := range state.command.options {
			if flag == option.short || flag == option.long {
				return state, option, true
			}
		}
	}
	return nil, option{}, false
}

func takesValue(states []*parseState, s string) bool {
	if s == "--" {
		return false
	}
	if _, _, ok := findOption(states, s); ok {
		return false
	}
	return !optionLike(states, s)
}

func setOption(state *parseState, o option, v any) {
	if o.variadic {
		if text, ok := v.(string); ok {
			var list []string
			if state.seen[o.key] {
				list, _ = state.values[o.key].([]string)
			}
			if list == nil {
				list = []string{}
			}
			v = append(list, text)
		}
	}
	state.values[o.key] = v
	state.seen[o.key] = true
}

// consumeOption handles the rest of an option after its flag, consuming only
// the next argv values it owns. If the first value is attached to its flag,
// Commander does not consume further variadic values from subsequent tokens.
func consumeOption(states []*parseState, state *parseState, o option, attached *string, argv []string, index *int) error {
	if !o.value {
		if attached != nil {
			return missingOption(o)
		}
		setOption(state, o, !o.negative)
		return nil
	}
	if attached != nil {
		setOption(state, o, *attached)
		return nil
	}
	if *index+1 >= len(argv) || (!o.required && !takesValue(states, argv[*index+1])) {
		if o.required {
			return missingOption(o)
		}
		setOption(state, o, true)
		return nil
	}
	*index = *index + 1
	setOption(state, o, argv[*index])
	if o.variadic {
		for *index+1 < len(argv) && takesValue(states, argv[*index+1]) {
			*index = *index + 1
			setOption(state, o, argv[*index])
		}
	}
	return nil
}

// Parse processes user arguments (exclude the executable name and script
// path). It returns a Result on success or a ParseError on invalid input.
// Each call starts with a fresh copy of defaults. A handler, if registered,
// is invoked only after validation; its error is returned unchanged.
func (c *Command) Parse(argv []string) (*Result, error) {
	if err := c.checkDefinition(); err != nil {
		return nil, err
	}
	states := []*parseState{newParseState(c)}
	literal := false
	for i := 0; i < len(argv); i++ {
		token := argv[i]
		active := states[len(states)-1]
		if !literal && token == "--" {
			literal = true
			continue
		}
		if !literal && (token == "-h" || token == "--help") {
			return nil, helpError(active.command, "commander.helpDisplayed")
		}
		if !literal && strings.HasPrefix(token, "--") && len(token) > 2 {
			flag, value, attached := strings.Cut(token, "=")
			owner, option, ok := findOption(states, flag)
			if !ok || (attached && !option.value) {
				return nil, unknownOption(token)
			}
			var valuePtr *string
			if attached {
				valuePtr = &value
			}
			if err := consumeOption(states, owner, option, valuePtr, argv, &i); err != nil {
				return nil, err
			}
			continue
		}
		if !literal && len(token) > 1 && strings.HasPrefix(token, "-") {
			// Single-digit flags are legal. Match exact declared flags first
			// before treating negative numerals as operands.
			_, _, exact := findOption(states, token)
			if exact || optionLike(states, token) {
				cluster := token[1:]
				for j := 0; j < len(cluster); j++ {
					flag := "-" + cluster[j:j+1]
					if flag == "-h" {
						return nil, helpError(active.command, "commander.helpDisplayed")
					}
					owner, option, ok := findOption(states, flag)
					if !ok {
						return nil, unknownOption(flag)
					}
					var attached *string
					if option.value && j+1 < len(cluster) {
						value := cluster[j+1:]
						attached = &value
					}
					if err := consumeOption(states, owner, option, attached, argv, &i); err != nil {
						return nil, err
					}
					if option.value {
						break
					}
				}
				continue
			}
		}
		if len(active.args) == 0 {
			if child := active.command.findChild(token); child != nil {
				states = append(states, newParseState(child))
				literal = false
				continue
			}
			if token == "help" && active.command.hasImplicitHelpCommand() {
				target := active.command
				for _, name := range argv[i+1:] {
					child := target.findChild(name)
					if child == nil {
						return nil, optionError("commander.unknownCommand", fmt.Sprintf("error: unknown command '%s'", name))
					}
					target = child
				}
				return nil, helpError(target, "commander.help")
			}
			if len(active.command.children) != 0 && active.command.action == nil {
				return nil, optionError("commander.unknownCommand", fmt.Sprintf("error: unknown command '%s'", token))
			}
		}
		active.args = append(active.args, token)
	}

	active := states[len(states)-1]
	if len(active.command.children) != 0 && active.command.action == nil && len(active.args) == 0 {
		return nil, helpError(active.command, "commander.help")
	}
	for _, state := range states {
		for _, option := range state.command.options {
			if _, present := state.values[option.key]; option.mandatory && !present {
				return nil, optionError("commander.missingMandatoryOptionValue",
					fmt.Sprintf("error: required option '%s' not specified", option.flags))
			}
		}
	}
	processed, err := active.command.processArgs(active.args)
	if err != nil {
		return nil, err
	}
	result := &Result{
		CommandPath:        active.command.path(),
		Options:            copyOptions(active.values),
		GlobalOptions:      map[string]any{},
		OptionsByCommand:   map[string]map[string]any{},
		Arguments:          append([]string{}, active.args...),
		ProcessedArguments: processed,
	}
	for _, state := range states {
		result.OptionsByCommand[strings.Join(state.command.path(), " ")] = copyOptions(state.values)
		// Parent values win collisions, matching optsWithGlobals.
		for key, val := range state.values {
			if _, exists := result.GlobalOptions[key]; !exists {
				result.GlobalOptions[key] = copyValue(val)
			}
		}
	}
	if active.command.action != nil {
		if err := active.command.action(result); err != nil {
			return nil, err
		}
	}
	return result, nil
}

func (c *Command) processArgs(values []string) ([]any, error) {
	processed := make([]any, 0, len(c.arguments))
	index := 0
	for _, argument := range c.arguments {
		if argument.variadic {
			switch {
			case index < len(values):
				processed = append(processed, append([]string{}, values[index:]...))
			case argument.required:
				return nil, optionError("commander.missingArgument", fmt.Sprintf("error: missing required argument '%s'", argument.name))
			case argument.hasDefault:
				processed = append(processed, copyValue(argument.defaultValue))
			default:
				processed = append(processed, []string{})
			}
			index = len(values)
		} else if index < len(values) {
			processed = append(processed, values[index])
			index++
		} else if argument.required {
			return nil, optionError("commander.missingArgument", fmt.Sprintf("error: missing required argument '%s'", argument.name))
		} else if argument.hasDefault {
			processed = append(processed, copyValue(argument.defaultValue))
		} else {
			processed = append(processed, nil)
		}
	}
	if index < len(values) {
		name := ""
		if c.parent != nil {
			name = " for '" + c.name + "'"
		}
		count := len(c.arguments)
		noun := "arguments"
		if count == 1 {
			noun = "argument"
		}
		return nil, optionError("commander.excessArguments", fmt.Sprintf(
			"error: too many arguments%s. Expected %d %s but got %d.", name, count, noun, len(values)))
	}
	return processed, nil
}

func helpError(c *Command, code string) error {
	return &ParseError{Code: code, Message: "(outputHelp)", Output: c.HelpInformation()}
}
