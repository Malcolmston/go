package main

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

const maxModuleZipSize = 500 << 20

var semverRE = regexp.MustCompile(`^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$`)
var numericRE = regexp.MustCompile(`^[0-9]+$`)

type version struct {
	text  string
	parts []string
	pre   []string
}

func parseVersion(v string) (version, bool) {
	m := semverRE.FindStringSubmatch(v)
	if m == nil || len(v) > 128 {
		return version{}, false
	}
	var pre []string
	if m[4] != "" {
		pre = strings.Split(m[4], ".")
		for _, p := range pre {
			if numericRE.MatchString(p) && len(p) > 1 && p[0] == '0' {
				return version{}, false
			}
		}
	}
	return version{v, m[1:4], pre}, true
}

// Escape a canonical version using the Go module proxy convention: each
// uppercase ASCII letter becomes '!' followed by its lowercase equivalent.
func escapeVersion(v string) string {
	var out strings.Builder
	for _, c := range v {
		if c >= 'A' && c <= 'Z' {
			out.WriteByte('!')
			out.WriteRune(c + ('a' - 'A'))
		} else {
			out.WriteRune(c)
		}
	}
	return out.String()
}

// Decode only canonical proxy filenames, then validate semantic version grammar
// before any decoded value is used as a storage key.
func parseEscapedVersion(escaped string) (version, bool) {
	if len(escaped) > 256 {
		return version{}, false
	}
	var out strings.Builder
	for i := 0; i < len(escaped); i++ {
		c := escaped[i]
		if c == '!' {
			i++
			if i == len(escaped) || escaped[i] < 'a' || escaped[i] > 'z' {
				return version{}, false
			}
			out.WriteByte(escaped[i] - 'a' + 'A')
		} else {
			if c >= 'A' && c <= 'Z' || c > 127 {
				return version{}, false
			}
			out.WriteByte(c)
		}
	}
	return parseVersion(out.String())
}

