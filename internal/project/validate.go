package project

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Validate checks paths before commands that write or replace output use them.
// Manifest paths are project-relative and may not escape or traverse symlinks.
func (m *Manifest) Validate() error {
	if err := m.validatePath("entry", m.Entry, true); err != nil {
		return err
	}
	if err := m.validatePath("out", m.Out, false); err != nil {
		return err
	}
	for _, input := range []struct{ name, path string }{{"static", m.Static}, {"client", m.Client}, {"entry", m.Entry}} {
		if input.path == "" {
			continue
		}
		if err := m.validatePath(input.name, input.path, input.name == "entry"); err != nil {
			return err
		}
		if filepath.Clean(input.path) == "." && input.name == "entry" {
			continue
		}
		if containsPath(input.path, m.Out) || containsPath(m.Out, input.path) {
			return fmt.Errorf("react.json: out %q overlaps %s %q", m.Out, input.name, input.path)
		}
	}
	for name, entry := range m.Integrations {
		if entry.Input != "" {
			if err := m.validatePath("integrations."+name+".input", entry.Input, false); err != nil {
				return err
			}
			if containsPath(m.Out, entry.Input) || containsPath(entry.Input, m.Out) {
				return fmt.Errorf("react.json: integration %s input overlaps out", name)
			}
		}
		if entry.Output != "" {
			if err := m.validatePath("integrations."+name+".output", entry.Output, false); err != nil {
				return err
			}
			if !containsPath(m.Out, entry.Output) || containsPath(entry.Output, m.Out) {
				return fmt.Errorf("react.json: integration %s output must be a file inside out", name)
			}
		}
	}
	return nil
}

func containsPath(parent, child string) bool {
	// Conservatively detect case aliases on case-insensitive filesystems too.
	p := strings.ToLower(filepath.ToSlash(filepath.Clean(parent)))
	c := strings.ToLower(filepath.ToSlash(filepath.Clean(child)))
	return p == c || p == "." || strings.HasPrefix(c, p+"/")
}

func (m *Manifest) validatePath(field, rel string, allowRoot bool) error {
	clean := filepath.Clean(filepath.FromSlash(rel))
	if rel == "" || strings.ContainsAny(rel, "\\:\x00") || filepath.IsAbs(clean) || filepath.VolumeName(clean) != "" || clean == ".." || strings.HasPrefix(clean, ".."+string(filepath.Separator)) || (!allowRoot && clean == ".") {
		return fmt.Errorf("react.json: %s %q must be a path inside the project", field, rel)
	}
	parts := strings.Split(clean, string(filepath.Separator))
	if first := strings.ToLower(parts[0]); first == ".git" || first == ".react" || first == "node_modules" {
		return fmt.Errorf("react.json: %s %q uses a reserved project directory", field, rel)
	}
	p := m.root
	for _, part := range parts {
		if part == "." {
			continue
		}
		p = filepath.Join(p, part)
		info, err := os.Lstat(p)
		if os.IsNotExist(err) {
			break
		}
		if err != nil {
			return fmt.Errorf("react.json: checking %s: %w", field, err)
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("react.json: %s %q traverses a symlink", field, rel)
		}
	}
	return nil
}
