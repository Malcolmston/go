package cli

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/fsnotify/fsnotify"
	"goported.com/reactcli/internal/project"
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
		{"public/logo.gif", true}, {"public/LICENSE", true}, {"client/asset", true},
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

func writeDevFixture(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
}

func TestDevOutputDiff(t *testing.T) {
	root := t.TempDir()
	writeDevFixture(t, filepath.Join(root, "index.html"), "<h1>x</h1>")
	writeDevFixture(t, filepath.Join(root, "z.css"), "h1{color:red}")
	writeDevFixture(t, filepath.Join(root, "a style.css"), "h1{color:blue}")
	before, err := snapshotOutput(root)
	if err != nil {
		t.Fatal(err)
	}
	unchanged, err := snapshotOutput(root)
	if err != nil {
		t.Fatal(err)
	}
	if kind, _ := classifyOutputChange(before, unchanged); kind != "ready" {
		t.Fatalf("unchanged: %s", kind)
	}
	writeDevFixture(t, filepath.Join(root, "z.css"), "h1{color:green}")
	writeDevFixture(t, filepath.Join(root, "a style.css"), "h1{color:black}")
	after, err := snapshotOutput(root)
	if err != nil {
		t.Fatal(err)
	}
	kind, paths := classifyOutputChange(before, after)
	if kind != "css" || !reflect.DeepEqual(paths, []string{"/a style.css", "/z.css"}) {
		t.Fatalf("CSS classification: %s %v", kind, paths)
	}
	writeDevFixture(t, filepath.Join(root, "index.html"), "<h1>new</h1>")
	both, err := snapshotOutput(root)
	if err != nil {
		t.Fatal(err)
	}
	if kind, _ := classifyOutputChange(before, both); kind != "reload" {
		t.Fatalf("HTML diff: %s", kind)
	}
	if err := os.Remove(filepath.Join(root, "z.css")); err != nil {
		t.Fatal(err)
	}
	writeDevFixture(t, filepath.Join(root, "new.css"), "body{}")
	renamed, err := snapshotOutput(root)
	if err != nil {
		t.Fatal(err)
	}
	if kind, _ := classifyOutputChange(both, renamed); kind != "reload" {
		t.Fatalf("CSS rename: %s", kind)
	}
}

func TestDevServesConfiguredFlightPayloadUnchanged(t *testing.T) {
	m := project.New(t.TempDir(), "test")
	m.Client = "client"
	m.RSCPath = "/payload.html"
	data := "0:[]\n"
	writeDevFixture(t, m.Path("dist/payload.html"), data)
	res := httptest.NewRecorder()
	devHandler(m, newReloadHub(), true).ServeHTTP(res, httptest.NewRequest("GET", m.RSCPath, nil))
	if res.Code != 200 || res.Header().Get("Content-Type") != "text/x-component" || res.Body.String() != data {
		t.Fatalf("flight output rewritten: %d %q %q", res.Code, res.Header().Get("Content-Type"), res.Body.String())
	}
}

func TestDevPageInjectionAndFirstBuildError(t *testing.T) {
	m := project.New(t.TempDir(), "test")
	hub := newReloadHub()
	hub.publish("build-error", "compiler failed\nline 2", nil)
	h := devHandler(m, hub, true)
	res := httptest.NewRecorder()
	h.ServeHTTP(res, httptest.NewRequest("GET", "/", nil))
	if res.Code != 503 || !strings.Contains(res.Body.String(), "Waiting for a successful build") ||
		!strings.Contains(res.Body.String(), "EventSource") || !strings.Contains(res.Body.String(), "var seen = 1,") {
		t.Fatalf("initial failure: %d %s", res.Code, res.Body)
	}
	writeDevFixture(t, m.Path("dist/index.html"), "<html><body><p>last good</p></body></html>")
	res = httptest.NewRecorder()
	h.ServeHTTP(res, httptest.NewRequest("GET", "/", nil))
	if res.Code != 200 || !strings.Contains(res.Body.String(), "last good") ||
		!strings.Contains(res.Body.String(), "<script>") || !strings.Contains(res.Body.String(), "build-error") {
		t.Fatalf("last good: %d %s", res.Code, res.Body)
	}
	content, err := os.ReadFile(m.Path("dist/index.html"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(content), "EventSource") {
		t.Fatal("dev injection modified build output")
	}
	res = httptest.NewRecorder()
	devHandler(m, hub, false).ServeHTTP(res, httptest.NewRequest("GET", "/", nil))
	if strings.Contains(res.Body.String(), "EventSource") {
		t.Fatal("--reload=false injected a client")
	}
	res = httptest.NewRecorder()
	h.ServeHTTP(res, httptest.NewRequest("GET", "/absent.css", nil))
	if res.Code == 503 || strings.Contains(res.Body.String(), "EventSource") {
		t.Fatal("asset request received build failure HTML")
	}
}

type reloadFrame struct {
	kind  string
	id    uint64
	event reloadEvent
}

func readReloadFrame(t *testing.T, r *bufio.Reader) reloadFrame {
	t.Helper()
	var f reloadFrame
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			t.Fatal(err)
		}
		line = strings.TrimSuffix(line, "\n")
		switch {
		case strings.HasPrefix(line, "id: "):
			if _, err := fmt.Sscan(strings.TrimPrefix(line, "id: "), &f.id); err != nil {
				t.Fatal(err)
			}
		case strings.HasPrefix(line, "event: "):
			f.kind = strings.TrimPrefix(line, "event: ")
		case strings.HasPrefix(line, "data: "):
			if err := json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), &f.event); err != nil {
				t.Fatal(err)
			}
		case line == "":
			if f.kind != "" {
				return f
			}
		}
	}
}

