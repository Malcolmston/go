package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"io"
	"log"
	"net/http"
	"net/http/cgi"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

const (
	importDomain = "goported.com"
	gitOrigin    = "https://git.goported.com"
	maxGitBody   = 16 << 20
	proposalHook = `#!/bin/sh
# Installed and managed by the GoPorted operator, never repository content.
while read -r old new ref; do
  case "$ref" in
    refs/heads/proposals/*) ;;
    *) echo "Only proposal branches may be pushed over HTTP." >&2; exit 1 ;;
  esac
done
`
)

var repoNameRE = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,62}$`)
var gitPathRE = regexp.MustCompile(`^/([a-z0-9][a-z0-9_-]{0,62})\.git/(info/refs|git-upload-pack|git-receive-pack)$`)
var majorPathRE = regexp.MustCompile(`^v([2-9]|[1-9][0-9]+)$`)
var vanityPathRE = regexp.MustCompile(`^[A-Za-z0-9._/-]+$`)

type repository struct {
	Name             string   `json:"name"`
	Description      string   `json:"description,omitempty"`
	MajorPaths       []string `json:"majorPaths,omitempty"`
	WriteTokenSHA256 string   `json:"writeTokenSHA256,omitempty"`
}
type publicRepo struct {
	Name        string   `json:"name"`
	Description string   `json:"description,omitempty"`
	Module      string   `json:"module"`
	Modules     []string `json:"modules"`
	GitURL      string   `json:"gitUrl"`
}

func (r repository) public() publicRepo {
	mod := importDomain + "/" + r.Name
	modules := []string{mod}
	for _, major := range r.MajorPaths {
		modules = append(modules, mod+"/"+major)
	}
	return publicRepo{r.Name, r.Description, mod, modules, gitOrigin + "/" + r.Name + ".git"}
}

type registry struct {
	Repositories []repository `json:"repositories"`
}

func loadRegistry(path string) (map[string]repository, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	decoder := json.NewDecoder(io.LimitReader(f, 1<<20))
	decoder.DisallowUnknownFields()
	var registry registry
	if err = decoder.Decode(&registry); err != nil {
		return nil, err
	}
	var trailing any
	if decoder.Decode(&trailing) != io.EOF {
		return nil, errors.New("trailing registry data")
	}
	out := map[string]repository{}
	for _, r := range registry.Repositories {
		if !repoNameRE.MatchString(r.Name) || len(r.Description) > 1024 {
			return nil, fmt.Errorf("invalid repository %q", r.Name)
		}
		if _, exists := out[r.Name]; exists {
			return nil, fmt.Errorf("duplicate repository %q", r.Name)
		}
		if r.WriteTokenSHA256 != "" {
			digest, err := hex.DecodeString(r.WriteTokenSHA256)
			if err != nil || len(digest) != sha256.Size {
				return nil, fmt.Errorf("invalid token digest for %q", r.Name)
			}
		}
		seen := map[string]bool{}
		for _, major := range r.MajorPaths {
			if !majorPathRE.MatchString(major) || seen[major] {
				return nil, fmt.Errorf("invalid major path %q", major)
			}
			seen[major] = true
		}
		out[r.Name] = r
	}
	return out, nil
}

type server struct {
	root       string
	registry   map[string]repository
	gitBackend string
	gitCLI     string
	slots      chan struct{}
}

func (s *server) repoDir(name string) string { return filepath.Join(s.root, "repos", name+".git") }
func (s *server) getRepo(name string) (repository, bool) {
	r, ok := s.registry[name]
	if !ok {
		return r, false
	}
	fi, err := os.Lstat(s.repoDir(name))
	if err != nil || !fi.IsDir() {
		return r, false
	}
	return r, true
}
func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Cache-Control", "no-store")
	switch {
	case r.URL.Path == "/health":
		if !readMethod(w, r) {
			return
		}
		writeJSON(w, map[string]any{"status": "ok", "service": "goported-git"})
		return
	case r.URL.Path == "/v1/repositories" || strings.HasPrefix(r.URL.Path, "/v1/repositories/"):
		s.metadata(w, r)
		return
	case strings.HasPrefix(r.URL.Path, "/go/"):
		s.proxy(w, r)
		return
	case gitPathRE.MatchString(r.URL.Path):
		s.smartGit(w, r)
		return
	case r.URL.Path == "/":
		if !readMethod(w, r) {
			return
		}
		writeJSON(w, map[string]any{"service": "GoPorted Git", "repositories": "/v1/repositories", "goProxy": gitOrigin + "/go"})
		return
	case r.URL.Query().Get("go-get") == "1":
		s.vanity(w, r)
		return
	default:
		http.NotFound(w, r)
	}
}
func readMethod(w http.ResponseWriter, r *http.Request) bool {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", 405)
		return false
	}
	return true
}
func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}
func (s *server) metadata(w http.ResponseWriter, r *http.Request) {
	if !readMethod(w, r) {
		return
	}
	if r.URL.Path == "/v1/repositories" {
		list := []publicRepo{}
		for name := range s.registry {
			if repo, ok := s.getRepo(name); ok {
				list = append(list, repo.public())
			}
		}
		sort.Slice(list, func(i, j int) bool { return list[i].Name < list[j].Name })
		writeJSON(w, map[string]any{"repositories": list})
		return
	}
	name := strings.TrimPrefix(r.URL.Path, "/v1/repositories/")
	if repo, ok := s.getRepo(name); ok {
		writeJSON(w, repo.public())
		return
	}
	http.NotFound(w, r)
}

var vanityTemplate = template.Must(template.New("vanity").Parse(`<!doctype html><html><head><meta charset="utf-8"><meta name="go-import" content="{{.Module}} git {{.GitURL}}"><title>{{.Module}}</title></head><body><a href="{{.GitURL}}">{{.Module}}</a></body></html>`))

func (s *server) vanity(w http.ResponseWriter, r *http.Request) {
	if !readMethod(w, r) {
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/")
	if !vanityPathRE.MatchString(path) || strings.Contains(path, "//") {
		http.NotFound(w, r)
		return
	}
	parts := strings.Split(strings.TrimSuffix(path, "/"), "/")
	for _, p := range parts {
		if p == "." || p == ".." {
			http.NotFound(w, r)
			return
		}
	}
	repo, ok := s.getRepo(parts[0])
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_ = vanityTemplate.Execute(w, repo.public())
}
func (s *server) authenticate(r *http.Request, repo repository) bool {
	user, token, ok := r.BasicAuth()
	known, err := hex.DecodeString(repo.WriteTokenSHA256)
	if !ok || err != nil || len(known) != sha256.Size || user != "git" || len(token) > 4096 {
		return false
	}
	digest := sha256.Sum256([]byte(token))
	return subtle.ConstantTimeCompare(digest[:], known) == 1
}
func (s *server) checkPushSafety(name string) bool {
	dir := s.repoDir(name)
	hook := filepath.Join(dir, "hooks", "pre-receive")
	st, err := os.Lstat(hook)
	if err != nil || !st.Mode().IsRegular() || st.Mode().Perm()&0100 == 0 {
		return false
	}
	b, err := os.ReadFile(hook)
	if err != nil || string(b) != proposalHook {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	// The configured repository must not redirect hooks elsewhere.
	cmd := exec.CommandContext(ctx, s.gitCLI, "--git-dir", dir, "config", "--get", "core.hooksPath")
	cmd.Env = gitEnv()
	_, err = cmd.Output()
	var exit *exec.ExitError
	return errors.As(err, &exit) && exit.ExitCode() == 1
}
func (s *server) smartGit(w http.ResponseWriter, r *http.Request) {
	m := gitPathRE.FindStringSubmatch(r.URL.Path)
	repo, ok := s.getRepo(m[1])
	if !ok {
		http.NotFound(w, r)
		return
	}
	operation := m[2]
	service := operation
	if operation == "info/refs" {
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", "GET")
			http.Error(w, "method not allowed", 405)
			return
		}
		if len(r.URL.Query()) != 1 || len(r.URL.Query()["service"]) != 1 {
			http.Error(w, "invalid service", 400)
			return
		}
		service = r.URL.Query().Get("service")
	} else if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		http.Error(w, "method not allowed", 405)
		return
	} else if r.URL.RawQuery != "" || r.Header.Get("Content-Type") != "application/x-"+service+"-request" {
		http.Error(w, "invalid Git request", 400)
		return
	}
	if service != "git-upload-pack" && service != "git-receive-pack" {
		http.NotFound(w, r)
		return
	}
	user := ""
	if service == "git-receive-pack" {
		if !s.authenticate(r, repo) {
			w.Header().Set("WWW-Authenticate", `Basic realm="GoPorted Git"`)
			http.Error(w, "maintainer token required", 401)
			return
		}
		if !s.checkPushSafety(repo.Name) {
			http.Error(w, "proposal pushes unavailable", 503)
			return
		}
		user = "goported-proposal"
	}
	select {
	case s.slots <- struct{}{}:
		defer func() { <-s.slots }()
	default:
		w.Header().Set("Retry-After", "5")
		http.Error(w, "Git service busy", 503)
		return
	}
	req := r.Clone(r.Context())
	req.Header = r.Header.Clone()
	req.Header.Del("Authorization")
	req.Header.Del("Cookie")
	// CGI needs a known body length, even for a chunked smart-HTTP request.
	if req.Method == http.MethodPost {
		if r.ContentLength > maxGitBody {
			http.Error(w, "Git request too large", 413)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxGitBody))
		if err != nil {
			http.Error(w, "Git request too large or unreadable", 413)
			return
		}
		req.Body = io.NopCloser(bytes.NewReader(body))
		req.ContentLength = int64(len(body))
		req.TransferEncoding = nil
	}
	env := []string{"GIT_PROJECT_ROOT=" + filepath.Join(s.root, "repos"), "GIT_HTTP_EXPORT_ALL=1",
		"GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL=/dev/null", "HOME=" + s.root,
		"GIT_CONFIG_COUNT=2", "GIT_CONFIG_KEY_0=receive.denyNonFastForwards", "GIT_CONFIG_VALUE_0=true",
		"GIT_CONFIG_KEY_1=receive.denyDeletes", "GIT_CONFIG_VALUE_1=true"}
	if user != "" {
		env = append(env, "REMOTE_USER="+user)
	}
	(&cgi.Handler{Path: s.gitBackend, Root: "", Dir: s.root, Env: env, Stderr: io.Discard}).ServeHTTP(w, req)
}
func gitEnv() []string {
	return []string{"PATH=" + os.Getenv("PATH"), "GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL=/dev/null", "LANG=C", "GIT_TERMINAL_PROMPT=0"}
}
func runGit(path string, args ...string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, path, args...)
	cmd.Env = gitEnv()
	return cmd.CombinedOutput()
}
func (s *server) initRepo(name string) error {
	if _, ok := s.registry[name]; !ok {
		return errors.New("repository is not registered")
	}
	if err := os.MkdirAll(filepath.Join(s.root, "repos"), 0750); err != nil {
		return err
	}
	dir := s.repoDir(name)
	if err := os.Mkdir(dir, 0750); err != nil {
		return err
	}
	// A failed initialization must not appear as a provisioned repository.
	success := false
	defer func() {
		if !success {
			_ = os.RemoveAll(dir)
		}
	}()
	if out, err := runGit(s.gitCLI, "init", "--bare", "--initial-branch=main", dir); err != nil {
		return fmt.Errorf("git init: %w: %s", err, out)
	}
	for key, val := range map[string]string{"receive.denyNonFastForwards": "true", "receive.denyDeletes": "true", "receive.fsckObjects": "true", "transfer.fsckObjects": "true", "http.receivepack": "true"} {
		if out, err := runGit(s.gitCLI, "--git-dir", dir, "config", key, val); err != nil {
			return fmt.Errorf("git config: %w: %s", err, out)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "hooks", "pre-receive"), []byte(proposalHook), 0750); err != nil {
		return err
	}
	success = true
	return nil
}
func envOr(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
func main() {
	root, err := filepath.Abs(envOr("GIT_DATA_DIR", "./data"))
	if err != nil {
		log.Fatal(err)
	}
	config := envOr("GIT_REGISTRY_FILE", filepath.Join(root, "registry.json"))
	repos, err := loadRegistry(config)
	if err != nil {
		log.Fatal(err)
	}
	git, err := exec.LookPath(envOr("GIT_BIN", "git"))
	if err != nil {
		log.Fatal(err)
	}
	s := &server{root: root, registry: repos, gitCLI: git, slots: make(chan struct{}, 4)}
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "init-repo":
			if len(os.Args) != 3 {
				log.Fatal("usage: git-host init-repo NAME")
			}
			if err := s.initRepo(os.Args[2]); err != nil {
				log.Fatal(err)
			}
			return
		case "publish":
			if len(os.Args) != 5 {
				log.Fatal("usage: git-host publish MODULE VERSION ARTIFACT_DIRECTORY")
			}
			if err := s.publish(os.Args[2], os.Args[3], os.Args[4]); err != nil {
				log.Fatal(err)
			}
			return
		default:
			log.Fatal("unknown command")
		}
	}
	if backend := os.Getenv("GIT_HTTP_BACKEND"); backend != "" {
		s.gitBackend, err = filepath.Abs(backend)
	} else {
		var output []byte
		output, err = runGit(git, "--exec-path")
		s.gitBackend = filepath.Join(strings.TrimSpace(string(output)), "git-http-backend")
	}
	if err != nil {
		log.Fatal(err)
	}
	if info, e := os.Stat(s.gitBackend); e != nil || !info.Mode().IsRegular() || info.Mode().Perm()&0100 == 0 {
		log.Fatal("git-http-backend not executable")
	}
	address := envOr("GIT_LISTEN", "127.0.0.1:8080")
	h := &http.Server{Addr: address, Handler: s, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 60 * time.Second, WriteTimeout: 120 * time.Second, IdleTimeout: 45 * time.Second, MaxHeaderBytes: 32 << 10}
	log.Printf("Git host listening on %s", address)
	log.Fatal(h.ListenAndServe())
}
