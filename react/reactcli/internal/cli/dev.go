package cli

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/spf13/cobra"

	"goported.com/reactcli/internal/project"
	"goported.com/reactcli/internal/ui"
)

func newDevCommand() *cobra.Command {
	var (
		port   int
		host   string
		reload bool
	)

	cmd := &cobra.Command{
		Use:   "dev",
		Short: "Rebuild and serve the project on every save",
		Long: `Rebuild and serve the project on every save.

Watches the project for changes, re-runs the build, and serves the output. Open
pages update linked stylesheets when only CSS changes, otherwise reload. Build
errors are shown on the existing page, using a server-sent events stream
injected into each HTML response — nothing is added to your source, and the
build output on disk stays exactly what reactcli build would produce.`,
		Args: cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			m, err := requireProject()
			if err != nil {
				return err
			}
			return runDev(cmd.Context(), m, host, port, reload)
		},
	}

	cmd.Flags().IntVarP(&port, "port", "p", 3000, "port to serve on")
	cmd.Flags().StringVar(&host, "host", "localhost", "interface to bind")
	cmd.Flags().BoolVar(&reload, "reload", true, "reload open pages when a build finishes")
	return cmd
}

func runDev(ctx context.Context, m *project.Manifest, host string, port int, reload bool) error {
	printer.Banner(fmt.Sprintf("developing %s", ui.Accent(m.Name)))
	devCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	// Register before the initial build so saves during a slow first compile
	// are queued for the watcher rather than silently losing that edit.
	watcher, err := fsnotify.NewWatcher()
	if err != nil {
		return err
	}
	defer watcher.Close()
	if err := addWatchDirs(watcher, m); err != nil {
		return err
	}

	hub := newReloadHub()
	last, _ := snapshotOutput(m.OutDir())

	// A failed initial build is recoverable: the dev handler can serve a
	// status page with the reload client until a successful build appears.
	if err := runBuild(devCtx, m); err != nil {
		printer.Error("%v", err)
		hub.publish("build-error", err.Error(), nil)
	} else {
		last, _ = snapshotOutput(m.OutDir())
		hub.publish("ready", "", nil)
	}

	if devCtx.Err() != nil {
		return nil
	}
	addr := net.JoinHostPort(host, fmt.Sprint(port))
	server := &http.Server{
		Addr: addr, Handler: devHandler(m, hub, reload),
		ReadHeaderTimeout: 5 * time.Second,
		BaseContext:       func(net.Listener) context.Context { return devCtx },
	}
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		return fmt.Errorf("cannot listen on %s: %w", addr, err)
	}
	defer listener.Close()
	serveDone := make(chan error, 1)
	go func() {
		err := server.Serve(listener)
		serveDone <- err
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			cancel()
		}
	}()

	printer.Blank()
	printer.Success("serving %s", ui.Accent(fmt.Sprintf("http://%s/", listener.Addr())))
	printer.Note("watching for changes — ctrl-c to stop")
	printer.Blank()

	watchErr := watchLoop(devCtx, watcher, m, func() {
		started := time.Now()
		if err := runBuild(devCtx, m); err != nil {
			if devCtx.Err() == nil {
				printer.Error("%v", err)
				hub.publish("build-error", err.Error(), nil)
			}
			return
		}
		if devCtx.Err() != nil {
			return
		}
		printer.Success("rebuilt in %s", time.Since(started).Round(time.Millisecond))
		next, err := snapshotOutput(m.OutDir())
		if err != nil {
			next = nil
		}
		kind, paths := classifyOutputChange(last, next)
		last = next
		hub.publish(kind, "", paths)
	})

	// Cancel SSE request contexts before Shutdown, which otherwise waits on
	// long-lived EventSource connections until its timeout.
	cancel()
	shutdownCtx, stopShutdown := context.WithTimeout(context.Background(), 5*time.Second)
	defer stopShutdown()
	if err := server.Shutdown(shutdownCtx); err != nil {
		_ = server.Close()
	}
	serveErr := <-serveDone
	if serveErr != nil && !errors.Is(serveErr, http.ErrServerClosed) {
		return serveErr
	}
	return watchErr
}

