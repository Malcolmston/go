package project

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestManifestValidation(t *testing.T) {
	root := t.TempDir()
	for _, tc := range []struct {
		name string
		set  func(*Manifest)
	}{
		{"outside", func(m *Manifest) { m.Out = "../outside" }},
		{"root", func(m *Manifest) { m.Out = "." }},
		{"absolute", func(m *Manifest) { m.Out = root }},
		{"git", func(m *Manifest) { m.Out = ".git/output" }},
		{"private", func(m *Manifest) { m.Out = ".react" }},
		{"overlap-public", func(m *Manifest) { m.Out = "public/dist" }},
		{"overlap-client", func(m *Manifest) { m.Client = "dist/client" }},
		{"entry", func(m *Manifest) { m.Entry = "dist/main" }},
		{"integration", func(m *Manifest) {
			m.Integrations["tailwind"] = Integration{Input: "styles/app.css", Output: "public/app.css"}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := New(root, "test")
			tc.set(m)
			if err := m.Validate(); err == nil {
				t.Fatal("unsafe manifest accepted")
			}
			if err := m.Save(); err == nil {
				t.Fatal("unsafe manifest written")
			}
		})
	}
	m := New(root, "test")
	m.Out = "build/dist"
	m.Integrations["tailwind"] = Integration{Input: "styles/app.css", Output: "build/dist/assets/site.css"}
	if err := m.Save(); err != nil {
		t.Fatal(err)
	}
	if _, err := Load(filepath.Join(root, ManifestName)); err != nil {
		t.Fatal(err)
	}
}

func TestManifestRejectsSymlinkAndTrailingJSON(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	if err := os.Symlink(outside, filepath.Join(root, "target")); err == nil {
		m := New(root, "test")
		m.Out = "target/dist"
		if err := m.Validate(); err == nil || !strings.Contains(err.Error(), "symlink") {
			t.Fatalf("got %v", err)
		}
	}
	for _, data := range []string{"{} {}", "null"} {
		p := filepath.Join(root, ManifestName)
		if err := os.WriteFile(p, []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
		if _, err := Load(p); err == nil {
			t.Fatalf("accepted %q", data)
		}
	}
}
