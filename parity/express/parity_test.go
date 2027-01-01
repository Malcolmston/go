// Package parity drives the upstream (Node/express) runner and the Go
// (github.com/malcolmston/express) runner over an identical set of cases and
// compares their answers. See ../HARNESS.md.
package parity

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"
)

const caseTimeout = 20 * time.Second

// ---------------------------------------------------------------------------
// case files
// ---------------------------------------------------------------------------

type caseSpec struct {
	ID         string            `json:"id"`
	Fn         string            `json:"fn"`
	Args       []json.RawMessage `json:"args"`
	UpstreamFn string            `json:"upstreamFn"`
	GoFn       string            `json:"goFn"`
	Note       string            `json:"note"`
	Deviation  string            `json:"deviation"`

	group string
}

type caseFile struct {
	Group    string     `json:"group"`
	Upstream string     `json:"upstream"`
	Note     string     `json:"note"`
	Cases    []caseSpec `json:"cases"`
}

func loadCases(t *testing.T) (cases []caseSpec, upstream string) {
	t.Helper()
	files, err := filepath.Glob(filepath.Join("cases", "*.json"))
	if err != nil {
		t.Fatalf("glob cases: %v", err)
	}
	sort.Strings(files)
	if len(files) == 0 {
		t.Fatal("no case files in cases/")
	}
	seen := map[string]string{}
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatalf("read %s: %v", f, err)
		}
		var cf caseFile
		if err := json.Unmarshal(b, &cf); err != nil {
			t.Fatalf("parse %s: %v", f, err)
		}
		if upstream == "" {
			upstream = cf.Upstream
		} else if cf.Upstream != upstream {
			t.Fatalf("%s pins upstream %q but another file pins %q", f, cf.Upstream, upstream)
		}
		for _, c := range cf.Cases {
			if prev, dup := seen[c.ID]; dup {
				t.Fatalf("duplicate case id %q (in %s and %s)", c.ID, prev, f)
			}
			seen[c.ID] = f
			c.group = cf.Group
			cases = append(cases, c)
		}
	}
	return cases, upstream
}

// ---------------------------------------------------------------------------
// runners
// ---------------------------------------------------------------------------

type reply struct {
	ID    string          `json:"id"`
	OK    bool            `json:"ok"`
	Value json.RawMessage `json:"value"`
	Error string          `json:"error"`
}

type runner struct {
	name    string
	cmd     *exec.Cmd
	stdin   io.WriteCloser
	lines   chan string
	readErr chan error
}

func startRunner(t *testing.T, name string, cmd *exec.Cmd) *runner {
	t.Helper()
	stdin, err := cmd.StdinPipe()
	if err != nil {
		t.Fatalf("%s: stdin pipe: %v", name, err)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatalf("%s: stdout pipe: %v", name, err)
	}
	cmd.Stderr = &prefixWriter{prefix: name + ": "}
	if err := cmd.Start(); err != nil {
		t.Fatalf("%s: start: %v", name, err)
	}
	r := &runner{name: name, cmd: cmd, stdin: stdin, lines: make(chan string, 8), readErr: make(chan error, 1)}
	go func() {
		sc := bufio.NewScanner(stdout)
		sc.Buffer(make([]byte, 0, 64*1024), 16*1024*1024)
		for sc.Scan() {
			r.lines <- sc.Text()
		}
		r.readErr <- sc.Err()
		close(r.lines)
	}()
	t.Cleanup(func() {
		_ = stdin.Close()
		done := make(chan struct{})
		go func() { _ = cmd.Wait(); close(done) }()
		select {
		case <-done:
		case <-time.After(5 * time.Second):
			_ = cmd.Process.Kill()
		}
	})
	return r
}

func (r *runner) ask(c caseSpec) (*reply, error) {
	line, err := json.Marshal(map[string]any{"id": c.ID, "fn": c.Fn, "args": c.Args})
	if err != nil {
		return nil, err
	}
	if _, err := r.stdin.Write(append(line, '\n')); err != nil {
		return nil, fmt.Errorf("%s: write: %w", r.name, err)
	}
	select {
	case l, ok := <-r.lines:
		if !ok {
			return nil, fmt.Errorf("%s: runner exited before answering %s", r.name, c.ID)
		}
		var rep reply
		if err := json.Unmarshal([]byte(l), &rep); err != nil {
			return nil, fmt.Errorf("%s: bad reply %q: %w", r.name, l, err)
		}
		if rep.ID != c.ID {
			return nil, fmt.Errorf("%s: reply out of order: want %s got %s", r.name, c.ID, rep.ID)
		}
		return &rep, nil
	case <-time.After(caseTimeout):
		return nil, fmt.Errorf("%s: timeout after %s waiting for %s", r.name, caseTimeout, c.ID)
	}
}

type prefixWriter struct{ prefix string }

func (w *prefixWriter) Write(p []byte) (int, error) {
	for _, l := range strings.Split(strings.TrimRight(string(p), "\n"), "\n") {
		if l != "" {
			fmt.Fprintln(os.Stderr, w.prefix+l)
		}
	}
	return len(p), nil
}

// ---------------------------------------------------------------------------
// comparison
// ---------------------------------------------------------------------------

// decode turns a raw JSON value into the generic form used for comparison, so
// that ints and floats (1 vs 1.0) compare equal — encoding/json makes every
// number a float64.
func decode(raw json.RawMessage) any {
	if len(raw) == 0 {
		return nil
	}
	var v any
	if err := json.Unmarshal(raw, &v); err != nil {
		return string(raw)
	}
	return v
}

