// Command parity exposes the tested xmlparser behavior over local JSON lines.
package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"

	"github.com/malcolmston/go/xmlparser"
)

type request struct {
	Op      string          `json:"op"`
	XML     string          `json:"xml"`
	Value   any             `json:"value"`
	Options json.RawMessage `json:"options"`
}
type result struct {
	OK    bool   `json:"ok"`
	Value any    `json:"value,omitempty"`
	Error string `json:"error,omitempty"`
}

func execute(req request) result {
	switch req.Op {
	case "parse":
		var opts xmlparser.ParserOptions
		if len(req.Options) > 0 {
			if err := json.Unmarshal(req.Options, &opts); err != nil {
				return result{Error: err.Error()}
			}
		}
		value, err := xmlparser.NewParser(opts).Parse(req.XML)
		if err != nil {
			return result{Error: err.Error()}
		}
		return result{OK: true, Value: value}
	case "build":
		var opts xmlparser.BuilderOptions
		if len(req.Options) > 0 {
			if err := json.Unmarshal(req.Options, &opts); err != nil {
				return result{Error: err.Error()}
			}
		}
		value, err := xmlparser.NewBuilder(opts).Build(req.Value)
		if err != nil {
			return result{Error: err.Error()}
		}
		return result{OK: true, Value: value}
	case "validate":
		return result{OK: true, Value: xmlparser.Validate(req.XML) == nil}
	default:
		return result{Error: "unknown operation"}
	}
}

func main() {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 4096), 16<<20)
	writer := json.NewEncoder(os.Stdout)
	for scanner.Scan() {
		var req request
		if err := json.Unmarshal(scanner.Bytes(), &req); err != nil {
			if err := writer.Encode(result{Error: err.Error()}); err != nil {
				break
			}
			continue
		}
		if err := writer.Encode(execute(req)); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
	}
	if err := scanner.Err(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
