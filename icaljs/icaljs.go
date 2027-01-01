package icaljs

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

type Property struct {
	Name       string
	Parameters map[string][]string
	Raw        string
}
type Component struct {
	Name       string
	Properties []Property
	Children   []*Component
}

func (c *Component) Property(name string) (Property, bool) {
	if c != nil {
		for _, p := range c.Properties {
			if strings.EqualFold(p.Name, name) {
				return p, true
			}
		}
	}
	return Property{}, false
}
func (c *Component) Components(name string) []*Component {
	out := []*Component{}
	if c != nil {
		for _, p := range c.Children {
			if strings.EqualFold(p.Name, name) {
				out = append(out, p)
			}
		}
	}
	return out
}
func (p Property) Parameter(name string) []string {
	return append([]string(nil), p.Parameters[strings.ToLower(name)]...)
}
func (p Property) Text() string { return unescape(p.Raw) }
func (p Property) TextList() []string {
	parts := []string{}
	start := 0
	escape := false
	for i, r := range p.Raw {
		if escape {
			escape = false
			continue
		}
		if r == '\\' {
			escape = true
			continue
		}
		if r == ',' {
			parts = append(parts, unescape(p.Raw[start:i]))
			start = i + 1
		}
	}
	return append(parts, unescape(p.Raw[start:]))
}
func (p Property) DateTime() (string, error) {
	raw := p.Raw
	if len(raw) == 8 {
		v, e := time.Parse("20060102", raw)
		if e != nil {
			return "", e
		}
		return v.Format("2006-01-02"), nil
	}
	for _, f := range []string{"20060102T150405Z", "20060102T150405"} {
		if t, e := time.Parse(f, raw); e == nil {
			if strings.HasSuffix(raw, "Z") {
				return t.Format("2006-01-02T15:04:05Z"), nil
			}
			return t.Format("2006-01-02T15:04:05"), nil
		}
	}
	return "", fmt.Errorf("invalid date/time %q", raw)
}
func unescape(raw string) string {
	var b strings.Builder
	for i := 0; i < len(raw); i++ {
		c := raw[i]
		if c == '\\' && i+1 < len(raw) {
			i++
			switch raw[i] {
			case 'n', 'N':
				b.WriteByte('\n')
			case '\\', ',', ';':
				b.WriteByte(raw[i])
			default:
				b.WriteByte('\\')
				b.WriteByte(raw[i])
			}
		} else {
			b.WriteByte(c)
		}
	}
	return b.String()
}
func splitQuoted(s string, delim byte) ([]string, error) {
	var out []string
	quoted := false
	start := 0
	for i := 0; i < len(s); i++ {
		if s[i] == '"' {
			quoted = !quoted
		}
		if !quoted && s[i] == delim {
			out = append(out, s[start:i])
			start = i + 1
		}
	}
	if quoted {
		return nil, fmt.Errorf("unterminated quoted parameter")
	}
	return append(out, s[start:]), nil
}
func property(s string) (Property, error) {
	quoted := false
	sep := -1
	for i := 0; i < len(s); i++ {
		if s[i] == '"' {
			quoted = !quoted
		}
		if s[i] == ':' && !quoted {
			sep = i
			break
		}
	}
	if sep < 1 {
		return Property{}, fmt.Errorf("invalid content line")
	}
	head, e := splitQuoted(s[:sep], ';')
	if e != nil {
		return Property{}, e
	}
	p := Property{Name: strings.ToLower(head[0]), Parameters: map[string][]string{}, Raw: s[sep+1:]}
	if p.Name == "" {
		return Property{}, fmt.Errorf("empty property")
	}
	for _, a := range head[1:] {
		k, v, ok := strings.Cut(a, "=")
		if !ok || k == "" || v == "" {
			return Property{}, fmt.Errorf("invalid parameter: %q", a)
		}
		parts, e := splitQuoted(v, ',')
		if e != nil {
			return Property{}, e
		}
		for i, x := range parts {
			parts[i] = strings.Trim(x, "\"")
		}
		p.Parameters[strings.ToLower(k)] = parts
	}
	return p, nil
}
func Parse(input string) (*Component, error) {
	if !utf8.ValidString(input) {
		return nil, fmt.Errorf("invalid UTF-8 input")
	}
	input = strings.ReplaceAll(input, "\r\n", "\n")
	raw := strings.Split(input, "\n")
	lines := make([]string, 0, len(raw))
	for _, s := range raw {
		if s == "" {
			continue
		}
		if s[0] == ' ' || s[0] == '\t' {
			if len(lines) == 0 {
				return nil, fmt.Errorf("fold without content line")
			}
			lines[len(lines)-1] += s[1:]
		} else {
			lines = append(lines, s)
		}
	}
	var root *Component
	stack := []*Component{}
	for _, s := range lines {
		p, e := property(s)
		if e != nil {
			return nil, e
		}
		switch p.Name {
		case "begin":
			if p.Raw == "" {
				return nil, fmt.Errorf("empty component name")
			}
			c := &Component{Name: strings.ToLower(p.Raw)}
			if len(stack) == 0 {
				if root != nil {
					return nil, fmt.Errorf("multiple root components")
				}
				root = c
			} else {
				parent := stack[len(stack)-1]
				parent.Children = append(parent.Children, c)
			}
			if len(stack) >= 100 {
				return nil, fmt.Errorf("component nesting limit")
			}
			stack = append(stack, c)
		case "end":
			if len(stack) == 0 || !strings.EqualFold(stack[len(stack)-1].Name, p.Raw) {
				return nil, fmt.Errorf("unbalanced component")
			}
			stack = stack[:len(stack)-1]
		default:
			if len(stack) == 0 {
				return nil, fmt.Errorf("property outside component")
			}
			c := stack[len(stack)-1]
			c.Properties = append(c.Properties, p)
		}
	}
	if root == nil || len(stack) > 0 {
		return nil, fmt.Errorf("incomplete component")
	}
	return root, nil
}

type Event struct {
	UID         string
	Summary     string
	Description string
	Location    string
	Start       string
	End         string
	Categories  []string
	TimeZone    string
}

func (c *Component) Events() ([]Event, error) {
	result := []Event{}
	for _, v := range c.Components("vevent") {
		e := Event{Categories: []string{}}
		for _, p := range v.Properties {
			switch p.Name {
			case "uid":
				e.UID = p.Text()
			case "summary":
				e.Summary = p.Text()
			case "description":
				e.Description = p.Text()
			case "location":
				e.Location = p.Text()
			case "dtstart":
				d, x := p.DateTime()
				if x != nil {
					return nil, x
				}
				e.Start = d
				if z := p.Parameter("tzid"); len(z) > 0 {
					e.TimeZone = z[0]
				}
			case "dtend":
				d, x := p.DateTime()
				if x != nil {
					return nil, x
				}
				e.End = d
			case "categories":
				e.Categories = append(e.Categories, p.TextList()...)
			}
		}
		result = append(result, e)
	}
	return result, nil
}
