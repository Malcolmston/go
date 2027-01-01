// Package jszip creates and reads bounded ZIP archives in memory.
package jszip

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"os"
	"path"
	"strings"
)

// Entry represents a regular file or an explicitly declared directory.
type Entry struct {
	Name string `json:"name"`
	Data []byte `json:"data"`
	Dir  bool   `json:"dir"`
}

const MaxBytes = 64 << 20
const MaxEntries = 10000

// Validate only portable relative names. No filesystem extraction is performed.
func name(s string, dir bool) (string, error) {
	if dir {
		s = strings.TrimSuffix(s, "/")
	}
	if s == "" || strings.ContainsAny(s, "\\:\x00") || strings.HasPrefix(s, "/") || path.Clean(s) != s || s == "." || s == ".." || strings.HasPrefix(s, "../") {
		return "", fmt.Errorf("invalid entry name: %q", s)
	}
	return s, nil
}
func check(in []Entry) error {
	if len(in) > MaxEntries {
		return fmt.Errorf("too many entries")
	}
	seen := map[string]bool{}
	total := 0
	for _, e := range in {
		n, err := name(e.Name, e.Dir)
		if err != nil {
			return err
		}
		if seen[n] {
			return fmt.Errorf("duplicate entry")
		}
		seen[n] = true
		if e.Dir && len(e.Data) > 0 {
			return fmt.Errorf("directory data")
		}
		if len(e.Data) > MaxBytes-total {
			return fmt.Errorf("data exceeds limit")
		}
		total += len(e.Data)
	}
	return nil
}
func read(r io.Reader, remaining int) ([]byte, error) {
	b, e := io.ReadAll(io.LimitReader(r, int64(remaining)+1))
	if e != nil {
		return nil, e
	}
	if len(b) > remaining {
		return nil, fmt.Errorf("data exceeds limit")
	}
	if b == nil {
		b = []byte{}
	}
	return b, nil
}

// Create generates an archive using Store or Deflate.
func Create(entries []Entry, deflate bool) ([]byte, error) {
	if e := check(entries); e != nil {
		return nil, e
	}
	var b bytes.Buffer
	w := zip.NewWriter(&b)
	for _, v := range entries {
		n, _ := name(v.Name, v.Dir)
		h := &zip.FileHeader{Name: n, Method: zip.Store}
		if v.Dir {
			h.Name += "/"
			h.SetMode(os.ModeDir | 0755)
		} else {
			h.SetMode(0644)
			if deflate {
				h.Method = zip.Deflate
			}
		}
		f, e := w.CreateHeader(h)
		if e != nil {
			return nil, e
		}
		if _, e = f.Write(v.Data); e != nil {
			return nil, e
		}
	}
	if e := w.Close(); e != nil {
		return nil, e
	}
	if b.Len() > MaxBytes {
		return nil, fmt.Errorf("archive exceeds limit")
	}
	return b.Bytes(), nil
}

// Load opens a ZIP archive without extracting to disk.
func Load(data []byte) ([]Entry, error) {
	if len(data) > MaxBytes {
		return nil, fmt.Errorf("archive exceeds limit")
	}
	r, e := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if e != nil {
		return nil, e
	}
	if len(r.File) > MaxEntries {
		return nil, fmt.Errorf("too many entries")
	}
	out := []Entry{}
	total := 0
	for _, f := range r.File {
		dir := f.FileInfo().IsDir()
		if !dir && !f.Mode().IsRegular() {
			return nil, fmt.Errorf("unsupported file type")
		}
		n, e := name(f.Name, dir)
		if e != nil {
			return nil, e
		}
		if f.UncompressedSize64 > uint64(MaxBytes-total) {
			return nil, fmt.Errorf("data exceeds limit")
		}
		var b = []byte{}
		if !dir {
			rd, e := f.Open()
			if e != nil {
				return nil, e
			}
			b, e = read(rd, MaxBytes-total)
			rd.Close()
			if e != nil {
				return nil, e
			}
		} else if f.UncompressedSize64 != 0 {
			return nil, fmt.Errorf("directory data")
		}
		total += len(b)
		out = append(out, Entry{Name: n, Data: b, Dir: dir})
	}
	if e = check(out); e != nil {
		return nil, e
	}
	return out, nil
}