func numCompare(a, b string) int {
	if len(a) < len(b) {
		return -1
	}
	if len(a) > len(b) {
		return 1
	}
	return strings.Compare(a, b)
}
func versionCompare(a, b version) int {
	for i := range a.parts {
		if n := numCompare(a.parts[i], b.parts[i]); n != 0 {
			return n
		}
	}
	if len(a.pre) == 0 && len(b.pre) > 0 {
		return 1
	}
	if len(a.pre) > 0 && len(b.pre) == 0 {
		return -1
	}
	for i := 0; i < len(a.pre) && i < len(b.pre); i++ {
		x, y := a.pre[i], b.pre[i]
		xn, yn := numericRE.MatchString(x), numericRE.MatchString(y)
		if xn && yn {
			if n := numCompare(x, y); n != 0 {
				return n
			}
			continue
		}
		if xn && !yn {
			return -1
		}
		if !xn && yn {
			return 1
		}
		if n := strings.Compare(x, y); n != 0 {
			return n
		}
	}
	if len(a.pre) < len(b.pre) {
		return -1
	}
	if len(a.pre) > len(b.pre) {
		return 1
	}
	return 0
}
func (s *server) moduleRepo(module string) (repository, bool) {
	parts := strings.Split(module, "/")
	if len(parts) < 2 || len(parts) > 3 || parts[0] != importDomain {
		return repository{}, false
	}
	r, ok := s.getRepo(parts[1])
	if !ok {
		return r, false
	}
	for _, m := range r.public().Modules {
		if m == module {
			return r, true
		}
	}
	return r, false
}
func correctMajor(module string, v version) bool {
	parts := strings.Split(module, "/")
	if len(parts) == 2 {
		return v.parts[0] == "0" || v.parts[0] == "1"
	}
	return "v"+v.parts[0] == parts[2]
}
func (s *server) moduleDir(module string) string {
	return filepath.Join(s.root, "modules", filepath.FromSlash(module))
}
func (s *server) releaseDir(module, ver string) string {
	return filepath.Join(s.moduleDir(module), escapeVersion(ver))
}
func (s *server) releases(module string) []version {
	dirs, _ := os.ReadDir(s.moduleDir(module))
	result := []version{}
	for _, entry := range dirs {
		if !entry.IsDir() {
			continue
		}
		v, ok := parseEscapedVersion(entry.Name())
		if !ok || !correctMajor(module, v) {
			continue
		}
		complete := true
		for _, ext := range []string{"info", "mod", "zip"} {
			st, err := os.Lstat(filepath.Join(s.releaseDir(module, v.text), "release."+ext))
			if err != nil || !st.Mode().IsRegular() {
				complete = false
			}
		}
		if complete {
			result = append(result, v)
		}
	}
	sort.Slice(result, func(i, j int) bool { return versionCompare(result[i], result[j]) < 0 })
	return result
}
func latestVersion(v []version) (version, bool) {
	if len(v) == 0 {
		return version{}, false
	}
	for i := len(v) - 1; i >= 0; i-- {
		if len(v[i].pre) == 0 {
			return v[i], true
		}
	}
	return v[len(v)-1], true
}
func (s *server) proxy(w http.ResponseWriter, r *http.Request) {
	if !readMethod(w, r) {
		return
	}
	p := strings.TrimPrefix(r.URL.Path, "/go/")
	module, suffix, ok := strings.Cut(p, "/@v/")
	latest := strings.HasSuffix(p, "/@latest")
	if !ok && latest {
		module = strings.TrimSuffix(p, "/@latest")
		ok = true
	}
	if _, known := s.moduleRepo(module); !ok || !known {
		http.NotFound(w, r)
		return
	}
	if latest {
		v, found := latestVersion(s.releases(module))
		if !found {
			http.NotFound(w, r)
			return
		}
		s.serveArtifact(w, r, module, v.text, "info", false)
		return
	}
	if suffix == "list" {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		for _, v := range s.releases(module) {
			fmt.Fprintln(w, v.text)
		}
		return
	}
	i := strings.LastIndex(suffix, ".")
	if i < 0 {
		http.NotFound(w, r)
		return
	}
	ver, ext := suffix[:i], suffix[i+1:]
	v, valid := parseEscapedVersion(ver)
	if !valid || !correctMajor(module, v) || (ext != "info" && ext != "mod" && ext != "zip") {
		http.NotFound(w, r)
		return
	}
	s.serveArtifact(w, r, module, v.text, ext, true)
}
func (s *server) serveArtifact(w http.ResponseWriter, r *http.Request, module, ver, ext string, immutable bool) {
	filename := filepath.Join(s.releaseDir(module, ver), "release."+ext)
	st, err := os.Lstat(filename)
	if err != nil || !st.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	f, err := os.Open(filename)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	if immutable {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	}
	w.Header().Set("Content-Type", map[string]string{"info": "application/json", "mod": "text/plain; charset=utf-8", "zip": "application/zip"}[ext])
	http.ServeContent(w, r, ver+"."+ext, st.ModTime(), f)
}
func boundedCopy(src, dst string, limit int64) error {
	st, err := os.Lstat(src)
	if err != nil {
		return err
	}
	if !st.Mode().IsRegular() || st.Size() > limit {
		return fmt.Errorf("invalid or oversized %s", filepath.Base(src))
	}
	f, err := os.Open(src)
	if err != nil {
		return err
	}
	defer f.Close()
	out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0440)
	if err != nil {
		return err
	}
	defer out.Close()
	n, err := io.Copy(out, io.LimitReader(f, limit+1))
	if err != nil {
		return err
	}
	if n > limit {
		return errors.New("artifact too large")
	}
	return out.Sync()
}
func (s *server) publish(module, ver, artifacts string) error {
	repo, ok := s.moduleRepo(module)
	if !ok {
		return errors.New("module is not in the curated registry")
	}
	v, valid := parseVersion(ver)
	if !valid || !correctMajor(module, v) {
		return errors.New("invalid version for module major path")
	}
	parent := s.moduleDir(module)
	if err := os.MkdirAll(parent, 0750); err != nil {
		return err
	}
	release := s.releaseDir(module, ver)
	lock := filepath.Join(parent, ".publishing-"+escapeVersion(ver))
	if err := os.Mkdir(lock, 0700); err != nil {
		return fmt.Errorf("publish lock: %w", err)
	}
	defer os.Remove(lock)
	if _, err := os.Lstat(release); !errors.Is(err, os.ErrNotExist) {
		return errors.New("release already exists (published versions are immutable)")
	}
	staging, err := os.MkdirTemp(parent, ".staging-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(staging)
	for ext, limit := range map[string]int64{"mod": 16 << 20, "info": 1 << 20, "zip": maxModuleZipSize} {
		if err := boundedCopy(filepath.Join(artifacts, escapeVersion(ver)+"."+ext), filepath.Join(staging, "release."+ext), limit); err != nil {
			return err
		}
	}
	info, err := os.ReadFile(filepath.Join(staging, "release.info"))
	if err != nil {
		return err
	}
	var metadata struct {
		Version string
		Time    time.Time
	}
	if json.Unmarshal(info, &metadata) != nil || metadata.Version != ver || metadata.Time.IsZero() {
		return errors.New("invalid module version metadata")
	}
	mod, err := os.ReadFile(filepath.Join(staging, "release.mod"))
	if err != nil {
		return err
	}
	dir := s.repoDir(repo.Name)
	tag := "refs/tags/" + ver
	out, err := runGit(s.gitCLI, "--git-dir", dir, "rev-parse", "--verify", tag+"^{commit}")
	if err != nil {
		return errors.New("approved Git release tag not found")
	}
	commit := strings.TrimSpace(string(out))
	// A module may live at repository root or in an explicitly registered major directory.
	base := ""
	out, err = runGit(s.gitCLI, "--git-dir", dir, "show", commit+":go.mod")
	if err != nil || !bytes.Equal(mod, out) {
		parts := strings.Split(module, "/")
		if len(parts) != 3 {
			return errors.New("artifact go.mod differs from tagged go.mod")
		}
		base = parts[2] + "/"
		out, err = runGit(s.gitCLI, "--git-dir", dir, "show", commit+":"+base+"go.mod")
		if err != nil || !bytes.Equal(mod, out) {
			return errors.New("artifact go.mod differs from tagged go.mod")
		}
	}
	if err := s.verifyZip(dir, commit, base, module, ver, filepath.Join(staging, "release.zip")); err != nil {
		return err
	}
	if err := verifyGoArtifacts(module, ver, staging); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(staging, "commit"), []byte(commit+"\n"), 0440); err != nil {
		return err
	}
	if err := os.Chmod(staging, 0750); err != nil {
		return err
	}
	// Publish three artifacts as one atomic directory rename. Never overwrite a version.
	return os.Rename(staging, release)
}
func (s *server) verifyZip(dir, commit, base, module, ver, filename string) error {
	z, err := zip.OpenReader(filename)
	if err != nil {
		return err
	}
	defer z.Close()
	if len(z.File) > 20000 {
		return errors.New("too many archive entries")
	}
	prefix := module + "@" + ver + "/"
	var size uint64
	seen := map[string]bool{}
	hasMod := false
	for _, f := range z.File {
		if !strings.HasPrefix(f.Name, prefix) {
			return errors.New("wrong module zip prefix")
		}
		rel := strings.TrimPrefix(f.Name, prefix)
		if rel == "" || path.Clean(rel) != rel || strings.HasPrefix(rel, "/") || strings.Contains(rel, "\\") || rel == ".." || strings.HasPrefix(rel, "../") || !f.Mode().IsRegular() || seen[rel] {
			return errors.New("invalid module archive member")
		}
		seen[rel] = true
		if rel == "go.mod" {
			hasMod = true
		}
		if f.UncompressedSize64 > maxModuleZipSize || size+f.UncompressedSize64 > maxModuleZipSize {
			return errors.New("module archive size limit")
		}
		size += f.UncompressedSize64
		// Use the exact approved commit object. No source is checked out or run.
		gitPath := base + rel
		out, err := runGit(s.gitCLI, "--git-dir", dir, "show", commit+":"+gitPath)
		// Go's canonical zip can inherit a root LICENSE for a nested module.
		if err != nil && base != "" && rel == "LICENSE" {
			out, err = runGit(s.gitCLI, "--git-dir", dir, "show", commit+":LICENSE")
		}
		if err != nil {
			return fmt.Errorf("%s is not in the approved Git tag", rel)
		}
		if uint64(len(out)) != f.UncompressedSize64 {
			return fmt.Errorf("artifact content differs at %s", rel)
		}
		reader, err := f.Open()
		if err != nil {
			return err
		}
		data, err := io.ReadAll(io.LimitReader(reader, int64(f.UncompressedSize64)+1))
		reader.Close()
		if err != nil || !bytes.Equal(data, out) {
			return fmt.Errorf("artifact content differs at %s", rel)
		}
	}
	if !hasMod {
		return errors.New("archive missing go.mod")
	}
	return nil
}
func verifyGoArtifacts(module, ver, staging string) error {
	goBin, err := exec.LookPath(envOr("GO_BIN", "go"))
	if err != nil {
		return errors.New("Go toolchain required for publishing")
	}
	tmp, err := os.MkdirTemp("", "goported-module-validation-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	proxy := filepath.Join(tmp, "proxy")
	verDir := filepath.Join(proxy, filepath.FromSlash(module), "@v")
	if err := os.MkdirAll(verDir, 0700); err != nil {
		return err
	}
	for _, ext := range []string{"info", "mod", "zip"} {
		if err := os.Link(filepath.Join(staging, "release."+ext), filepath.Join(verDir, escapeVersion(ver)+"."+ext)); err != nil {
			limit := int64(maxModuleZipSize)
			if err := boundedCopy(filepath.Join(staging, "release."+ext), filepath.Join(verDir, escapeVersion(ver)+"."+ext), limit); err != nil {
				return err
			}
		}
	}
	// The publisher has already verified files against the approved Git tag.
	// Go checks the archive using a temporary local proxy, without building any submitted code.
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	proxyURL := (&url.URL{Scheme: "file", Path: proxy}).String()
	cmd := exec.CommandContext(ctx, goBin, "mod", "download", "-json", module+"@"+ver)
	cmd.Dir = tmp
	cmd.Env = []string{"PATH=" + os.Getenv("PATH"), "HOME=" + tmp, "GOENV=off", "GOWORK=off", "GOTOOLCHAIN=local", "GOPROXY=" + proxyURL, "GOSUMDB=off", "GONOPROXY=none", "GOMODCACHE=" + filepath.Join(tmp, "modcache"), "GOCACHE=" + filepath.Join(tmp, "cache"), "GO111MODULE=on", "GOFLAGS=-modcacherw"}
	output, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("Go module archive validation failed: %w", err)
	}
	var result struct{ Path, Version, Error, Sum, GoModSum string }
	if json.Unmarshal(output, &result) != nil || result.Error != "" || result.Path != module || result.Version != ver || result.Sum == "" || result.GoModSum == "" {
		return errors.New("Go failed to validate the module artifacts")
	}
	// Confirm the declared module path independently of the download path.
	cmd = exec.CommandContext(ctx, goBin, "mod", "edit", "-json", filepath.Join(staging, "release.mod"))
	cmd.Dir = tmp
	cmd.Env = []string{"PATH=" + os.Getenv("PATH"), "HOME=" + tmp, "GOENV=off", "GOWORK=off", "GOTOOLCHAIN=local", "GOPROXY=off", "GOCACHE=" + filepath.Join(tmp, "cache")}
	output, err = cmd.CombinedOutput()
	var parsed struct{ Module *struct{ Path string } }
	if err != nil || json.Unmarshal(output, &parsed) != nil || parsed.Module == nil || parsed.Module.Path != module {
		return errors.New("go.mod declares a different module")
	}
	return nil
}
