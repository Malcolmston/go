package main

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func gitCommand(t *testing.T, dir string, args ...string) string {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	cmd.Env = gitEnv()
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("git %v failed: %v: %s", args, err, out)
	}
	return string(out)
}
func fixture(t *testing.T) (*server, string, string) {
	t.Helper()
	root := t.TempDir()
	git, err := exec.LookPath("git")
	if err != nil {
		t.Skip("git required")
	}
	backend := filepath.Join(strings.TrimSpace(gitCommand(t, root, "--exec-path")), "git-http-backend")
	if _, err := os.Stat(backend); err != nil {
		t.Skip("git-http-backend required")
	}
	credential := make([]byte, 32)
	if _, err := rand.Read(credential); err != nil {
		t.Fatal(err)
	}
	token := hex.EncodeToString(credential)
	digest := sha256.Sum256([]byte(token))
	s := &server{root: root, registry: map[string]repository{"sample": {Name: "sample", Description: "Example", WriteTokenSHA256: hex.EncodeToString(digest[:]), MajorPaths: []string{"v2"}}}, gitCLI: git, gitBackend: backend, slots: make(chan struct{}, 4)}
	if err := s.initRepo("sample"); err != nil {
		t.Fatal(err)
	}
	work := t.TempDir()
	gitCommand(t, work, "init", "--initial-branch=main")
	gitCommand(t, work, "config", "user.name", "Test")
	gitCommand(t, work, "config", "user.email", "test@example.invalid")
	files := map[string]string{"go.mod": "module goported.com/sample\n\ngo 1.22\n", "sample.go": "package sample\n\nconst Value = 1\n"}
	for name, contents := range files {
		if err := os.WriteFile(filepath.Join(work, name), []byte(contents), 0600); err != nil {
			t.Fatal(err)
		}
	}
	gitCommand(t, work, "add", ".")
	gitCommand(t, work, "commit", "-m", "fixture")
	gitCommand(t, s.repoDir("sample"), "fetch", work, "main:refs/heads/main")
	gitCommand(t, s.repoDir("sample"), "tag", "v1.0.0", "refs/heads/main")
	return s, work, token
}
func request(t *testing.T, s *server, method, path string, want int) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	s.ServeHTTP(w, httptest.NewRequest(method, path, nil))
	if w.Code != want {
		t.Fatalf("%s %s -> %d: %s", method, path, w.Code, w.Body.String())
	}
	return w
}
func TestMetadataVanityAndMethodControls(t *testing.T) {
	s, _, _ := fixture(t)
	w := request(t, s, "GET", "/v1/repositories", 200)
	if !strings.Contains(w.Body.String(), "https://git.goported.com/sample.git") || strings.Contains(w.Body.String(), "writeTokenSHA256") {
		t.Fatal("invalid metadata")
	}
	w = request(t, s, "GET", "/sample/nested?go-get=1", 200)
	if !strings.Contains(w.Body.String(), "goported.com/sample git https://git.goported.com/sample.git") {
		t.Fatal(w.Body.String())
	}
	for _, p := range []string{"/unregistered?go-get=1", "/sample/../unregistered?go-get=1", "/sample.git/HEAD", "/unregistered.git/info/refs?service=git-upload-pack", "/go/goported.com/unregistered/@v/list"} {
		request(t, s, "GET", p, 404)
	}
	request(t, s, "POST", "/v1/repositories", 405)
	request(t, s, "GET", "/sample.git/info/refs?service=git-receive-pack", 401)
	request(t, s, "GET", "/sample.git/info/refs?service=git-upload-pack&service=git-receive-pack", 400)
}
func TestNativeGitCloneAndProtectedPush(t *testing.T) {
	s, work, token := fixture(t)
	ts := httptest.NewServer(s)
	defer ts.Close()
	cloneURL := ts.URL + "/sample.git"
	dir := filepath.Join(t.TempDir(), "clone")
	gitCommand(t, t.TempDir(), "clone", cloneURL, dir)
	if b, e := os.ReadFile(filepath.Join(dir, "sample.go")); e != nil || !bytes.Contains(b, []byte("Value = 1")) {
		t.Fatal("git clone did not retrieve approved source")
	}
	authURL, err := url.Parse(ts.URL + "/sample.git")
	if err != nil {
		t.Fatal(err)
	}
	authURL.User = url.UserPassword("git", token)
	auth := authURL.String()
	gitCommand(t, work, "push", auth, "HEAD:refs/heads/proposals/fixture")
	gitCommand(t, s.repoDir("sample"), "rev-parse", "refs/heads/proposals/fixture")
	for _, ref := range []string{"HEAD:refs/tags/v9.9.9", "HEAD:refs/heads/other", "HEAD:refs/heads/main"} {
		// Change HEAD so the protected main attempt is not a no-op.
		gitCommand(t, work, "commit", "--allow-empty", "-m", "new")
		cmd := exec.Command("git", "push", auth, ref)
		cmd.Dir = work
		cmd.Env = gitEnv()
		if out, err := cmd.CombinedOutput(); err == nil {
			t.Fatalf("unexpected push success: %s", out)
		}
	}
}
func artifactFixture(t *testing.T, work, version string) string {
	t.Helper()
	dir := t.TempDir()
	mod, err := os.ReadFile(filepath.Join(work, "go.mod"))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, escapeVersion(version)+".mod"), mod, 0600); err != nil {
		t.Fatal(err)
	}
	info, _ := json.Marshal(map[string]any{"Version": version, "Time": time.Now().UTC().Truncate(time.Second)})
	if err := os.WriteFile(filepath.Join(dir, escapeVersion(version)+".info"), info, 0600); err != nil {
		t.Fatal(err)
	}
	f, err := os.Create(filepath.Join(dir, escapeVersion(version)+".zip"))
	if err != nil {
		t.Fatal(err)
	}
	z := zip.NewWriter(f)
	for _, name := range []string{"go.mod", "sample.go"} {
		b, err := os.ReadFile(filepath.Join(work, name))
		if err != nil {
			t.Fatal(err)
		}
		w, err := z.Create("goported.com/sample@" + version + "/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write(b); err != nil {
			t.Fatal(err)
		}
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	return dir
}
func TestPublishAndGoProxy(t *testing.T) {
	s, work, _ := fixture(t)
	ver := "v1.0.0"
	artifact := artifactFixture(t, work, ver)
	// A modified archive may not be published against an approved tag.
	if err := os.WriteFile(filepath.Join(work, "sample.go"), []byte("package sample\nconst Value = 2\n"), 0600); err != nil {
		t.Fatal(err)
	}
	invalid := artifactFixture(t, work, ver)
	if err := s.publish("goported.com/sample", ver, invalid); err == nil {
		t.Fatal("accepted unapproved content")
	}
	if err := s.publish("goported.com/sample", ver, artifact); err != nil {
		t.Fatal(err)
	}
	if err := s.publish("goported.com/sample", ver, artifact); err == nil {
		t.Fatal("accepted duplicate version")
	}
	w := request(t, s, "GET", "/go/goported.com/sample/@v/list", 200)
	if w.Body.String() != ver+"\n" {
		t.Fatal(w.Body.String())
	}
	w = request(t, s, "GET", "/go/goported.com/sample/@latest", 200)
	if !strings.Contains(w.Body.String(), ver) {
		t.Fatal(w.Body.String())
	}
	for _, ext := range []string{"mod", "info", "zip"} {
		w = request(t, s, "GET", "/go/goported.com/sample/@v/"+ver+"."+ext, 200)
		if !strings.Contains(w.Header().Get("Cache-Control"), "immutable") {
			t.Fatal("missing immutable caching")
		}
	}
	request(t, s, "GET", "/go/goported.com/sample/@v/v8.0.0.mod", 404)
	request(t, s, "GET", "/go/goported.com/sample/v2/@v/v1.0.0.mod", 404)
	ts := httptest.NewServer(s)
	defer ts.Close()
	temp := t.TempDir()
	cmd := exec.Command(envOr("GO_BIN", "go"), "mod", "download", "-json", "goported.com/sample@"+ver)
	cmd.Dir = temp
	cmd.Env = []string{"PATH=" + os.Getenv("PATH"), "HOME=" + temp, "GOENV=off", "GOWORK=off", "GO111MODULE=on", "GOFLAGS=-modcacherw", "GOTOOLCHAIN=local", "GOPROXY=" + ts.URL + "/go", "GOSUMDB=off", "GOMODCACHE=" + filepath.Join(temp, "mod"), "GOCACHE=" + filepath.Join(temp, "cache")}
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("Go module proxy download: %v %s", err, out)
	}
	if !bytes.Contains(out, []byte("h1:")) {
		t.Fatal("Go checksum missing")
	}
	// HEAD returns no response body in actual HTTP use.
	head, err := http.Head(ts.URL + "/go/goported.com/sample/@v/" + ver + ".zip")
	if err != nil {
		t.Fatal(err)
	}
	defer head.Body.Close()
	b, _ := io.ReadAll(head.Body)
	if head.StatusCode != 200 || len(b) != 0 {
		t.Fatal("HEAD response failed")
	}
}
func TestVersionOrdering(t *testing.T) {
	v1, _ := parseVersion("v1.10.0")
	v2, _ := parseVersion("v1.2.0")
	v3, _ := parseVersion("v2.0.0-beta.10")
	v4, _ := parseVersion("v2.0.0-beta.2")
	if versionCompare(v1, v2) <= 0 || versionCompare(v3, v4) <= 0 {
		t.Fatal("wrong ordering")
	}
	for _, str := range []string{"v01.0.0", "v1.0.0-01", "v1.0.0+build", "../v1.0.0"} {
		if _, ok := parseVersion(str); ok {
			t.Fatalf("accepted %q", str)
		}
	}
	if latest, ok := latestVersion([]version{v2, v1, v4, v3}); !ok || latest.text != v1.text {
		t.Fatal("wrong latest")
	}
}

