// Package dotenv parses dotenv environment-file syntax without mutating the process environment.
package dotenv

import (
	"fmt"
	"io"
	"regexp"
	"strings"
)

const MaxInputBytes = 16 << 20

// Quoted tokens can contain line breaks; unquoted tokens stop at a comment or newline.
var entry = regexp.MustCompile("(?m)^[\\t ]*(?:export[\\t ]+)?([A-Za-z0-9_.-]+)[\\t ]*(?:=[\\t ]*|:[\\t ]+)(?:('(?:\\\\'|[^'])*'|\"(?:\\\\\"|[^\"])*\"|`(?:\\\\`|[^`])*`)|([^#\\n]*))[\\t ]*(?:#[^\\n]*)?$")

// Parse parses dotenv assignments. The last occurrence of a key wins.
func Parse(input string) map[string]string {
	input = strings.ReplaceAll(strings.ReplaceAll(input, "\r\n", "\n"), "\r", "\n")
	out := make(map[string]string)
	for _, m := range entry.FindAllStringSubmatch(input, -1) {
		v := strings.TrimSpace(m[3])
		if m[2] != "" {
			v = m[2]
		}
		if len(v) >= 2 && (v[0] == '"' || v[0] == '\'' || v[0] == '`') && v[0] == v[len(v)-1] {
			q := v[0]
			v = v[1 : len(v)-1]
			if q == '"' {
				v = strings.ReplaceAll(strings.ReplaceAll(v, `\n`, "\n"), `\r`, "\r")
			}
		}
		out[m[1]] = v
	}
	return out
}

// ParseBytes parses a UTF-8 byte slice.
func ParseBytes(src []byte) map[string]string { return Parse(string(src)) }

// Read limits an environment file to MaxInputBytes and returns reader errors.
func Read(reader io.Reader) (map[string]string, error) {
	b, e := io.ReadAll(io.LimitReader(reader, MaxInputBytes+1))
	if e != nil {
		return nil, e
	}
	if len(b) > MaxInputBytes {
		return nil, fmt.Errorf("dotenv: input exceeds %d bytes", MaxInputBytes)
	}
	return ParseBytes(b), nil
}