// An output comparison, rather than source file extensions, decides whether
// CSS-only hot replacement is safe. Go/Tailwind builds can write both CSS and
// HTML, so a .css save alone is not enough evidence.
type outputSnapshot map[string][sha256.Size]byte

func snapshotOutput(root string) (outputSnapshot, error) {
	out := make(outputSnapshot)
	if _, err := os.Stat(root); os.IsNotExist(err) {
		return out, nil
	}
	err := filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		if !d.Type().IsRegular() {
			return fmt.Errorf("cannot snapshot non-regular output %s", path)
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		f, err := os.Open(path)
		if err != nil {
			return err
		}
		hash := sha256.New()
		_, err = io.Copy(hash, f)
		closeErr := f.Close()
		if err != nil {
			return err
		}
		if closeErr != nil {
			return closeErr
		}
		var sum [sha256.Size]byte
		copy(sum[:], hash.Sum(nil))
		out["/"+filepath.ToSlash(rel)] = sum
		return nil
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func classifyOutputChange(before, after outputSnapshot) (string, []string) {
	if before == nil || after == nil || len(before) != len(after) {
		return "reload", nil
	}
	var css []string
	for path, sum := range after {
		old, existed := before[path]
		if !existed {
			return "reload", nil
		}
		if old == sum {
			continue
		}
		if !strings.EqualFold(filepath.Ext(path), ".css") {
			return "reload", nil
		}
		css = append(css, path)
	}
	if len(css) == 0 {
		return "ready", nil
	}
	sort.Strings(css)
	return "css", css
}

// devHandler serves the build output, injecting the live-reload client into
// HTML responses.
func devHandler(m *project.Manifest, hub *reloadHub, reload bool) http.Handler {
	mux := http.NewServeMux()
	if reload {
		mux.HandleFunc("/__react/reload", hub.serve)
	}

	files := staticFiles(m)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if m.Client != "" && m.RSCPath != "" && r.URL.Path == m.RSCPath {
			files.ServeHTTP(w, r)
			return
		}
		path := filepath.Join(m.OutDir(), filepath.FromSlash(strings.TrimPrefix(r.URL.Path, "/")))
		if !pathWithin(m.OutDir(), path) {
			files.ServeHTTP(w, r)
			return
		}
		if info, err := os.Stat(path); err == nil && info.IsDir() {
			path = filepath.Join(path, "index.html")
		}
		htmlRequest := strings.HasSuffix(strings.ToLower(path), ".html") ||
			r.URL.Path == "/" || strings.HasSuffix(r.URL.Path, "/")
		if reload && htmlRequest && (r.Method == http.MethodGet || r.Method == http.MethodHead) {
			status := hub.current()
			body, err := os.ReadFile(path)
			code := http.StatusOK
			if err != nil && status.Kind == "build-error" {
				body = []byte(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Build waiting</title></head><body><h1>Waiting for a successful build</h1></body></html>`)
				code = http.StatusServiceUnavailable
				err = nil
			}
			if err == nil {
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				body = injectReloadClientAt(body, status.Version)
				w.Header().Set("Content-Length", strconv.Itoa(len(body)))
				w.WriteHeader(code)
				if r.Method != http.MethodHead {
					_, _ = w.Write(body)
				}
				return
			}
		}
		files.ServeHTTP(w, r)
	})
	return mux
}

// A CSS-only update replaces same-origin *linked* stylesheets, preserving the
// current document and client component state. If the path is not directly
// linked (e.g. @import) or the replacement fails, a normal reload is safer.
// A build-error event is distinct from EventSource's transport error event.
const reloadClient = `<script>
(function () {
  var seen = __REACT_DEV_VERSION__, missed = false, chain = Promise.resolve();
  var es = new EventSource("/__react/reload?since=" + seen);
  var overlayId = "__react_dev_overlay__";
  function clearError() {
    var old = document.getElementById(overlayId);
    if (old) old.remove();
  }
  function showError(message) {
    clearError();
    var panel = document.createElement("section");
    panel.id = overlayId;
    panel.setAttribute("role", "alert");
    panel.style.cssText = "position:fixed;z-index:2147483647;top:12px;right:12px;width:min(640px,calc(100vw - 24px));max-height:70vh;overflow:auto;background:#221b1b;color:#fff;border:1px solid #ff7777;padding:16px;border-radius:8px;box-sizing:border-box;font:14px/1.4 system-ui;box-shadow:0 6px 24px #0006";
    var title = document.createElement("strong");
    title.textContent = "Build failed — fix and save to retry";
    var pre = document.createElement("pre");
    pre.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;margin:12px 0 0";
    pre.textContent = message;
    panel.append(title, pre);
    (document.body || document.documentElement).appendChild(panel);
  }
  function advance(event) {
    var data = JSON.parse(event.data);
    if (data.version > seen + 1 || data.version < seen) missed = true;
    seen = data.version;
    return data;
  }
  function swap(paths, version) {
    var links = Array.from(document.querySelectorAll('link[rel~="stylesheet"][href]'));
    var targets = paths.map(function (path) {
      return links.filter(function (link) {
        var url = new URL(link.href, location.href);
        return url.origin === location.origin && decodeURIComponent(url.pathname) === path;
      });
    });
    if (targets.some(function (matches) { return matches.length === 0; })) return Promise.reject(new Error("unlinked CSS"));
    return Promise.all(targets.flat().map(function (old) {
      return new Promise(function (resolve, reject) {
        var next = old.cloneNode(false);
        var url = new URL(old.href, location.href);
        url.searchParams.set("__react_css", String(version));
        var timeout = setTimeout(function () { next.remove(); reject(new Error("CSS load timeout")); }, 10000);
        next.addEventListener("load", function () {
          clearTimeout(timeout); old.remove(); resolve();
        }, {once:true});
        next.addEventListener("error", function () {
          clearTimeout(timeout); next.remove(); reject(new Error("CSS load error"));
        }, {once:true});
        next.href = url.href;
        old.parentNode.insertBefore(next, old.nextSibling);
      });
    }));
  }
  es.addEventListener("build-error", function (event) {
    showError(advance(event).message);
  });
  es.addEventListener("ready", function (event) {
    advance(event);
    if (missed) { location.reload(); return; }
    clearError();
  });
  es.addEventListener("reload", function (event) {
    advance(event); location.reload();
  });
  es.addEventListener("css", function (event) {
    var data = advance(event);
    if (missed) { location.reload(); return; }
    clearError();
    chain = chain.then(function () { return swap(data.paths, data.version); }).catch(function () { location.reload(); });
  });
})();
</script>`

func injectReloadClient(html []byte) []byte { return injectReloadClientAt(html, 0) }

func injectReloadClientAt(html []byte, version uint64) []byte {
	s := string(html)
	client := strings.ReplaceAll(reloadClient, "__REACT_DEV_VERSION__", strconv.FormatUint(version, 10))
	if i := strings.LastIndex(strings.ToLower(s), "</body>"); i >= 0 {
		return []byte(s[:i] + client + s[i:])
	}
	return []byte(s + client)
}

type reloadEvent struct {
	Kind    string   `json:"-"`
	Version uint64   `json:"version"`
	Message string   `json:"message,omitempty"`
	Paths   []string `json:"paths,omitempty"`
}

// reloadHub retains the current build outcome and a version, so a later
// connection sees an existing build error and dropped events cause a reload.
type reloadHub struct {
	mu      sync.Mutex
	clients map[chan reloadEvent]struct{}
	last    reloadEvent
}

func newReloadHub() *reloadHub {
	return &reloadHub{clients: make(map[chan reloadEvent]struct{}), last: reloadEvent{Kind: "ready"}}
}

func (h *reloadHub) current() reloadEvent {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.last
}

func writeReloadEvent(w http.ResponseWriter, event reloadEvent) error {
	data, err := json.Marshal(event)
	if err != nil {
		return err
	}
	_, err = fmt.Fprintf(w, "id: %d\nevent: %s\ndata: %s\n\n", event.Version, event.Kind, data)
	return err
}

// serve holds a versioned server-sent events connection open. A reconnect
// cannot reliably replay previous stylesheet diffs, so missed success events
// request a full reload; an active build error is always replayed.
func (h *reloadHub) serve(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no")

	sinceText := r.Header.Get("Last-Event-ID")
	if sinceText == "" {
		sinceText = r.URL.Query().Get("since")
	}
	since, err := strconv.ParseUint(sinceText, 10, 64)
	if err != nil {
		since = 0
	}
	ch := make(chan reloadEvent, 1)
	h.mu.Lock()
	h.clients[ch] = struct{}{}
	initial := h.last
	if initial.Kind != "build-error" {
		initial.Kind = "ready"
		initial.Message = ""
		initial.Paths = nil
		if since != initial.Version {
			initial.Kind = "reload"
		}
	}
	h.mu.Unlock()
	defer func() { h.mu.Lock(); delete(h.clients, ch); h.mu.Unlock() }()
	if err := writeReloadEvent(w, initial); err != nil {
		return
	}
	flusher.Flush()
	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case event := <-ch:
			if err := writeReloadEvent(w, event); err != nil {
				return
			}
			flusher.Flush()
		case <-ticker.C:
			if _, err := fmt.Fprint(w, ": keepalive\n\n"); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}

func (h *reloadHub) publish(kind, message string, paths []string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(message) > 65536 {
		message = message[:65536] + "\n[build output truncated]"
	}
	h.last = reloadEvent{Kind: kind, Version: h.last.Version + 1, Message: message, Paths: append([]string(nil), paths...)}
	for ch := range h.clients {
		select {
		case ch <- h.last:
		default:
			// Keep the newest status. Its sequence makes a missed CSS diff
			// a conservative full reload rather than permanently stale UI.
			select {
			case <-ch:
			default:
			}
			ch <- h.last
		}
	}
}

// watch calls onChange whenever a source file changes, and returns when ctx is
// cancelled.
//
// Changes are debounced. A single save from an editor commonly produces several
// filesystem events — a write, a chmod, an atomic rename — and formatting on
// save can touch a whole package at once. Rebuilding on each would mean several
// redundant builds per keystroke-to-save cycle.
func watch(ctx context.Context, m *project.Manifest, onChange func()) error {
	w, err := fsnotify.NewWatcher()
	if err != nil {
		return err
	}
	defer w.Close()
	if err := addWatchDirs(w, m); err != nil {
		return err
	}
	return watchLoop(ctx, w, m, onChange)
}

func watchLoop(ctx context.Context, w *fsnotify.Watcher, m *project.Manifest, onChange func()) error {
	watched := map[string]bool{}
	refreshWatched := func() {
		for _, path := range w.WatchList() {
			watched[path] = true
		}
	}
	refreshWatched()
	const debounce = 120 * time.Millisecond
	var timer *time.Timer
	var timerC <-chan time.Time
	defer func() {
		if timer != nil {
			timer.Stop()
		}
	}()
	pending, building := false, false
	finished := make(chan struct{}, 1)
	schedule := func() {
		pending = true
		if timer != nil {
			timer.Stop()
		}
		timer = time.NewTimer(debounce)
		timerC = timer.C
	}
	start := func() {
		if ctx.Err() != nil {
			return
		}
		pending = false
		building = true
		go func() { onChange(); finished <- struct{}{} }()
	}

	// Keep consuming filesystem events while a single build runs. Changes
	// during that build are debounced into exactly one subsequent build.
	for {
		select {
		case <-ctx.Done():
			return nil
		case event, ok := <-w.Events:
			if !ok {
				return nil
			}
			dirGone := event.Op&(fsnotify.Remove|fsnotify.Rename) != 0 && watched[event.Name] && watchablePath(m, event.Name)
			if !isSourceChange(m, event) && !dirGone {
				continue
			}
			if dirGone {
				for dir := range watched {
					if pathWithin(event.Name, dir) {
						_ = w.Remove(dir) // already removed by the OS is harmless
						delete(watched, dir)
					}
				}
			}
			if event.Op&fsnotify.Create != 0 {
				if info, err := os.Stat(event.Name); err == nil && info.IsDir() {
					if err := addWatchTree(w, m, event.Name); err != nil && !os.IsNotExist(err) {
						printer.Warn("watch: %v", err)
					}
					refreshWatched()
				}
			}
			schedule()
		case <-timerC:
			timerC = nil
			if !building && pending {
				start()
			}
		case <-finished:
			building = false
			if pending && timerC == nil {
				start()
			}
		case err, ok := <-w.Errors:
			if !ok {
				return nil
			}
			printer.Warn("watch: %v", err)
			// On overflow, some directory creates and writes may have
			// disappeared. Re-register the tree and force one rebuild.
			if errors.Is(err, fsnotify.ErrEventOverflow) {
				if err := addWatchDirs(w, m); err != nil {
					printer.Warn("watch rescan: %v", err)
				}
				refreshWatched()
				schedule()
			}
		}
	}
}

// addWatchDirs registers the project's source directories with the watcher.
func addWatchDirs(w *fsnotify.Watcher, m *project.Manifest) error {
	return addWatchTree(w, m, m.Root())
}

func addWatchTree(w *fsnotify.Watcher, m *project.Manifest, root string) error {
	return filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() {
			return nil
		}
		if !watchablePath(m, path) {
			return filepath.SkipDir
		}
		return w.Add(path)
	})
}

func pathWithin(root, path string) bool {
	rel, err := filepath.Rel(root, path)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

// watchablePath excludes only actual generated/cache paths, not siblings with
// a shared prefix (e.g. dist-content beside dist).
func watchablePath(m *project.Manifest, path string) bool {
	if !pathWithin(m.Root(), path) || pathWithin(m.OutDir(), path) {
		return false
	}
	rel, err := filepath.Rel(m.Root(), path)
	if err != nil {
		return false
	}
	for _, part := range strings.Split(rel, string(filepath.Separator)) {
		switch part {
		case ".git", ".react", "node_modules", "vendor":
			return false
		}
	}
	// The RSC bridge is generated by each build. Its own writes must not
	// schedule another build.
	if m.Client != "" && filepath.Clean(path) == m.Path("app/rsc_gen.go") {
		return false
	}
	return true
}

// isSourceChange filters out the events that should not trigger a rebuild.
func isSourceChange(m *project.Manifest, event fsnotify.Event) bool {
	if event.Op&(fsnotify.Write|fsnotify.Create|fsnotify.Remove|fsnotify.Rename) == 0 {
		return false
	}

	path := event.Name
	if !watchablePath(m, path) {
		return false
	}

	base := filepath.Base(path)
	// Editor scratch files: vim's 4913, Emacs's #file#, and the ~ and .swp
	// families. Rebuilding on these produces builds nobody asked for.
	if strings.HasSuffix(base, "~") || strings.HasPrefix(base, ".#") ||
		strings.HasPrefix(base, "#") || strings.HasSuffix(base, ".swp") ||
		strings.HasSuffix(base, ".swx") || strings.HasPrefix(base, ".goutputstream") {
		return false
	}

	// Directory creation must reach the recursive watcher registration in
	// watch even when the directory name has no source extension.
	if event.Op&fsnotify.Create != 0 {
		if info, err := os.Stat(path); err == nil && info.IsDir() {
			return true
		}
	}
	// Static output copies arbitrary files, not just the common extensions.
	// Likewise client source may import extensionless assets.
	if (m.Static != "" && pathWithin(m.Path(m.Static), path)) ||
		(m.Client != "" && pathWithin(m.Path(m.Client), path)) {
		return true
	}
	switch base {
	case "go.mod", "go.sum", "go.work", "go.work.sum":
		return true
	}
	switch filepath.Ext(base) {
	case ".go", ".css", ".html", ".json", ".js", ".mjs", ".cjs", ".svg", ".png", ".jpg", ".jpeg",
		".webp", ".avif", ".ico", ".woff", ".woff2", ".ttf", ".md", ".txt":
		return true
	}
	return false
}
