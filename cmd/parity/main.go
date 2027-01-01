package main

import (
	"encoding/json"
	lib "github.com/malcolmston/pako"
	"os"
)
import "encoding/base64"

type Input struct {
	Mode, Data, Compressed string
	Level                  int
}
type Case struct {
	Fn    string
	Input Input
}

func run(c Case) (string, error) {
	i := c.Input
	v := i.Data
	if c.Fn == "decode" || c.Fn == "auto" {
		v = i.Compressed
	}
	b, e := base64.StdEncoding.DecodeString(v)
	if e != nil {
		return "", e
	}
	var out []byte
	switch c.Fn {
	case "encode":
		switch i.Mode {
		case "raw":
			out, e = lib.DeflateRaw(b, i.Level)
		case "zlib":
			out, e = lib.Deflate(b, i.Level)
		default:
			out, e = lib.Gzip(b, i.Level)
		}
	case "auto":
		out, e = lib.Inflate(b)
	default:
		switch i.Mode {
		case "raw":
			out, e = lib.InflateRaw(b)
		case "zlib":
			out, e = lib.Inflate(b)
		default:
			out, e = lib.Ungzip(b)
		}
	}
	if e != nil {
		return "", e
	}
	return base64.StdEncoding.EncodeToString(out), nil
}
func main() {
	var in []Case
	if json.NewDecoder(os.Stdin).Decode(&in) != nil {
		os.Exit(1)
	}
	out := make([]any, len(in))
	for i, c := range in {
		v, e := run(c)
		if e != nil {
			out[i] = map[string]string{"error": "invalid input"}
		} else {
			out[i] = v
		}
	}
	if json.NewEncoder(os.Stdout).Encode(out) != nil {
		os.Exit(1)
	}
}
