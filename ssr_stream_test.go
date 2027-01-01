package react

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func streamAwait(t *testing.T, ch <-chan struct{}) {
	t.Helper()
	select {
	case <-ch:
	case <-time.After(3 * time.Second):
		t.Fatal("SSR stream did not settle")
	}
}

func streamFixtures(counter *atomic.Int64) map[string]func() Node {
	lazyNode := func() Node {
		a := Go(func() (string, error) { time.Sleep(10 * time.Millisecond); return "ready", nil })
		return CreateElement(Component(func(Props) Node { return H("b", nil, Use(a)) }), nil)
	}
	return map[string]func() Node{
		"basic":         func() Node { return H("div", nil, H("span", nil, "<&"), H("b", nil, "!")) },
		"text":          func() Node { return H("div", nil, "a", "b", 2) },
		"rootText":      func() Node { return "plain" },
		"rootPair":      func() Node { return Frag("a", "b") },
		"empty":         func() Node { return nil },
		"completed":     func() Node { return H("main", nil, Suspense("loading", H("b", nil, "ready"))) },
		"emptyBoundary": func() Node { return Suspense("loading", nil) },
		"delayed":       func() Node { return H("main", nil, Suspense("wait", lazyNode())) },
		"nested":        func() Node { return H("div", nil, "before", Suspense("wait", "x", Suspense("wait2", "y")), "after") },
		"directAsync":   lazyNode,
		"memoAsync": func() Node {
			child := lazyNode()
			return CreateElement(Memo(Component(func(Props) Node { return Suspense("wait", child) })), nil)
		},
		"document": func() Node {
			return H("html", nil, H("head", nil, H("title", nil, "T")), H("body", nil, H("p", nil, "B")))
		},
		"hoist": func() Node { return H("div", nil, H("title", nil, "Title"), H("p", nil, "body")) },
		"effects": func() Node {
			return CreateElement(Component(func(Props) Node {
				UseEffectFn(func() { counter.Add(1) }, nil)
				UseLayoutEffectFn(func() { counter.Add(1) }, nil)
				return H("p", nil, "rendered")
			}), nil)
		},
		"renderUpdate": func() Node {
			return CreateElement(Component(func(Props) Node {
				n, setN := UseState(0)
				if n == 0 {
					setN(1)
				}
				return H("b", nil, n)
			}), nil)
		},
	}
}

var streamWant = map[string]string{
	"basic":         "<div><span>&lt;&amp;</span><b>!</b></div>",
	"text":          "<div>a<!-- -->b<!-- -->2</div>",
	"rootText":      "plain",
	"rootPair":      "a<!-- -->b",
	"empty":         "",
	"completed":     "<main><!--$--><b>ready</b><!--/$--></main>",
	"emptyBoundary": "<!--$--><!--/$-->",
	"delayed":       "<main><!--$--><b>ready</b><!--/$--></main>",
	"nested":        "<div>before<!--$-->x<!--$-->y<!--/$--><!--/$-->after</div>",
	"directAsync":   "<b>ready</b>",
	"memoAsync":     "<!--$--><b>ready</b><!--/$-->",
	"document":      "<!DOCTYPE html><html><head><title>T</title></head><body><p>B</p></body></html>",
	"hoist":         "<title>Title</title><div><p>body</p></div>",
	"effects":       "<p>rendered</p>",
	"renderUpdate":  "<b>1</b>",
}

