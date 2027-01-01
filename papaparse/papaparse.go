// Package papaparse implements a bounded CSV row parser and serializer.
package papaparse

import (
	"errors"
	"fmt"
	"strings"
)

type Options struct {
	Delimiter      byte
	SkipEmptyLines bool
	Newline        string
}

func delimiter(o Options) (byte, error) {
	d := o.Delimiter
	if d == 0 {
		d = ','
	}
	if d >= 128 || d == '"' || d == '\r' || d == '\n' {
		return 0, errors.New("papaparse: invalid delimiter")
	}
	return d, nil
}

// Parse reads CSV data. A final terminator produces a final empty record unless SkipEmptyLines is set.
func Parse(input string, o Options) ([][]string, error) {
	d, e := delimiter(o)
	if e != nil {
		return nil, e
	}
	input = strings.TrimPrefix(input, "\ufeff")
	rows := make([][]string, 0)
	if input == "" {
		return rows, nil
	}
	row := make([]string, 0)
	var field strings.Builder
	quoted := false
	closed := false
	start := true
	finishField := func() { row = append(row, field.String()); field.Reset(); closed = false; start = true }
	finishRow := func() {
		finishField()
		if !(o.SkipEmptyLines && len(row) == 1 && row[0] == "") {
			rows = append(rows, row)
		}
		row = make([]string, 0)
	}
	for i := 0; i < len(input); i++ {
		c := input[i]
		if quoted {
			if c == '"' {
				if i+1 < len(input) && input[i+1] == '"' {
					field.WriteByte('"')
					i++
					continue
				}
				quoted = false
				closed = true
				continue
			}
			field.WriteByte(c)
			continue
		}
		if c == d {
			finishField()
			continue
		}
		if c == '\r' || c == '\n' {
			if c == '\r' && i+1 < len(input) && input[i+1] == '\n' {
				i++
			}
			finishRow()
			continue
		}
		if closed {
			return nil, fmt.Errorf("papaparse: unexpected byte after closing quote at %d", i)
		}
		if start && c == '"' {
			quoted = true
			start = false
			continue
		}
		field.WriteByte(c)
		start = false
	}
	if quoted {
		return nil, errors.New("papaparse: unterminated quote")
	}
	finishRow()
	return rows, nil
}

// Unparse escapes rows using conventional doubled-quote CSV syntax.
func Unparse(rows [][]string, o Options) (string, error) {
	d, e := delimiter(o)
	if e != nil {
		return "", e
	}
	nl := o.Newline
	if nl == "" {
		nl = "\r\n"
	}
	if nl != "\r\n" && nl != "\n" && nl != "\r" {
		return "", errors.New("papaparse: invalid newline")
	}
	var text strings.Builder
	wrote := false
	for _, row := range rows {
		if o.SkipEmptyLines && len(row) == 1 && row[0] == "" {
			continue
		}
		if wrote {
			text.WriteString(nl)
		}
		wrote = true
		for i, field := range row {
			if i > 0 {
				text.WriteByte(d)
			}
			quote := strings.ContainsAny(field, string(d)+"\"\r\n") || strings.HasPrefix(field, " ") || strings.HasSuffix(field, " ")
			if quote {
				text.WriteByte('"')
				text.WriteString(strings.ReplaceAll(field, `"`, `""`))
				text.WriteByte('"')
			} else {
				text.WriteString(field)
			}
		}
	}
	return text.String(), nil
}
