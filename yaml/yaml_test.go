package yaml

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"math"
	"reflect"
	"strings"
	"testing"
	"time"
)

func mustUnmarshal(t *testing.T, src string) any {
	t.Helper()
	var v any
	if err := Unmarshal([]byte(src), &v); err != nil {
		t.Fatalf("Unmarshal(%q): %v", src, err)
	}
	return v
}

// --- scanner and scalar resolution -----------------------------------------

func TestCoreSchemaResolution(t *testing.T) {
	cases := []struct {
		src  string
		want any
	}{
		{"null", nil},
		{"~", nil},
		{"Null", nil},
		{"true", true},
		{"False", false},
		{"TRUE", true},
		{"yes", "yes"}, // YAML 1.2 core schema, not 1.1
		{"no", "no"},
		{"on", "on"},
		{"off", "off"},
		{"12", 12},
		{"-7", -7},
		{"+7", 7},
		{"0x1f", 31},
		{"0o17", 15},
		{"017", 17}, // no implicit octal in the core schema
		{"1.5", 1.5},
		{"-1.0e3", -1000.0},
		{".inf", math.Inf(1)},
		{"-.Inf", math.Inf(-1)},
		{"1:30", "1:30"},
		{"2020-01-02", "2020-01-02"},
		{"hello world", "hello world"},
		{`"12"`, "12"},
		{"'true'", "true"},
	}
	for _, c := range cases {
		got := mustUnmarshal(t, c.src)
		if f, ok := c.want.(float64); ok && math.IsInf(f, 0) {
			if g, ok := got.(float64); !ok || g != f {
				t.Errorf("%q = %#v, want %v", c.src, got, c.want)
			}
			continue
		}
		if !reflect.DeepEqual(got, c.want) {
			t.Errorf("%q = %#v (%T), want %#v", c.src, got, got, c.want)
		}
	}
	var nan any
	if err := Unmarshal([]byte(".nan"), &nan); err != nil {
		t.Fatal(err)
	}
	if f, ok := nan.(float64); !ok || !math.IsNaN(f) {
		t.Errorf(".nan = %#v, want NaN", nan)
	}
}

func TestQuotedScalarEscapes(t *testing.T) {
	src := `v: "a\nb\tc\"d\\e\x41\u00e9\U0001F600\0"`
	var m map[string]string
	if err := Unmarshal([]byte(src), &m); err != nil {
		t.Fatal(err)
	}
	want := "a\nb\tc\"d\\eAé\U0001F600\x00"
	if m["v"] != want {
		t.Errorf("got %q, want %q", m["v"], want)
	}
}

func TestSingleQuotedDoubling(t *testing.T) {
	got := mustUnmarshal(t, `'it''s here'`)
	if got != "it's here" {
		t.Errorf("got %q", got)
	}
}

func TestQuotedLineFolding(t *testing.T) {
	cases := map[string]string{
		"\"a\nb\"":        "a b",
		"\"a\n\nb\"":      "a\nb",
		"\"a\n\n\nb\"":    "a\n\nb",
		"\"a\\\n   b\"":   "ab",
		"'first\nsecond'": "first second",
	}
	for src, want := range cases {
		if got := mustUnmarshal(t, src); got != want {
			t.Errorf("%q = %q, want %q", src, got, want)
		}
	}
}

func TestPlainMultilineScalar(t *testing.T) {
	src := "key: one\n  two\n\n  three\n"
	var m map[string]string
	if err := Unmarshal([]byte(src), &m); err != nil {
		t.Fatal(err)
	}
	if m["key"] != "one two\nthree" {
		t.Errorf("got %q", m["key"])
	}
}

// --- block scalars ---------------------------------------------------------

func TestBlockScalars(t *testing.T) {
	cases := []struct {
		name string
		src  string
		want string
	}{
		{"literal clip", "|\n  a\n  b\n", "a\nb\n"},
		{"literal strip", "|-\n  a\n  b\n", "a\nb"},
		{"literal keep", "|+\n  a\n\n\n", "a\n\n\n"},
		{"folded", ">\n  a\n  b\n", "a b\n"},
		{"folded blank", ">\n  a\n\n  b\n", "a\nb\n"},
		{"folded more indented", ">\n  a\n   x\n  b\n", "a\n x\nb\n"},
		{"explicit indent", "|2\n   a\n", " a\n"},
		{"leading blank folded", ">\n\n  a\n", "\na\n"},
		{"empty strip", "|-\n\n", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := mustUnmarshal(t, c.src)
			if got != c.want {
				t.Errorf("got %q, want %q", got, c.want)
			}
		})
	}
}

