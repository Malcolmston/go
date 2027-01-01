package commander

import (
	"encoding/json"
	"fmt"
	"strings"
	"unicode/utf8"
)

type helpEntry struct {
	term        string
	description string
}

func (a argument) syntax() string {
	name := a.name
	if a.variadic {
		name += "..."
	}
	if a.required {
		return "<" + name + ">"
	}
	return "[" + name + "]"
}

func descriptionWithDefault(description string, value any, present bool) string {
	if !present {
		return description
	}
	b, err := json.Marshal(value)
	if err != nil {
		return description
	}
	d := "(default: " + string(b) + ")"
	if description == "" {
		return d
	}
	return description + " " + d
}

func (c *Command) hasImplicitHelpCommand() bool {
	return len(c.children) != 0 && c.action == nil && c.findChild("help") == nil
}

// HelpInformation returns a deterministic help screen for this command,
// including its arguments, options, child commands, and the built-in help flag.
func (c *Command) HelpInformation() string {
	var b strings.Builder
	b.WriteString("Usage: " + strings.Join(c.path(), " ") + " [options]")
	if len(c.children) != 0 {
		b.WriteString(" [command]")
	}
	for _, argument := range c.arguments {
		b.WriteString(" " + argument.syntax())
	}
	b.WriteByte('\n')
	if c.description != "" {
		b.WriteString("\n" + c.description + "\n")
	}

	arguments := []helpEntry{}
	hasArgumentDescription := false
	for _, argument := range c.arguments {
		if argument.description != "" {
			hasArgumentDescription = true
		}
		arguments = append(arguments, helpEntry{argument.name, descriptionWithDefault(argument.description, argument.defaultValue, argument.hasDefault)})
	}
	if !hasArgumentDescription {
		arguments = nil
	}
	options := []helpEntry{}
	for _, option := range c.options {
		options = append(options, helpEntry{option.flags, descriptionWithDefault(option.description, option.defaultValue, option.hasDefault)})
	}
	options = append(options, helpEntry{"-h, --help", "display help for command"})
	commands := []helpEntry{}
	for _, child := range c.children {
		term := child.name
		if len(child.options) != 0 {
			term += " [options]"
		}
		for _, argument := range child.arguments {
			term += " " + argument.syntax()
		}
		commands = append(commands, helpEntry{term, child.description})
	}
	if c.hasImplicitHelpCommand() {
		commands = append(commands, helpEntry{"help [command]", "display help for command"})
	}
	width := 0
	for _, entries := range [][]helpEntry{arguments, options, commands} {
		for _, entry := range entries {
			if n := utf8.RuneCountInString(entry.term); n > width {
				width = n
			}
		}
	}
	for _, section := range []struct {
		title   string
		entries []helpEntry
	}{
		{"Arguments:", arguments},
		{"Options:", options},
		{"Commands:", commands},
	} {
		if len(section.entries) == 0 {
			continue
		}
		b.WriteString("\n" + section.title + "\n")
		for _, entry := range section.entries {
			if entry.description == "" {
				b.WriteString("  " + entry.term + "\n")
				continue
			}
			fmt.Fprintf(&b, "  %-*s  %s\n", width, entry.term, entry.description)
		}
	}
	return b.String()
}
