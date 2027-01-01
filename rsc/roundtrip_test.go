package rsc

import (
	"context"
	"encoding/json"
	"math"
	"math/big"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"goported.com/react"
)

// The round trip: a payload this encoder produced, handed to React's own client
// decoder, rendered to HTML by react-dom, and compared to what React produces
// for the equivalent tree.
//
// It is the only test here that proves compatibility rather than resemblance —
// [TestParityBasicTree] and its neighbours compare against captured payloads,
// which would agree with each other even if both were wrong about what the
// decoder accepts.
//
// It needs Node and an npm install, so it is opt-in:
//
//	cd testdata/roundtrip && npm ci --ignore-scripts
//	RSC_ROUNDTRIP=1 go test ./rsc/...
//
// Everything else in this package runs with no toolchain at all.

// roundtrip encodes node, decodes it with the real React client and returns the
// HTML that came out.
func roundtrip(t *testing.T, node react.Node) string {
	t.Helper()

	harness := filepath.Join("testdata", "roundtrip")
	if _, err := os.Stat(filepath.Join(harness, "node_modules")); err != nil {
		t.Fatalf("round-trip harness is not installed; run `cd %s && npm ci --ignore-scripts`", harness)
	}

	payload, err := RenderToString(node)
	if err != nil {
		t.Fatalf("encoding: %v", err)
	}

	return decodeFlight(t, payload, "")
}

func decodeFlight(t *testing.T, payload, mode string) string {
	t.Helper()
	harness := filepath.Join("testdata", "roundtrip")
	file := filepath.Join(t.TempDir(), "payload.flight")
	if err := os.WriteFile(file, []byte(payload), 0o644); err != nil {
		t.Fatal(err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "node", "decode.mjs", file, mode)
	cmd.Dir = harness
	cmd.Env = append(os.Environ(), "NODE_ENV=production")

	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("React's decoder rejected the payload: %v\n\npayload:\n%s\n\noutput:\n%s",
			err, payload, out)
	}
	return string(out)
}

func TestRoundTripThroughRealReact(t *testing.T) {
	if os.Getenv("RSC_ROUNDTRIP") == "" {
		t.Skip("set RSC_ROUNDTRIP=1 to run the round trip against the real React client")
	}

	var greet react.Component = func(p react.Props) react.Node {
		return react.H("p", nil, "hello ", p.String("who"), "!")
	}

	cases := []struct {
		name string
		node react.Node
		want string
	}{
		{
			name: "host tree with an evaluated server component",
			node: react.H("div", react.Props{"id": "root"},
				react.H("h1", nil, "Title"),
				react.CreateElement(greet, react.Props{"who": "world"}),
				nil, false, 7,
			),
			want: `<div id="root"><h1>Title</h1><p>hello world!</p>7</div>`,
		},
		{
			name: "keyed list keeps its order",
			node: react.H("ul", nil, []react.Node{
				react.H("li", react.Props{"key": "a"}, "one"),
				react.H("li", react.Props{"key": "b"}, "two"),
			}),
			want: `<ul><li>one</li><li>two</li></ul>`,
		},
		{
			name: "boolean and nil children render as nothing",
			node: react.H("p", nil, nil, false, true, "only"),
			want: `<p>only</p>`,
		},
		{
			name: "props survive the trip",
			node: react.H("input", react.Props{"defaultValue": "v", "disabled": false}),
			want: `<input value="v"/>`,
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := roundtrip(t, c.node); got != c.want {
				t.Errorf("HTML after the round trip =\n  %s\nwant\n  %s", got, c.want)
			}
		})
	}
}

// TestRoundTripResolvesClientReferences is the interoperability claim in one
// test: a Go-authored tree containing a reference to a JavaScript component is
// decoded by React, the reference is resolved through a bundler manifest to a
// real JS module, and that component renders with the props Go sent it and the
// children Go rendered for it.
func TestRoundTripResolvesClientReferences(t *testing.T) {
	if os.Getenv("RSC_ROUNDTRIP") == "" {
		t.Skip("set RSC_ROUNDTRIP=1 to run the round trip against the real React client")
	}

	// Matches the manifest the harness is configured with.
	button := Client("./src/Button.js", "Button", "static/button.js")

	node := react.H("main", nil,
		button.El(react.Props{"label": "Save", "count": 2},
			react.H("span", nil, "server-rendered child")),
		button.El(react.Props{"label": "Again"}),
	)

	want := `<main><button data-count="2">Save<span>server-rendered child</span></button>` +
		`<button>Again</button></main>`

	if got := roundtrip(t, node); got != want {
		t.Errorf("HTML after the round trip =\n  %s\nwant\n  %s", got, want)
	}
}

