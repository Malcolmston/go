package cli

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/malcolmston/reactcli/internal/project"
)

func TestPreviewServesBuildWithoutReloadInjection(t *testing.T) {
	m := project.New(t.TempDir(), "test")
	if _, err := previewHandler(m); err == nil || !strings.Contains(err.Error(), "reactcli build") {
		t.Fatalf("missing build should produce helpful error, got %v", err)
	}
	if err := os.MkdirAll(m.OutDir(), 0755); err != nil {
		t.Fatal(err)
	}
	const html = "<html><body>built copy</body></html>"
	if err := os.WriteFile(filepath.Join(m.OutDir(), "index.html"), []byte(html), 0644); err != nil {
		t.Fatal(err)
	}
	handler, err := previewHandler(m)
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/", nil))
	if w.Code != 200 || w.Body.String() != html {
		t.Errorf("unexpected preview response %d: %s", w.Code, w.Body.String())
	}
	// Verify graceful stop even when no explicit port is assigned.
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := runPreview(ctx, m, "127.0.0.1", 0); err != nil {
		t.Fatal(err)
	}
}

func TestPreviewCommandRegistered(t *testing.T) {
	cmd, _, err := newRootCommand().Find([]string{"preview"})
	if err != nil || cmd.Name() != "preview" {
		t.Fatalf("preview missing: %v", err)
	}
}