// --- structure -------------------------------------------------------------

func TestBlockAndFlowCollections(t *testing.T) {
	src := `
seq:
  - 1
  - 2
compact:
- a: 1
  b: 2
- - x
  - y
flowseq: [1, 2, [3]]
flowmap: {a: 1, b: {c: 2}}
empty: []
emptymap: {}
`
	got := mustUnmarshal(t, src)
	want := map[string]any{
		"seq":      []any{1, 2},
		"compact":  []any{map[string]any{"a": 1, "b": 2}, []any{"x", "y"}},
		"flowseq":  []any{1, 2, []any{3}},
		"flowmap":  map[string]any{"a": 1, "b": map[string]any{"c": 2}},
		"empty":    []any{},
		"emptymap": map[string]any{},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got  %#v\nwant %#v", got, want)
	}
}

func TestExplicitKeys(t *testing.T) {
	src := "? a\n: 1\n? [x, y]\n: 2\n"
	docs, err := Parse([]byte(src))
	if err != nil {
		t.Fatal(err)
	}
	root := docs[0].Content[0]
	if root.Kind != MappingNode || len(root.Content) != 4 {
		t.Fatalf("unexpected root %#v", root)
	}
	if root.Content[2].Kind != SequenceNode {
		t.Errorf("second key kind = %v", root.Content[2].Kind)
	}
}

func TestMultiDocumentStream(t *testing.T) {
	src := "a: 1\n---\nb: 2\n...\n---\n- 3\n"
	dec := NewDecoder(strings.NewReader(src))
	var got []any
	for {
		var v any
		err := dec.Decode(&v)
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		got = append(got, v)
	}
	want := []any{map[string]any{"a": 1}, map[string]any{"b": 2}, []any{3}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got %#v, want %#v", got, want)
	}
}

func TestTagsPreserved(t *testing.T) {
	docs, err := Parse([]byte("a: !!str 12\nb: !custom x\nc: !!int '7'\n"))
	if err != nil {
		t.Fatal(err)
	}
	m := docs[0].Content[0]
	if got := m.Content[1].Tag; got != StringTag {
		t.Errorf("a tag = %q", got)
	}
	if got := m.Content[3].Tag; got != "!custom" {
		t.Errorf("b tag = %q", got)
	}
	var out struct {
		A string
		B string
		C int
	}
	if err := docs[0].Decode(&out); err != nil {
		t.Fatal(err)
	}
	if out.A != "12" || out.B != "x" || out.C != 7 {
		t.Errorf("decoded %+v", out)
	}
}

func TestLongAndShortTag(t *testing.T) {
	n := &Node{Kind: ScalarNode, Value: "3"}
	if n.ShortTag() != IntTag {
		t.Errorf("ShortTag = %q", n.ShortTag())
	}
	if n.LongTag() != "tag:yaml.org,2002:int" {
		t.Errorf("LongTag = %q", n.LongTag())
	}
}

// --- anchors, aliases and merge keys ---------------------------------------

func TestAnchorsAndAliases(t *testing.T) {
	src := "base: &b\n  a: 1\nuse: *b\n"
	got := mustUnmarshal(t, src)
	want := map[string]any{
		"base": map[string]any{"a": 1},
		"use":  map[string]any{"a": 1},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got %#v", got)
	}
}

func TestMergeKeys(t *testing.T) {
	src := `
defaults: &d
  a: 1
  b: 2
other: &o
  c: 3
merged:
  <<: [*d, *o]
  b: 20
`
	got := mustUnmarshal(t, src).(map[string]any)
	want := map[string]any{"a": 1, "b": 20, "c": 3}
	if !reflect.DeepEqual(got["merged"], want) {
		t.Errorf("merged = %#v, want %#v", got["merged"], want)
	}
}

func TestUnknownAnchorIsAnError(t *testing.T) {
	var v any
	err := Unmarshal([]byte("a: *missing\n"), &v)
	if !errors.Is(err, ErrUnknownAnchor) {
		t.Fatalf("err = %v, want ErrUnknownAnchor", err)
	}
}