// liveReactPayload calls the original React encoder rather than relying on
// captured bytes for the new model and slot cases.
func liveReactPayload(t *testing.T, fixture string) string {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "node", "--conditions=react-server", "encode.mjs", fixture)
	cmd.Dir = filepath.Join("testdata", "roundtrip")
	cmd.Env = append(os.Environ(), "NODE_ENV=production")
	out, err := cmd.Output()
	if err != nil {
		t.Fatalf("live React encoder failed: %v", err)
	}
	return string(out)
}

func flightModelNode() react.Node {
	type namedString string
	type namedBool bool
	type namedFloat float64
	var nilMap map[string]any
	var nilSlice []string
	n, _ := new(big.Int).SetString("12345678901234567890", 10)
	button := Client("./src/Button.js", "Button", "static/button.js")
	duplicate := Client("./src/Button.js", "Button", "static/button.js")
	return react.H("div", react.Props{
		react.KeyProp: "$literal", react.ChildrenKey: nil, "Big": n,
		"C": button, "D": duplicate, "escaped": namedString("$undefined"),
		"data":      map[string]any{"map": nilMap, "list": nilSlice},
		"namedBool": namedBool(true), "namedFloat": namedFloat(math.Copysign(0, -1)),
	})
}

func TestParityTypedModel(t *testing.T) {
	assertMatchesReact(t, "typed-model", flightModelNode())
}

func TestRoundTripModelValues(t *testing.T) {
	if os.Getenv("RSC_ROUNDTRIP") == "" {
		t.Skip("set RSC_ROUNDTRIP=1 to run the round trip against the real React client")
	}
	node := flightModelNode()
	payload, err := RenderToString(node)
	if err != nil {
		t.Fatal(err)
	}
	upstream := liveReactPayload(t, "model")
	gotRows, wantRows := parsePayload(t, payload), parsePayload(t, upstream)
	if len(gotRows) != 2 || len(wantRows) != 2 || !reflect.DeepEqual(gotRows, wantRows) {
		t.Fatalf("model differs from live React\nGo: %s\nReact: %s", payload, upstream)
	}
	got, want := decodeFlight(t, payload, "inspect-model"), decodeFlight(t, upstream, "inspect-model")
	var gotModel, wantModel any
	if err := json.Unmarshal([]byte(got), &gotModel); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal([]byte(want), &wantModel); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(gotModel, wantModel) {
		t.Fatalf("decoded data differs:\nGo: %s\nReact: %s", got, want)
	}
	var decoded struct {
		Key, Big, Component, Escaped                    string
		NullChildren, SameReference, NamedBool, NegZero bool
	}
	if err := json.Unmarshal([]byte(got), &decoded); err != nil {
		t.Fatal(err)
	}
	if decoded.Key != "$literal" || decoded.Big != "12345678901234567890" || decoded.Component != "function" ||
		decoded.Escaped != "$undefined" || !decoded.NullChildren || !decoded.SameReference || !decoded.NamedBool || !decoded.NegZero {
		t.Fatalf("unexpected decoded model: %s", got)
	}
}

func TestRoundTripElementValuedProps(t *testing.T) {
	if os.Getenv("RSC_ROUNDTRIP") == "" {
		t.Skip("set RSC_ROUNDTRIP=1 to run the round trip against the real React client")
	}
	button := Client("./src/Button.js", "Button", "static/button.js")
	slot := react.H("em", nil, "slot")
	cases := []struct {
		name string
		node react.Node
		want string
	}{
		{"slots", button.El(react.Props{"label": "Slot", "slot": slot, "slots": []react.Node{react.H("i", react.Props{react.KeyProp: "a"}, "one"), nil}}, "child"), "<button>Slotchild<em>slot</em><i>one</i></button>"},
		{"slot-null", button.El(react.Props{"label": "Slot", "slot": slot, react.ChildrenKey: nil}), "<button>Slot<em>slot</em></button>"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := roundtrip(t, c.node)
			want := decodeFlight(t, liveReactPayload(t, c.name), "")
			if got != want || got != c.want {
				t.Fatalf("Go: %s\nReact: %s\nExpected: %s", got, want, c.want)
			}
		})
	}
}

func TestRejectCyclicModelValue(t *testing.T) {
	cycle := map[string]any{}
	cycle["self"] = cycle
	if _, err := RenderToString(react.H("div", react.Props{"data": cycle})); err == nil || !strings.Contains(err.Error(), "cyclic") {
		t.Fatalf("cyclic map must fail explicitly: %v", err)
	}
	list := make([]any, 1)
	list[0] = list
	button := Client("./src/Button.js", "Button")
	if _, err := RenderToString(button.El(react.Props{"data": list})); err == nil || !strings.Contains(err.Error(), "cyclic") {
		t.Fatalf("cyclic client prop slice must fail explicitly: %v", err)
	}
	mixed := make([]any, 2)
	mixed[0] = mixed
	mixed[1] = react.H("span", nil, "unused")
	if _, err := RenderToString(button.El(react.Props{"data": mixed})); err == nil {
		t.Fatal("cyclic element-valued prop must fail without being rendered")
	}
}