func streamOutput(t *testing.T, node Node, pipe bool) string {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if pipe {
		s := RenderToPipeableStream(ctx, node)
		defer s.Close()
		if err := s.WaitReady(); err != nil {
			t.Fatal(err)
		}
		var b strings.Builder
		if err := s.Pipe(&b); err != nil {
			t.Fatal(err)
		}
		streamAwait(t, s.Done())
		if err := s.Err(); err != nil {
			t.Fatal(err)
		}
		return b.String()
	}
	s := RenderToReadableStream(ctx, node)
	defer s.Close()
	if err := s.WaitReady(); err != nil {
		t.Fatal(err)
	}
	data, err := io.ReadAll(s)
	if err != nil {
		t.Fatal(err)
	}
	streamAwait(t, s.Done())
	if err := s.Err(); err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestSSRAllReadyStreams(t *testing.T) {
	var effects atomic.Int64
	for name, makeNode := range streamFixtures(&effects) {
		t.Run(name, func(t *testing.T) {
			for _, pipe := range []bool{false, true} {
				if got := streamOutput(t, makeNode(), pipe); got != streamWant[name] {
					t.Fatalf("pipe=%v got %q want %q", pipe, got, streamWant[name])
				}
			}
		})
	}
	if effects.Load() != 0 {
		t.Fatal("effects ran during server render")
	}
}

func TestSSRStreamBackpressureAbortAndContext(t *testing.T) {
	t.Run("suspense waits without emitting fallback", func(t *testing.T) {
		gate, entered := make(chan struct{}), make(chan struct{})
		var once sync.Once
		a := Go(func() (string, error) { <-gate; return "resolved", nil })
		node := Suspense("loading", CreateElement(Component(func(Props) Node {
			once.Do(func() { close(entered) })
			return H("b", nil, Use(a))
		}), nil))
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		s := RenderToReadableStream(ctx, node)
		defer s.Close()
		streamAwait(t, entered)
		select {
		case <-s.AllReady():
			t.Fatal("ready before resource resolves")
		default:
		}
		close(gate)
		if err := s.WaitReady(); err != nil {
			t.Fatal(err)
		}
		data, err := io.ReadAll(s)
		if err != nil || string(data) != "<!--$--><b>resolved</b><!--/$-->" {
			t.Fatalf("all-ready output %q, %v", data, err)
		}
		streamAwait(t, s.Done())
	})

	t.Run("unread stream", func(t *testing.T) {
		s := RenderToReadableStream(context.Background(), H("div", nil, strings.Repeat("x", 4096)))
		defer s.Close()
		if err := s.WaitReady(); err != nil {
			t.Fatal(err)
		}
		select {
		case <-s.Done():
			t.Fatal("nonempty producer ignored backpressure")
		default:
		}

		// A blocked writer must not hold the package's global render lock.
		other := make(chan struct{})
		go func() { _, _ = RenderToString(H("p", nil, "another request")); close(other) }()
		streamAwait(t, other)
		p := make([]byte, 2)
		if n, err := s.Read(p); n != 2 || err != nil || string(p) != "<d" {
			t.Fatalf("first read %q, %d, %v", p, n, err)
		}
		if err := s.Close(); err != nil {
			t.Fatal(err)
		}
		streamAwait(t, s.Done())
		if !errors.Is(s.Err(), io.ErrClosedPipe) {
			t.Fatalf("close cause %v", s.Err())
		}
	})
	t.Run("pending resource", func(t *testing.T) {
		gate, entered := make(chan struct{}), make(chan struct{})
		var once sync.Once
		a := Go(func() (string, error) { <-gate; return "ready", nil })
		defer close(gate)
		node := Suspense("loading", CreateElement(Component(func(Props) Node {
			once.Do(func() { close(entered) })
			return H("b", nil, Use(a))
		}), nil))
		s := RenderToPipeableStream(context.Background(), node)
		defer s.Close()
		streamAwait(t, entered)
		select {
		case <-s.AllReady():
			t.Fatal("stream became ready while suspense pending")
		default:
		}
		errAbort := errors.New("request stopped")
		s.Abort(errAbort)
		if err := s.WaitReady(); !errors.Is(err, errAbort) {
			t.Fatalf("readiness cause %v", err)
		}
		if _, err := io.ReadAll(s); !errors.Is(err, errAbort) {
			t.Fatalf("read cause %v", err)
		}
		streamAwait(t, s.Done())
		if !errors.Is(s.Err(), errAbort) {
			t.Fatalf("terminal cause %v", s.Err())
		}
	})
	t.Run("parent cancel", func(t *testing.T) {
		ctx, cancel := context.WithCancelCause(context.Background())
		s := RenderToReadableStream(ctx, H("div", nil, "output"))
		defer s.Close()
		if err := s.WaitReady(); err != nil {
			t.Fatal(err)
		}
		cause := errors.New("disconnect")
		cancel(cause)
		if _, err := io.ReadAll(s); !errors.Is(err, cause) {
			t.Fatalf("read cause %v", err)
		}
		streamAwait(t, s.Done())
		if !errors.Is(s.Err(), cause) {
			t.Fatalf("terminal cause %v", s.Err())
		}
	})
}

type brokenStreamWriter struct{ err error }

func (w brokenStreamWriter) Write([]byte) (int, error) { return 0, w.err }

func TestSSRStreamErrors(t *testing.T) {
	cause := errors.New("fixture broken")
	s := RenderToReadableStream(context.Background(), CreateElement(Component(func(Props) Node { panic(cause) }), nil))
	defer s.Close()
	if err := s.WaitReady(); !errors.Is(err, cause) {
		t.Fatalf("ready error %v", err)
	}
	if _, err := io.ReadAll(s); !errors.Is(err, cause) {
		t.Fatalf("read error %v", err)
	}
	streamAwait(t, s.Done())
	if !errors.Is(s.Err(), cause) {
		t.Fatalf("terminal cause %v", s.Err())
	}
	s2 := RenderToPipeableStream(context.Background(), H("div", nil, H("b", nil, "bytes")))
	defer s2.Close()
	if err := s2.Pipe(brokenStreamWriter{cause}); !errors.Is(err, cause) {
		t.Fatalf("write cause %v", err)
	}
	streamAwait(t, s2.Done())
	if !errors.Is(s2.Err(), cause) {
		t.Fatalf("terminal cause %v", s2.Err())
	}
	s3 := RenderToReadableStream(context.Background(), H("div", nil, H("br", nil, "bad")))
	defer s3.Close()
	_, err := io.ReadAll(s3)
	if err == nil || !strings.Contains(err.Error(), "void element") {
		t.Fatalf("serialization error %v", err)
	}
	streamAwait(t, s3.Done())
}

// Run against actual ReactDOMServer, not a reimplementation of its output.
// Set REACT_SSR_ORACLE_DIR to a directory with exact react/react-dom 19.2.7.
func TestSSRStreamReact19Live(t *testing.T) {
	dir := os.Getenv("REACT_SSR_ORACLE_DIR")
	if dir == "" {
		t.Skip("set REACT_SSR_ORACLE_DIR to the pinned React 19.2.7 install")
	}
	path, err := filepath.Abs("testdata/ssr_stream_oracle.cjs")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "node", path)
	cmd.Dir = dir
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	output, err := cmd.Output()
	if err != nil {
		t.Fatalf("ReactDOMServer oracle %v: %s", err, stderr.String())
	}
	var oracle struct {
		Version                                  string
		Cases                                    map[string]struct{ Pipe, Readable string }
		Effects                                  int
		ShellError, ReportedError, ReadableError bool
	}
	if err := json.Unmarshal(output, &oracle); err != nil {
		t.Fatalf("decode oracle: %v: %s", err, output)
	}
	if oracle.Version != "19.2.7" || oracle.Effects != 0 || !oracle.ShellError || !oracle.ReportedError || !oracle.ReadableError {
		t.Fatalf("unexpected oracle results: %+v", oracle)
	}
	var effects atomic.Int64
	fixtures := streamFixtures(&effects)
	if len(oracle.Cases) != len(fixtures) {
		t.Fatalf("live cases %d, want %d", len(oracle.Cases), len(fixtures))
	}
	for name, makeNode := range fixtures {
		t.Run(name, func(t *testing.T) {
			want, ok := oracle.Cases[name]
			if !ok {
				t.Fatal("missing oracle case")
			}
			if got := streamOutput(t, makeNode(), true); got != want.Pipe {
				t.Errorf("pipe: got %q want %q", got, want.Pipe)
			}
			if got := streamOutput(t, makeNode(), false); got != want.Readable {
				t.Errorf("read: got %q want %q", got, want.Readable)
			}
		})
	}
	if effects.Load() != 0 {
		t.Fatal("port ran effects, unlike server oracle")
	}
}