func TestAliasBombIsRejected(t *testing.T) {
	var b strings.Builder
	b.WriteString("a: &a [\"x\",\"x\",\"x\",\"x\",\"x\",\"x\",\"x\",\"x\",\"x\"]\n")
	prev := "a"
	for i := 0; i < 9; i++ {
		name := fmt.Sprintf("l%d", i)
		b.WriteString(name + ": &" + name + " [")
		for j := 0; j < 9; j++ {
			if j > 0 {
				b.WriteString(", ")
			}
			b.WriteString("*" + prev)
		}
		b.WriteString("]\n")
		prev = name
	}
	var v any
	err := Unmarshal([]byte(b.String()), &v)
	if !errors.Is(err, ErrAliasBomb) {
		t.Fatalf("err = %v, want ErrAliasBomb", err)
	}
}

func TestRecursiveAnchorTerminates(t *testing.T) {
	// A self-referencing anchor must not hang the decoder.
	var v any
	err := Unmarshal([]byte("a: &x\n  b: *x\n"), &v)
	if err == nil {
		return // the anchor resolved to nothing, which is also acceptable
	}
	if !errors.Is(err, ErrAliasBomb) && !errors.Is(err, ErrUnknownAnchor) {
		t.Fatalf("unexpected error %v", err)
	}
}

// --- comments --------------------------------------------------------------

func TestCommentsAreCaptured(t *testing.T) {
	src := "# head one\n# head two\nkey: value # trailing\n"
	docs, err := Parse([]byte(src))
	if err != nil {
		t.Fatal(err)
	}
	m := docs[0].Content[0]
	head := docs[0].HeadComment
	if head == "" {
		head = m.HeadComment
	}
	if head != "# head one\n# head two" {
		t.Errorf("HeadComment = %q", head)
	}
	if got := m.Content[1].LineComment; got != "# trailing" {
		t.Errorf("LineComment = %q", got)
	}
}

// --- decoding into Go values ------------------------------------------------

type inner struct {
	X int `yaml:"x"`
}

type target struct {
	Name    string            `yaml:"name"`
	Skipped string            `yaml:"-"`
	Count   int               `yaml:"count,omitempty"`
	Items   []string          `yaml:"items,flow"`
	Inner   inner             `yaml:",inline"`
	Rest    map[string]string `yaml:",inline"`
	Auto    bool
}

func TestStructDecodeAndEncode(t *testing.T) {
	src := "name: n\nx: 5\nauto: true\nitems: [a, b]\nextra: e\n"
	var got target
	if err := Unmarshal([]byte(src), &got); err != nil {
		t.Fatal(err)
	}
	want := target{
		Name:  "n",
		Items: []string{"a", "b"},
		Inner: inner{X: 5},
		Rest:  map[string]string{"extra": "e"},
		Auto:  true,
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %#v\nwant %#v", got, want)
	}
	out, err := Marshal(got)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(out), "items: [a, b]") {
		t.Errorf("flow tag not honoured:\n%s", out)
	}
	if strings.Contains(string(out), "count:") {
		t.Errorf("omitempty not honoured:\n%s", out)
	}
	if strings.Contains(string(out), "skipped") {
		t.Errorf("`-` not honoured:\n%s", out)
	}
	var round target
	if err := Unmarshal(out, &round); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(round, want) {
		t.Errorf("round trip: got %#v", round)
	}
}

func TestPointersAndInterfaces(t *testing.T) {
	var v struct {
		P *int    `yaml:"p"`
		N *int    `yaml:"n"`
		S *string `yaml:"s"`
	}
	if err := Unmarshal([]byte("p: 4\nn: null\ns: x\n"), &v); err != nil {
		t.Fatal(err)
	}
	if v.P == nil || *v.P != 4 || v.N != nil || v.S == nil || *v.S != "x" {
		t.Fatalf("got %+v", v)
	}
}

func TestTypeErrorAccumulates(t *testing.T) {
	var v struct {
		A int `yaml:"a"`
		B int `yaml:"b"`
		C int `yaml:"c"`
	}
	err := Unmarshal([]byte("a: notint\nb: 2\nc: alsonot\n"), &v)
	var te *TypeError
	if !errors.As(err, &te) {
		t.Fatalf("err = %v (%T), want *TypeError", err, err)
	}
	if len(te.Errors) != 2 {
		t.Errorf("Errors = %#v", te.Errors)
	}
	if !errors.Is(err, ErrTypeMismatch) {
		t.Error("errors.Is(err, ErrTypeMismatch) = false")
	}
	if v.B != 2 {
		t.Errorf("decoding stopped early: %+v", v)
	}
}

