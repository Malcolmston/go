package cli

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"goported.com/reactcli/internal/project"
)

func writeFixture(t *testing.T, path, body string, mode os.FileMode) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), mode); err != nil {
		t.Fatal(err)
	}
}
func readFixture(t *testing.T, path, want string) {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil || string(b) != want {
		t.Fatalf("%s: got %q (%v), want %q", path, b, err, want)
	}
}

func transactionFixture(t *testing.T) *project.Manifest {
	t.Helper()
	dir := t.TempDir()
	m := project.New(dir, "test")
	writeFixture(t, m.Path("go.mod"), "module example.test/transaction\n\ngo 1.24.0\n", 0o644)
	writeFixture(t, m.Path("main.go"), `package main
import("flag";"os";"path/filepath")
func main(){out:=flag.String("out","","");flag.Parse();b,e:=os.ReadFile("mode.txt");if e!=nil{panic(e)}
if string(b)=="no-index"{return}
if e=os.WriteFile(filepath.Join(*out,"index.html"),b,0644);e!=nil{panic(e)}
if string(b)=="fail"{os.Exit(1)}
}`, 0o644)
	t.Setenv("GOWORK", "off")
	return m
}

func TestBuildTransactionKeepsLastGoodOutput(t *testing.T) {
	m := transactionFixture(t)
	ctx := context.Background()
	writeFixture(t, m.Path("mode.txt"), "first", 0o644)
	writeFixture(t, m.Path("public/stale.txt"), "stale", 0o644)
	writeFixture(t, m.Path("dist/manual.txt"), "prior user file", 0o644)
	if err := runBuild(ctx, m); err != nil {
		t.Fatal(err)
	}
	readFixture(t, m.Path("dist/index.html"), "first")
	readFixture(t, m.Path("dist/stale.txt"), "stale")
	backups, _ := filepath.Glob(m.Path(".react/previous-build-*/output/manual.txt"))
	if len(backups) != 1 {
		t.Fatalf("unmarked prior output not backed up: %v", backups)
	}
	readFixture(t, backups[0], "prior user file")
	if err := os.Remove(m.Path("public/stale.txt")); err != nil {
		t.Fatal(err)
	}
	for _, mode := range []string{"fail", "no-index"} {
		writeFixture(t, m.Path("mode.txt"), mode, 0o644)
		if err := runBuild(ctx, m); err == nil {
			t.Fatalf("%s succeeded", mode)
		}
		readFixture(t, m.Path("dist/index.html"), "first")
		readFixture(t, m.Path("dist/stale.txt"), "stale")
	}
	writeFixture(t, m.Path("mode.txt"), "second", 0o644)
	if err := runBuild(ctx, m); err != nil {
		t.Fatal(err)
	}
	readFixture(t, m.Path("dist/index.html"), "second")
	if _, err := os.Stat(m.Path("dist/stale.txt")); !os.IsNotExist(err) {
		t.Fatal("stale asset not removed", err)
	}
	readFixture(t, backups[0], "prior user file")
	ownedBackups, _ := filepath.Glob(m.Path(".react/previous-build-*/output/.reactcli-build"))
	if len(ownedBackups) != 0 {
		t.Fatal("owned build backup was not cleaned")
	}
	if _, err := os.Stat(m.Path(".react/build.lock")); !os.IsNotExist(err) {
		t.Fatal("build lock leaked")
	}
}

func TestBuildIntegrationFailureAndRelocatedOutput(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("POSIX shell fixture")
	}
	m := transactionFixture(t)
	ctx := context.Background()
	m.Integrations["tailwind"] = project.Integration{Version: "fixture", Input: "styles/app.css", Output: "dist/assets/app.css"}
	writeFixture(t, m.Path("styles/app.css"), "input", 0o644)
	writeFixture(t, m.Path("mode.txt"), "first", 0o644)
	script := `#!/bin/sh
set -eu
while [ "$#" -gt 0 ]; do
  case "$1" in --output) shift; out="$1";; esac
  shift
done
mkdir -p "$(dirname "$out")"
printf 'css' > "$out"
test "$(cat mode.txt)" != 'tailwind-fail'
`
	writeFixture(t, filepath.Join(m.ToolsDir(), "tailwindcss"), script, 0o755)
	if err := runBuild(ctx, m); err != nil {
		t.Fatal(err)
	}
	readFixture(t, m.Path("dist/assets/app.css"), "css")
	writeFixture(t, m.Path("mode.txt"), "tailwind-fail", 0o644)
	if err := runBuild(ctx, m); err == nil {
		t.Fatal("integration failure ignored")
	}
	readFixture(t, m.Path("dist/index.html"), "first")
	readFixture(t, m.Path("dist/assets/app.css"), "css")
}

func TestBuildRejectsSymlinkAssetAndConcurrentLock(t *testing.T) {
	m := transactionFixture(t)
	writeFixture(t, m.Path("mode.txt"), "first", 0o644)
	writeFixture(t, m.Path(".react/build.lock"), "", 0o600)
	if err := runBuild(context.Background(), m); err == nil || !strings.Contains(err.Error(), "another build") {
		t.Fatalf("got %v", err)
	}
	if err := os.Remove(m.Path(".react/build.lock")); err != nil {
		t.Fatal(err)
	}
	external := filepath.Join(t.TempDir(), "elsewhere.txt")
	writeFixture(t, external, "external", 0o644)
	if err := os.MkdirAll(m.Path("public"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(external, m.Path("public/link.txt")); err != nil {
		t.Skip(err)
	}
	if err := runBuild(context.Background(), m); err == nil || !strings.Contains(err.Error(), "nonregular static asset") {
		t.Fatalf("got %v", err)
	}
}

func TestPreviewServesFlightContentType(t *testing.T) {
	m := project.New(t.TempDir(), "flight")
	m.Client = "client"
	m.RSCPath = "/rsc/payload.rsc"
	writeFixture(t, m.Path("dist/index.html"), "<html>ok</html>", 0o644)
	writeFixture(t, m.Path("dist/rsc/payload.rsc"), "0:{\"value\":1}\n", 0o644)
	handler, err := previewHandler(m)
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, m.RSCPath, nil))
	if w.Code != 200 || w.Header().Get("Content-Type") != "text/x-component" {
		t.Fatalf("%d %v", w.Code, w.Header())
	}
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/", nil))
	if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/html") {
		t.Fatalf("%d %v", w.Code, w.Header())
	}
}

func TestBuildRejectsUnmarkedSourceOutput(t *testing.T) {
	m := transactionFixture(t)
	m.Out = "app"
	writeFixture(t, m.Path("mode.txt"), "first", 0o644)
	writeFixture(t, m.Path("app/component.go"), "package app", 0o644)
	if err := runBuild(context.Background(), m); err == nil || !strings.Contains(err.Error(), "project source") {
		t.Fatalf("got %v", err)
	}
	readFixture(t, m.Path("app/component.go"), "package app")
}
