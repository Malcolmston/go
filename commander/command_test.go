package commander

import (
	"errors"
	"fmt"
	"reflect"
	"strings"
	"sync"
	"testing"
)

func TestFreshParseAndHandler(t *testing.T) {
	calls := 0
	c := NewCommand("app").Option("-p, --port <number>", "Port", "80").Option("--no-color", "")
	c.Action(func(r *Result) error {
		calls++
		return nil
	})
	r, err := c.Parse([]string{"--port", "8080", "--no-color"})
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(r.Options, map[string]any{"port": "8080", "color": false}) {
		t.Fatalf("options: %#v", r.Options)
	}
	r.Opts()["port"] = "ignored"
	if r.Options["port"] != "8080" {
		t.Fatal("Opts leaks mutable state")
	}
	r, err = c.Parse(nil)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(r.Options, map[string]any{"port": "80", "color": true}) {
		t.Fatalf("defaults: %#v", r.Options)
	}
	if _, err := c.Parse([]string{"--wrong"}); err == nil {
		t.Fatal("expected parse error")
	}
	if calls != 2 {
		t.Fatalf("handler called %d times", calls)
	}
}

func TestActionErrorPropagates(t *testing.T) {
	want := errors.New("application error")
	c := NewCommand("app").Action(func(*Result) error { return want })
	if _, err := c.Parse(nil); !errors.Is(err, want) {
		t.Fatalf("got %v", err)
	}
}

func TestConcurrentParseWithoutMutableHandler(t *testing.T) {
	c := NewCommand("app").Option("--name <person>", "", "default").Argument("[items...]", "")
	var wg sync.WaitGroup
	for i := 0; i < 32; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			r, err := c.Parse([]string{"--name", "x", "a", "b"})
			if err != nil {
				t.Error(err)
				return
			}
			if r.Options["name"] != "x" {
				t.Error("unexpected parsed name")
			}
			r.Options["name"] = "changed"
		}()
	}
	wg.Wait()
	r, err := c.Parse(nil)
	if err != nil || r.Options["name"] != "default" {
		t.Fatalf("defaults not preserved: %v %v", r, err)
	}
}

func TestDefinitionErrors(t *testing.T) {
	for _, c := range []*Command{
		NewCommand("app").Option("--bad [arg", ""),
		NewCommand("app").Option("--x", "").Option("--x", ""),
		NewCommand("app").Argument("[x...]", "").Argument("<y>", ""),
		NewCommand("app").Argument("<x>", "", "invalid default"),
		NewCommand("app").Option("-h", ""),
	} {
		if c.ConfigError() == nil {
			t.Fatal("missing declaration error")
		}
		var err *ParseError
		if _, e := c.Parse(nil); !errors.As(e, &err) || err.Code != "commander.invalidDefinition" {
			t.Fatalf("unexpected error: %v", e)
		}
	}
	root := NewCommand("app")
	child := root.Command("child")
	child.AddCommand(root)
	if _, err := root.Parse(nil); err == nil {
		t.Fatal("cycle must fail")
	}
}

func TestHelpDoesNotInvokeAction(t *testing.T) {
	c := NewCommand("app").Description("An example").Action(func(*Result) error {
		t.Fatal("help invoked action")
		return nil
	})
	var err *ParseError
	if _, e := c.Parse([]string{"--help"}); !errors.As(e, &err) || err.Code != "commander.helpDisplayed" {
		t.Fatalf("expected help, got %v", e)
	}
	if !strings.Contains(err.Output, "Usage: app [options]") || !strings.Contains(err.Output, "An example") {
		t.Fatal(err.Output)
	}
}

func TestOptionDefaultsAreCopied(t *testing.T) {
	original := []string{"seed"}
	c := NewCommand("app").Option("--name <values...>", "", original)
	original[0] = "changed"
	r, err := c.Parse(nil)
	if err != nil {
		t.Fatal(err)
	}
	got := r.Opts()["name"].([]string)
	if !reflect.DeepEqual(got, []string{"seed"}) {
		t.Fatal(got)
	}
	got[0] = "changed"
	r, err = c.Parse(nil)
	if err != nil || !reflect.DeepEqual(r.Options["name"], []string{"seed"}) {
		t.Fatalf("%v, %v", r, err)
	}
}

func ExampleCommand() {
	c := NewCommand("tool")
	c.Command("build <project>").Option("-o, --output <dir>", "Output", "dist")
	result, _ := c.Parse([]string{"build", "example"})
	fmt.Println(result.ProcessedArguments[0], result.Opts()["output"])
	// Output: example dist
}

func BenchmarkParse(b *testing.B) {
	c := NewCommand("tool").Option("-v, --verbose", "")
	c.Command("build <project>").Option("-o, --output <dir>", "")
	argv := []string{"-v", "build", "example", "-o", "dist"}
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		if _, err := c.Parse(argv); err != nil {
			b.Fatal(err)
		}
	}
}