func pretty(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return fmt.Sprint(v)
	}
	return string(b)
}

// ---------------------------------------------------------------------------
// score
// ---------------------------------------------------------------------------

type score struct {
	Library    string         `json:"library"`
	Upstream   string         `json:"upstream"`
	GoModule   string         `json:"goModule"`
	GoVersion  string         `json:"goVersion"`
	Generated  string         `json:"generatedBy"`
	Total      int            `json:"total"`
	Match      int            `json:"match"`
	Mismatch   int            `json:"mismatch"`
	Deviations int            `json:"deviations"`
	Errors     int            `json:"harnessErrors,omitempty"`
	Percent    float64        `json:"parityPercent"`
	Groups     map[string]*gp `json:"groups"`
	Failing    []string       `json:"failingCases"`
}

type gp struct {
	Total    int `json:"total"`
	Match    int `json:"match"`
	Mismatch   int `json:"mismatch"`
	Deviations int `json:"deviations"`
	Errors     int `json:"harnessErrors,omitempty"`
}

func goModuleVersion(t *testing.T) string {
	t.Helper()
	cmd := exec.Command("go", "list", "-m", "github.com/malcolmston/express")
	cmd.Env = append(os.Environ(), "GOWORK=off", "GOFLAGS=-mod=mod")
	out, err := cmd.Output()
	if err != nil {
		return "unknown"
	}
	return strings.TrimSpace(string(out))
}

// ---------------------------------------------------------------------------
// the harness
// ---------------------------------------------------------------------------

func TestParity(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not found in PATH; skipping express parity (Go-only checkout)")
	}
	if _, err := os.Stat(filepath.Join("node", "node_modules", "express", "package.json")); err != nil {
		t.Skip("upstream express not installed; run `npm install` in parity/express/node")
	}

	fixtures, err := filepath.Abs("fixtures")
	if err != nil {
		t.Fatalf("abs fixtures: %v", err)
	}

	// Build the Go runner once.
	bin := filepath.Join(t.TempDir(), "gorunner")
	build := exec.Command("go", "build", "-o", bin, "./go")
	build.Env = append(os.Environ(), "GOWORK=off")
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build go runner: %v\n%s", err, out)
	}

	cases, upstream := loadCases(t)

	env := append(os.Environ(), "PARITY_FIXTURES="+fixtures)

	upCmd := exec.Command(node, filepath.Join("node", "run.js"))
	upCmd.Env = env
	up := startRunner(t, "node", upCmd)

	goCmd := exec.Command(bin)
	goCmd.Env = append(env, "GOWORK=off")
	gorun := startRunner(t, "go", goCmd)

	sc := &score{
		Library:   "express",
		Upstream:  upstream,
		GoModule:  goModuleVersion(t),
		GoVersion: strings.TrimSpace(runOut("go", "version")),
		Generated: "go test ./parity/express/",
		Groups:    map[string]*gp{},
	}

	for _, c := range cases {
		// Runners are stateful subprocesses shared by every subtest, so cases
		// must stay sequential: no t.Parallel here.
		upRep, upErr := up.ask(c)
		goRep, goErr := gorun.ask(c)

		g := sc.Groups[c.group]
		if g == nil {
			g = &gp{}
			sc.Groups[c.group] = g
		}
		sc.Total++
		g.Total++

		ok, deviation, transportError := false, false, false
		t.Run(c.ID, func(t *testing.T) {
			if upErr != nil {
				transportError = true
				t.Fatalf("upstream runner failure: %v", upErr)
			}
			if goErr != nil {
				transportError = true
				t.Fatalf("go runner failure: %v", goErr)
			}
			if upRep.OK == goRep.OK {
				ok = !upRep.OK || reflect.DeepEqual(decode(upRep.Value), decode(goRep.Value))
			}
			if c.Deviation != "" {
				deviation = true
				if ok {
					t.Errorf("declared deviation now agrees; review marker: %s", c.Deviation)
					return
				}
				t.Logf("documented deviation: %s", c.Deviation)
				return
			}
			if upRep.OK != goRep.OK {
				t.Errorf("ok mismatch: upstream ok=%v (%s), go ok=%v (%s)",
					upRep.OK, upRep.Error, goRep.OK, goRep.Error)
			} else if !ok {
				t.Errorf("value mismatch\n  upstream: %s\n        go: %s", pretty(decode(upRep.Value)), pretty(decode(goRep.Value)))
			}
		})

		switch {
		case transportError:
			sc.Errors++
			g.Errors++
			sc.Failing = append(sc.Failing, c.ID)
		case deviation:
			sc.Deviations++
			g.Deviations++
		case ok:
			sc.Match++
			g.Match++
		default:
			sc.Mismatch++
			g.Mismatch++
			sc.Failing = append(sc.Failing, c.ID)
		}
	}

	if compared := sc.Match + sc.Mismatch; compared > 0 {
		sc.Percent = float64(sc.Match) * 100 / float64(compared)
	}
	b, err := json.MarshalIndent(sc, "", "  ")
	if err != nil {
		t.Fatalf("marshal score: %v", err)
	}
	if err := os.WriteFile("parity.json", append(b, '\n'), 0o644); err != nil {
		t.Fatalf("write parity.json: %v", err)
	}
	t.Logf("express parity: %d/%d cases match (%.1f%%), %d mismatches, %d declared deviations",
		sc.Match, sc.Total, sc.Percent, sc.Mismatch, sc.Deviations)
}

func runOut(name string, args ...string) string {
	cmd := exec.Command(name, args...)
	cmd.Env = append(os.Environ(), "GOWORK=off")
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	return string(out)
}
