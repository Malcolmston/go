package react

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

// Reproduce the real class boundary trace with pinned packages in an isolated
// temporary directory:
//
//	npm install --prefix /tmp/react-boundary-oracle --ignore-scripts react@19.2.8 react-test-renderer@19.2.8
//	REACT_ERROR_BOUNDARY_ORACLE_DIR=/tmp/react-boundary-oracle go test -v -run TestLiveReact19ErrorBoundary .
//
// Only the committed output/notification sequence is compared. React's
// keyed class instance resets by remounting; ResetKey is an explicit Go
// adapter token that clears only latched error state.
type boundaryTraceStep struct {
	Text    string   `json:"text"`
	Reports []string `json:"reports"`
}

func stickyBoundaryTrace() []boundaryTraceStep {
	reports := []string{}
	var broken Component = func(p Props) Node {
		if message := p.String("message"); message != "" {
			panic(message)
		}
		return H("p", nil, "healthy")
	}
	steps := [][2]string{{"a", ""}, {"a", "first"}, {"a", ""}, {"a", "different"},
		{"b", ""}, {"b", "second"}, {"c", "third"}}
	trace := make([]boundaryTraceStep, 0, len(steps))
	var root *Root
	for _, step := range steps {
		node := ErrorBoundaryWithOptions(ErrorBoundaryOptions{
			Sticky: true, ResetKey: step[0], OnCaughtError: func(err any) { reports = append(reports, fmt.Sprint(err)) },
		}, errorText, CreateElement(broken, Props{"message": step[1]}))
		if root == nil {
			root = NewRoot(node)
		} else {
			root.Render(node)
		}
		trace = append(trace, boundaryTraceStep{Text: root.Tree().TextContent(), Reports: append([]string{}, reports...)})
	}
	root.Unmount()
	return trace
}

func TestStickyErrorBoundaryCommittedTrace(t *testing.T) {
	want := []boundaryTraceStep{
		{"healthy", []string{}}, {"first", []string{"first"}}, {"first", []string{"first"}},
		{"first", []string{"first"}}, {"healthy", []string{"first"}},
		{"second", []string{"first", "second"}}, {"third", []string{"first", "second", "third"}},
	}
	if got := stickyBoundaryTrace(); !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestLiveReact19ErrorBoundary(t *testing.T) {
	dir := os.Getenv("REACT_ERROR_BOUNDARY_ORACLE_DIR")
	if dir == "" {
		t.Skip("set REACT_ERROR_BOUNDARY_ORACLE_DIR to a pinned React 19.2.8 and react-test-renderer install")
	}
	dir, err := filepath.Abs(dir)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "node", filepath.Join("testdata", "react19-errorboundary-oracle.cjs"))
	cmd.Env = append(os.Environ(), "NODE_PATH="+filepath.Join(dir, "node_modules"), "NODE_ENV=development")
	output, err := cmd.Output()
	if err != nil {
		if ee, ok := err.(*exec.ExitError); ok {
			t.Fatalf("React class boundary oracle failed: %v\n%s", err, ee.Stderr)
		}
		t.Fatal(err)
	}
	var upstream []boundaryTraceStep
	if err := json.Unmarshal(output, &upstream); err != nil {
		t.Fatalf("decode oracle: %v: %s", err, output)
	}
	got := stickyBoundaryTrace()
	if !reflect.DeepEqual(upstream, got) {
		t.Fatalf("React: %+v\nGo: %+v", upstream, got)
	}
	t.Logf("React 19.2.8 class boundary and Go sticky policy agree on %d committed state/report transitions", len(got))
}