func TestUppercasePrereleaseGoProxy(t *testing.T) {
	s, work, _ := fixture(t)
	const ver = "v1.1.0-RC.1"
	const escaped = "v1.1.0-!r!c.1"
	if escapeVersion(ver) != escaped {
		t.Fatal("unexpected escape")
	}
	gitCommand(t, s.repoDir("sample"), "tag", ver, "refs/heads/main")
	if err := s.publish("goported.com/sample", ver, artifactFixture(t, work, ver)); err != nil {
		t.Fatal(err)
	}
	w := request(t, s, "GET", "/go/goported.com/sample/@v/list", 200)
	if w.Body.String() != ver+"\n" {
		t.Fatal(w.Body.String())
	}
	for _, ext := range []string{"info", "mod", "zip"} {
		request(t, s, "GET", "/go/goported.com/sample/@v/"+escaped+"."+ext, 200)
	}
	for _, filename := range []string{ver + ".info", "v1.1.0-!.info", "v1.1.0-!R.info", "v1.1.0-!!r.info", "v1.1.0-!1.info", "../" + escaped + ".info"} {
		request(t, s, "GET", "/go/goported.com/sample/@v/"+filename, 404)
	}
	ts := httptest.NewServer(s)
	defer ts.Close()
	temp := t.TempDir()
	cmd := exec.Command(envOr("GO_BIN", "go"), "mod", "download", "-json", "goported.com/sample@"+ver)
	cmd.Dir = temp
	cmd.Env = []string{"PATH=" + os.Getenv("PATH"), "HOME=" + temp, "GOENV=off", "GOWORK=off", "GO111MODULE=on", "GOFLAGS=-modcacherw", "GOTOOLCHAIN=local", "GOPROXY=" + ts.URL + "/go", "GOSUMDB=off", "GOMODCACHE=" + filepath.Join(temp, "mod"), "GOCACHE=" + filepath.Join(temp, "cache")}
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("uppercase prerelease Go download: %v %s", err, out)
	}
	if !bytes.Contains(out, []byte("h1:")) {
		t.Fatal("Go checksum missing")
	}
}
