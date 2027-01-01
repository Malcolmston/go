package cli

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/fsnotify/fsnotify"
	"github.com/malcolmston/reactcli/internal/project"
)

func TestSourceChangeFilters(t *testing.T) {
	m := project.New(t.TempDir(), "test")
	m.Client = "client"
	for _, tc := range []struct {
		path string
		want bool
	}{
		{"app/Card.go", true}, {"go.mod", true}, {"go.sum", true},
		{"go.work", true}, {"go.work.sum", true},
		{"dist-content/Card.go", true}, {"client/Card.mjs", true},
		{"app/rsc_gen.go", false}, {"dist/index.html", false},
		{"vendor/a.go", false}, {".react/a.go", false},
		{"app/.#Card.go", false}, {"app/Card.go~", false},
	} {
		t.Run(tc.path, func(t *testing.T) {
			got := isSourceChange(m, fsnotify.Event{Name: m.Path(tc.path), Op: fsnotify.Write})
			if got != tc.want {
				t.Errorf("got %v, want %v", got, tc.want)
			}
		})
	}
	m.Client = ""
	if !isSourceChange(m, fsnotify.Event{Name: m.Path("app/rsc_gen.go"), Op: fsnotify.Write}) {
		t.Fatal("ordinary source files must not be excluded in non-RSC projects")
	}
}

func TestWatchRegistersNewDirectoryTree(t *testing.T) {
	m := project.New(t.TempDir(), "test")
	w, err := fsnotify.NewWatcher()
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()
	if err := addWatchDirs(w, m); err != nil {
		t.Fatal(err)
	}
	root := m.Path("new-package")
	nested := filepath.Join(root, "nested")
	ignored := filepath.Join(root, "node_modules")
	for _, dir := range []string{nested, ignored, m.OutDir()} {
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
	}
	event := fsnotify.Event{Name: root, Op: fsnotify.Create}
	if !isSourceChange(m, event) {
		t.Fatal("directory creation was filtered out")
	}
	if err := addWatchTree(w, m, root); err != nil {
		t.Fatal(err)
	}
	watched := map[string]bool{}
	for _, path := range w.WatchList() {
		watched[path] = true
	}
	if !watched[root] || !watched[nested] || watched[ignored] || watched[m.OutDir()] {
		t.Fatalf("unexpected watcher paths: %v", watched)
	}
	if isSourceChange(m, fsnotify.Event{Name: m.OutDir(), Op: fsnotify.Create}) {
		t.Fatal("generated output directory should not trigger a rebuild")
	}
}