func TestTimeAndDuration(t *testing.T) {
	var v struct {
		T time.Time     `yaml:"t"`
		D time.Duration `yaml:"d"`
	}
	if err := Unmarshal([]byte("t: 2021-03-04T05:06:07Z\nd: 1h30m\n"), &v); err != nil {
		t.Fatal(err)
	}
	if !v.T.Equal(time.Date(2021, 3, 4, 5, 6, 7, 0, time.UTC)) {
		t.Errorf("t = %v", v.T)
	}
	if v.D != 90*time.Minute {
		t.Errorf("d = %v", v.D)
	}
}

func TestBinaryTag(t *testing.T) {
	var v struct {
		B []byte `yaml:"b"`
	}
	if err := Unmarshal([]byte("b: !!binary aGk=\n"), &v); err != nil {
		t.Fatal(err)
	}
	if string(v.B) != "hi" {
		t.Errorf("b = %q", v.B)
	}
	out, err := Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(out), "!!binary") {
		t.Errorf("marshal lost the binary tag: %s", out)
	}
}

type upperString string

func (u *upperString) UnmarshalText(text []byte) error {
	*u = upperString(strings.ToUpper(string(text)))
	return nil
}

func (u upperString) MarshalText() ([]byte, error) { return []byte(string(u)), nil }

func TestTextMarshaler(t *testing.T) {
	var v struct {
		S upperString `yaml:"s"`
	}
	if err := Unmarshal([]byte("s: abc\n"), &v); err != nil {
		t.Fatal(err)
	}
	if v.S != "ABC" {
		t.Errorf("s = %q", v.S)
	}
	out, err := Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	if strings.TrimSpace(string(out)) != "s: ABC" {
		t.Errorf("marshal = %q", out)
	}
}

type customNode struct{ Tag, Value string }

func (c *customNode) UnmarshalYAML(n *Node) error {
	c.Tag = n.ShortTag()
	c.Value = n.Value
	return nil
}

func (c customNode) MarshalYAML() (any, error) { return c.Value, nil }

func TestCustomMarshaler(t *testing.T) {
	var v struct {
		C customNode `yaml:"c"`
	}
	if err := Unmarshal([]byte("c: !foo bar\n"), &v); err != nil {
		t.Fatal(err)
	}
	if v.C.Tag != "!foo" || v.C.Value != "bar" {
		t.Errorf("got %+v", v.C)
	}
	out, err := Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	if strings.TrimSpace(string(out)) != "c: bar" {
		t.Errorf("marshal = %q", out)
	}
}

func TestDecodeIntoNode(t *testing.T) {
	var n Node
	if err := Unmarshal([]byte("a: 1\n"), &n); err != nil {
		t.Fatal(err)
	}
	if n.Kind != DocumentNode || len(n.Content) != 1 {
		t.Fatalf("got %#v", n)
	}
	var m map[string]int
	if err := n.Decode(&m); err != nil {
		t.Fatal(err)
	}
	if m["a"] != 1 {
		t.Errorf("m = %#v", m)
	}
	var enc Node
	if err := enc.Encode(map[string]int{"z": 9}); err != nil {
		t.Fatal(err)
	}
	if enc.Kind != MappingNode || enc.Content[0].Value != "z" {
		t.Errorf("enc = %#v", enc)
	}
}

func TestUnmarshalRejectsNonPointer(t *testing.T) {
	if err := Unmarshal([]byte("a: 1"), map[string]int{}); !errors.Is(err, ErrInvalidUnmarshal) {
		t.Errorf("err = %v", err)
	}
	var p *int
	if err := Unmarshal([]byte("1"), p); !errors.Is(err, ErrInvalidUnmarshal) {
		t.Errorf("err = %v", err)
	}
}

// --- emitting ---------------------------------------------------------------

func TestMarshalQuotesAmbiguousScalars(t *testing.T) {
	out, err := Marshal(map[string]any{
		"a": "true", "b": "123", "c": "null", "d": "", "e": "x: y", "f": "#h", "g": "plain",
	})
	if err != nil {
		t.Fatal(err)
	}
	s := string(out)
	for _, want := range []string{`a: "true"`, `b: "123"`, `c: "null"`, `d: ""`, `g: plain`} {
		if !strings.Contains(s, want) {
			t.Errorf("missing %q in:\n%s", want, s)
		}
	}
	var back map[string]any
	if err := Unmarshal(out, &back); err != nil {
		t.Fatal(err)
	}
	for k, v := range map[string]string{"a": "true", "b": "123", "c": "null", "d": "", "e": "x: y", "f": "#h", "g": "plain"} {
		if back[k] != v {
			t.Errorf("round trip %s = %#v, want %q", k, back[k], v)
		}
	}
}

