// Package fflate supplies interoperable synchronous compression helpers.
package fflate

import (
	"bytes"
	"compress/flate"
	"compress/gzip"
	"compress/zlib"
	"fmt"
	"io"
)

// MaxDecodedBytes bounds memory usage for convenience decompression helpers.
const MaxDecodedBytes = 64 << 20

// MaxInputBytes bounds the in-memory compression input.
const MaxInputBytes = 64 << 20

func encode(data []byte, level int, mode string) ([]byte, error) {
	if len(data) > MaxInputBytes {
		return nil, fmt.Errorf("input too large")
	}
	if level < 0 || level > 9 {
		return nil, fmt.Errorf("compression level must be 0..9")
	}
	var out bytes.Buffer
	var w io.WriteCloser
	var e error
	switch mode {
	case "raw":
		w, e = flate.NewWriter(&out, level)
	case "zlib":
		w, e = zlib.NewWriterLevel(&out, level)
	case "gzip":
		w, e = gzip.NewWriterLevel(&out, level)
	default:
		return nil, fmt.Errorf("unsupported wrapper")
	}
	if e != nil {
		return nil, e
	}
	if _, e = w.Write(data); e != nil {
		w.Close()
		return nil, e
	}
	if e = w.Close(); e != nil {
		return nil, e
	}
	return out.Bytes(), nil
}
func decode(data []byte, mode string) ([]byte, error) {
	if len(data) > MaxInputBytes {
		return nil, fmt.Errorf("compressed input too large")
	}
	if mode == "auto" {
		switch {
		case len(data) >= 2 && data[0] == 0x1f && data[1] == 0x8b:
			mode = "gzip"
		case len(data) >= 2 && data[0]&15 == 8 && data[0]>>4 <= 7 && (int(data[0])*256+int(data[1]))%31 == 0:
			mode = "zlib"
		default:
			mode = "raw"
		}
	}
	var r io.ReadCloser
	var e error
	switch mode {
	case "raw":
		r = flate.NewReader(bytes.NewReader(data))
	case "zlib":
		r, e = zlib.NewReader(bytes.NewReader(data))
	case "gzip":
		r, e = gzip.NewReader(bytes.NewReader(data))
	default:
		return nil, fmt.Errorf("unsupported wrapper")
	}
	if e != nil {
		return nil, e
	}
	defer r.Close()
	out, e := io.ReadAll(io.LimitReader(r, MaxDecodedBytes+1))
	if e != nil {
		return nil, e
	}
	if len(out) > MaxDecodedBytes {
		return nil, fmt.Errorf("decompressed data exceeds limit")
	}
	return out, nil
}
func Deflate(data []byte, level int) ([]byte, error)  { return encode(data, level, "raw") }
func Inflate(data []byte) ([]byte, error)             { return decode(data, "raw") }
func Zlib(data []byte, level int) ([]byte, error)     { return encode(data, level, "zlib") }
func Unzlib(data []byte) ([]byte, error)              { return decode(data, "zlib") }
func Gzip(data []byte, level int) ([]byte, error)     { return encode(data, level, "gzip") }
func Gunzip(data []byte) ([]byte, error)              { return decode(data, "gzip") }
func Compress(data []byte, level int) ([]byte, error) { return Gzip(data, level) }
func Decompress(data []byte) ([]byte, error)          { return decode(data, "auto") }
