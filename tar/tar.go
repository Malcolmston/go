// Package tar implements bounded in-memory TAR creation and listing.
package tar

import (
	"archive/tar"
	"bytes"
	"fmt"
	"io"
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

// Create produces an uncompressed TAR archive of regular files and directories.
func Create(entries []Entry) ([]byte, error) {
	if e := check(entries); e != nil {
		return nil, e
	}
	var b bytes.Buffer
	w := tar.NewWriter(&b)
	for _, v := range entries {
		n, _ := name(v.Name, v.Dir)
		h := &tar.Header{Name: n, Mode: 0644, Size: int64(len(v.Data)), Typeflag: tar.TypeReg}
		if v.Dir {
			h.Name += "/"
			h.Mode = 0755
			h.Typeflag = tar.TypeDir
		}
		if e := w.WriteHeader(h); e != nil {
			return nil, e
		}
		if _, e := w.Write(v.Data); e != nil {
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

// Load returns ordinary entries without writing to the filesystem.
func Load(data []byte) ([]Entry, error) {
	if len(data) > MaxBytes {
		return nil, fmt.Errorf("archive exceeds limit")
	}
	r := tar.NewReader(bytes.NewReader(data))
	out := []Entry{}
	total := 0
	for {
		h, e := r.Next()
		if e == io.EOF {
			break
		}
		if e != nil {
			return nil, e
		}
		if len(out) >= MaxEntries {
			return nil, fmt.Errorf("too many entries")
		}
		dir := h.Typeflag == tar.TypeDir
		if !dir && h.Typeflag != tar.TypeReg && h.Typeflag != tar.TypeRegA {
			return nil, fmt.Errorf("unsupported entry type")
		}
		n, e := name(h.Name, dir)
		if e != nil {
			return nil, e
		}
		if h.Size < 0 || h.Size > int64(MaxBytes-total) || dir && h.Size != 0 {
			return nil, fmt.Errorf("invalid entry size")
		}
		b, e := read(r, MaxBytes-total)
		if e != nil {
			return nil, e
		}
		total += len(b)
		out = append(out, Entry{Name: n, Data: b, Dir: dir})
	}
	if e := check(out); e != nil {
		return nil, e
	}
	return out, nil
}