func TestMarshalMultilineUsesBlockScalar(t *testing.T) {
	out, err := Marshal(map[string]string{"s": "line one\nline two\n"})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(out), "s: |\n") {
		t.Errorf("expected a literal block scalar:\n%s", out)
	}
	var back map[string]string
	if err := Unmarshal(out, &back); err != nil {
		t.Fatal(err)
	}
	if back["s"] != "line one\nline two\n" {
		t.Errorf("round trip = %q", back["s"])
	}
}

func TestEncoderIndentAndStream(t *testing.T) {
	var buf bytes.Buffer
	enc := NewEncoder(&buf)
	enc.SetIndent(2)
	if err := enc.Encode(map[string]any{"a": map[string]any{"b": 1}}); err != nil {
		t.Fatal(err)
	}
	if err := enc.Encode([]int{1, 2}); err != nil {
		t.Fatal(err)
	}
	if err := enc.Close(); err != nil {
		t.Fatal(err)
	}
	want := "a:\n  b: 1\n---\n- 1\n- 2\n"
	if buf.String() != want {
		t.Errorf("got:\n%q\nwant:\n%q", buf.String(), want)
	}
	if err := enc.Encode(1); !errors.Is(err, ErrClosed) {
		t.Errorf("Encode after Close = %v", err)
	}
}

func TestEncoderSetIndentPanicsOnZero(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Error("expected a panic")
		}
	}()
	NewEncoder(io.Discard).SetIndent(0)
}

func TestRoundTripStability(t *testing.T) {
	src := `
name: test
nested:
  list:
    - 1
    - two
    - three: 3
  text: |
    a
    b
  flow: {x: 1, y: [2, 3]}
  quoted: "has: colon"
  empty:
  yes_string: yes
`
	first := mustUnmarshal(t, src)
	out, err := Marshal(first)
	if err != nil {
		t.Fatal(err)
	}
	second := mustUnmarshal(t, string(out))
	if !reflect.DeepEqual(first, second) {
		t.Errorf("unstable round trip:\nfirst  %#v\nsecond %#v\nyaml:\n%s", first, second, out)
	}
	out2, err := Marshal(second)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(out, out2) {
		t.Errorf("emitter is not idempotent:\n%s\n---\n%s", out, out2)
	}
}

func TestUnsupportedType(t *testing.T) {
	if _, err := Marshal(make(chan int)); !errors.Is(err, ErrUnsupportedType) {
		t.Errorf("err = %v", err)
	}
}

// --- errors ------------------------------------------------------------------

func TestSyntaxErrorsCarryPosition(t *testing.T) {
	cases := []string{
		"a: b\n  c: d\n",
		"[a, b",
		"\"unterminated\n",
		"a:\n\tb: 1\n",
		"key: - a\n",
	}
	for _, src := range cases {
		var v any
		err := Unmarshal([]byte(src), &v)
		if err == nil {
			t.Errorf("%q parsed without error", src)
			continue
		}
		if !errors.Is(err, ErrSyntax) {
			t.Errorf("%q: err = %v, want ErrSyntax", src, err)
			continue
		}
		var se *SyntaxError
		if errors.As(err, &se) && se.Line < 1 {
			t.Errorf("%q: line = %d", src, se.Line)
		}
	}
}

func TestSyntaxErrorMessage(t *testing.T) {
	e := &SyntaxError{Line: 3, Column: 7, Msg: "boom"}
	if got := e.Error(); got != "yaml: line 3: column 7: boom" {
		t.Errorf("Error() = %q", got)
	}
}

func TestTypeErrorMessage(t *testing.T) {
	e := &TypeError{Errors: []string{"one", "two"}}
	if !strings.Contains(e.Error(), "one") || !strings.Contains(e.Error(), "two") {
		t.Errorf("Error() = %q", e.Error())
	}
}

func TestKindString(t *testing.T) {
	for k, want := range map[Kind]string{
		DocumentNode: "document", SequenceNode: "sequence", MappingNode: "mapping",
		ScalarNode: "scalar", AliasNode: "alias", Kind(0): "unknown",
	} {
		if got := k.String(); got != want {
			t.Errorf("Kind(%d).String() = %q, want %q", k, got, want)
		}
	}
}

func TestNodeHelpers(t *testing.T) {
	var n Node
	if !n.IsZero() {
		t.Error("zero Node is not IsZero")
	}
	n.SetString("multi\nline")
	if n.Style&LiteralStyle == 0 || n.Tag != StringTag {
		t.Errorf("SetString = %#v", n)
	}
}