func TestReloadHubReplayVersionAndBuildErrors(t *testing.T) {
	hub := newReloadHub()
	hub.publish("ready", "", nil)
	srv := httptest.NewServer(http.HandlerFunc(hub.serve))
	defer srv.Close()
	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get(srv.URL + "?since=1")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	r := bufio.NewReader(resp.Body)
	f := readReloadFrame(t, r)
	if f.kind != "ready" || f.id != 1 {
		t.Fatalf("initial: %+v", f)
	}
	hub.publish("css", "", []string{"/site.css"})
	f = readReloadFrame(t, r)
	if f.kind != "css" || f.id != 2 || !reflect.DeepEqual(f.event.Paths, []string{"/site.css"}) {
		t.Fatalf("css: %+v", f)
	}
	msg := "build failed:\nmain.go:2: syntax error"
	hub.publish("build-error", msg, nil)
	f = readReloadFrame(t, r)
	if f.kind != "build-error" || f.id != 3 || f.event.Message != msg {
		t.Fatalf("error: %+v", f)
	}
	late, err := client.Get(srv.URL + "?since=3")
	if err != nil {
		t.Fatal(err)
	}
	f = readReloadFrame(t, bufio.NewReader(late.Body))
	late.Body.Close()
	if f.kind != "build-error" || f.event.Message != msg {
		t.Fatalf("error replay: %+v", f)
	}
	hub.publish("ready", "", nil)
	f = readReloadFrame(t, r)
	if f.kind != "ready" || f.id != 4 {
		t.Fatalf("recovery: %+v", f)
	}
	req, err := http.NewRequest("GET", srv.URL+"?since=1", nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Last-Event-ID", "2")
	reconnected, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer reconnected.Body.Close()
	f = readReloadFrame(t, bufio.NewReader(reconnected.Body))
	if f.kind != "reload" || f.id != 4 {
		t.Fatalf("missed updates: %+v", f)
	}
}

func TestWatchDrainsDuringBuildAndRegistersMovedDirectory(t *testing.T) {
	m := project.New(t.TempDir(), "test")
	path := m.Path("app/main.go")
	writeDevFixture(t, path, "package app")
	w, err := fsnotify.NewWatcher()
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()
	if err := addWatchDirs(w, m); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	first, second, release := make(chan struct{}), make(chan struct{}), make(chan struct{})
	var count, active atomic.Int32
	watchDone := make(chan error, 1)
	go func() {
		watchDone <- watchLoop(ctx, w, m, func() {
			if active.Add(1) != 1 {
				t.Error("overlapping builds")
			}
			defer active.Add(-1)
			switch count.Add(1) {
			case 1:
				close(first)
				<-release
			case 2:
				close(second)
			}
		})
	}()
	wait := func(ch <-chan struct{}, what string) {
		t.Helper()
		select {
		case <-ch:
		case <-time.After(3 * time.Second):
			t.Fatalf("timeout: %s", what)
		}
	}
	writeDevFixture(t, path, "package app\n// first")
	select {
	case <-first:
	case <-time.After(3 * time.Second):
		close(release)
		t.Fatal("first build not triggered")
	}
	// Add a directory without a source extension, change a source inside,
	// and rename the old directory while the first build is intentionally busy.
	writeDevFixture(t, m.Path("newdir/second.go"), "package newdir")
	if err := os.Rename(m.Path("app"), m.Path("renamed")); err != nil {
		close(release)
		t.Fatal(err)
	}
	writeDevFixture(t, m.Path("renamed/main.go"), "package app\n// changed while building")
	time.Sleep(170 * time.Millisecond)
	if count.Load() != 1 {
		close(release)
		t.Fatal("changed source overlapped active build")
	}
	close(release)
	wait(second, "queued rebuild")
	cancel()
	select {
	case err := <-watchDone:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("watch did not shut down")
	}
}

func TestDevWriteReloadEventIsOneDataLine(t *testing.T) {
	w := httptest.NewRecorder()
	err := writeReloadEvent(w, reloadEvent{Kind: "build-error", Version: 1, Message: "line 1\nline 2"})
	if err != nil {
		t.Fatal(err)
	}
	body, err := io.ReadAll(w.Result().Body)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Count(string(body), "data: ") != 1 || !strings.Contains(string(body), "line 1\\nline 2") {
		t.Fatalf("multiline payload %q", body)
	}
}
