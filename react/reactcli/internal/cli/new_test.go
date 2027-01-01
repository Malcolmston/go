package cli

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"goported.com/reactcli/internal/project"
	"goported.com/reactcli/internal/scaffold"
)

func makeNewProject(t *testing.T, rsc bool) *project.Manifest {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "demo")
	args := []string{dir, "--module", "example.com/demo"}
	if rsc {
		args = append(args, "--rsc")
	}
	cmd := newNewCommand()
	cmd.SetArgs(args)
	if err := cmd.Execute(); err != nil {
		t.Fatal(err)
	}
	m, err := project.Load(filepath.Join(dir, project.ManifestName))
	if err != nil {
		t.Fatal(err)
	}
	return m
}

func readProjectFile(t *testing.T, m *project.Manifest, path string) string {
	t.Helper()
	b, err := os.ReadFile(m.Path(path))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestNewRSCProjectWiresStaticPayload(t *testing.T) {
	m := makeNewProject(t, true)
	if m.Client != "client" || m.RSCPath != scaffold.StaticRSCPath || m.MountID != "root" {
		t.Fatalf("unexpected manifest: %+v", m)
	}
	for _, fixture := range []struct{ path, want string }{
		{"go.mod", "goported.com/react " + defaultReactVersion},
		{"app/app.go", "ClientCounter.El("},
		{"app/app.go", "ClientHead()"},
		{"app/app.go", "MountID"},
		{"main.go", "rsc.RenderToString"},
		{"main.go", "app.RSCPath"},
		{"client/ClientCounter.js", "useState"},
		{"app/rsc_gen.go", `const RSCPath = "/rsc/payload.rsc"`},
		{"app/rsc_gen.go", "var ClientCounter"},
		{"dist/rsc/entry.js", `"/rsc/payload.rsc"`},
	} {
		if got := readProjectFile(t, m, fixture.path); !strings.Contains(got, fixture.want) {
			t.Errorf("%s missing %q", fixture.path, fixture.want)
		}
	}
}

func TestNewStaticRemainsDefaultAndInitUpgradesPristine(t *testing.T) {
	m := makeNewProject(t, false)
	if m.Client != "" || m.RSCPath != "" || m.MountID != "" {
		t.Fatalf("default unexpectedly interactive: %+v", m)
	}
	if _, err := os.Stat(m.Path("client")); !os.IsNotExist(err) {
		t.Fatalf("static project unexpectedly has a client directory: %v", err)
	}
	if !strings.Contains(readProjectFile(t, m, "app/app.go"), "CreateElement(Counter") {
		t.Fatal("static counter missing")
	}
	t.Chdir(m.Root())
	cmd := newInitCommand()
	cmd.SetArgs(nil)
	if err := cmd.Execute(); err != nil {
		t.Fatal(err)
	}
	m, err := project.Load(m.Path(project.ManifestName))
	if err != nil {
		t.Fatal(err)
	}
	if m.RSCPath != scaffold.StaticRSCPath {
		t.Fatalf("init set RSC path %q", m.RSCPath)
	}
	if !strings.Contains(readProjectFile(t, m, "main.go"), "rsc.RenderToString") ||
		!strings.Contains(readProjectFile(t, m, "app/app.go"), "ClientCounter.El(") {
		t.Fatal("original static scaffold not converted")
	}
}

func TestInitPreservesEditedApplication(t *testing.T) {
	m := makeNewProject(t, false)
	originalMain := readProjectFile(t, m, "main.go")
	editedApp := readProjectFile(t, m, "app/app.go") + "\n// My hand-written change.\n"
	if err := os.WriteFile(m.Path("app/app.go"), []byte(editedApp), 0o644); err != nil {
		t.Fatal(err)
	}
	t.Chdir(m.Root())
	cmd := newInitCommand()
	cmd.SetArgs([]string{"--force"})
	if err := cmd.Execute(); err != nil {
		t.Fatal(err)
	}
	if readProjectFile(t, m, "main.go") != originalMain || readProjectFile(t, m, "app/app.go") != editedApp {
		t.Fatal("init modified hand-written application code")
	}
	// Existing custom projects still receive the bridge and instructions.
	if !strings.Contains(readProjectFile(t, m, "app/rsc_gen.go"), "var ClientCounter") {
		t.Fatal("bridge missing")
	}
}

// This opt-in test uses the genuine public vanity module, never a local
// replace directive. Unit tests remain offline and deterministic by default.
func TestLiveNewRSCBuildAndPreview(t *testing.T) {
	if os.Getenv("REACTCLI_LIVE_MODULE_TEST") != "1" {
		t.Skip("set REACTCLI_LIVE_MODULE_TEST=1 to fetch and build the pinned public React module")
	}
	m := makeNewProject(t, true)
	tidy := exec.Command("go", "mod", "tidy")
	tidy.Dir = m.Root()
	if out, err := tidy.CombinedOutput(); err != nil {
		t.Fatalf("go mod tidy: %v: %s", err, out)
	}
	if strings.Contains(readProjectFile(t, m, "go.mod"), "replace") {
		t.Fatal("unexpected local module replacement")
	}
	if err := runBuild(context.Background(), m); err != nil {
		t.Fatal(err)
	}
	handler, err := previewHandler(m)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(handler)
	defer server.Close()
	for _, fixture := range []struct{ path, want string }{
		{"/", `id="root"`},
		{"/rsc/payload.rsc", "ClientCounter"},
		{"/rsc/entry.js", "/rsc/payload.rsc"},
		{"/client/ClientCounter.js", "useState"},
	} {
		res, err := http.Get(server.URL + fixture.path)
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(res.Body)
		res.Body.Close()
		if err != nil || res.StatusCode != http.StatusOK || !strings.Contains(string(body), fixture.want) {
			t.Errorf("%s: status %d body %s error %v", fixture.path, res.StatusCode, body, err)
		}
	}
}
