package xmlparser

import (
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"sync"
	"testing"
)

func requireJSON(t *testing.T, got any, want string) {
	t.Helper()
	var expected any
	if err := json.Unmarshal([]byte(want), &expected); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, expected) {
		g, _ := json.Marshal(got)
		t.Fatalf("got %s, want %s", g, want)
	}
}

func TestParser(t *testing.T) {
	tests := []struct {
		name, input, want string
		opts              ParserOptions
	}{
		{"basic", "<r><a>42</a><a>yes</a><b>false</b><c/></r>", `{"r":{"a":[42,"yes"],"b":false,"c":""}}`, ParserOptions{}},
		{"attributes", "<r id=\" 42 \" visible=\"true\"> yes </r>", `{"r":{"@_id":42,"@_visible":true,"#text":"yes"}}`, ParserOptions{IgnoreAttributes: Bool(false), ParseAttributeValue: true}},
		{"attributes ignored", "<r id=\"1\"/>", `{"r":""}`, ParserOptions{}},
		{"custom keys", "<r id=\"1\">ok</r>", `{"r":{"attrs":{"a_id":"1"},"text":"ok"}}`, ParserOptions{IgnoreAttributes: Bool(false), AttributesGroupName: "attrs", AttributeNamePrefix: "a_", TextNodeName: "text"}},
		{"whitespace", "<r>  42  </r>", `{"r":"  42  "}`, ParserOptions{TrimValues: Bool(false)}},
		{"text not converted", "<r> 42 </r>", `{"r":"42"}`, ParserOptions{ParseTagValue: Bool(false)}},
		{"numbers", "<r><a>-0xF</a><b>001</b><c>1.23e3</c><d>+2.5</d><e>NaN</e><f>1e999</f></r>", `{"r":{"a":-15,"b":1,"c":1230,"d":2.5,"e":"NaN","f":"1e999"}}`, ParserOptions{}},
		{"entities", "<r>&#65; &lt; &amp; &gt; &quot; &apos;</r>", `{"r":"A < & > \" '"}`, ParserOptions{}},
		{"CDATA mixed", "<a>x<![CDATA[<b>]]>y</a>", `{"a":"x<b>y"}`, ParserOptions{}},
		{"comments", "<r>one<!--note-->two</r>", `{"r":"onetwo"}`, ParserOptions{}},
		{"ordered", "<r id=\"1\">before<a>2</a>after</r>", `[{"r":[{"#text":"before"},{"a":[{"#text":2}]},{"#text":"after"}],":@":{"@_id":"1"}}]`, ParserOptions{PreserveOrder: true, IgnoreAttributes: Bool(false)}},
		{"namespaces", "<r xmlns:x=\"urn:x\" x:id=\"1\"><x:a/></r>", `{"r":{"@_id":"1","a":""}}`, ParserOptions{IgnoreAttributes: Bool(false), RemoveNSPrefix: true}},
		{"namespace retained", "<r xmlns:x=\"urn:x\" x:id=\"1\"><x:a/></r>", `{"r":{"@_xmlns:x":"urn:x","@_x:id":"1","x:a":""}}`, ParserOptions{IgnoreAttributes: Bool(false)}},
		{"empty leaf", "<r><a/><b>1</b></r>", `{"r":{"a":{"#text":""},"b":{"#text":1}}}`, ParserOptions{AlwaysCreateTextNode: true}},
		{"declaration", "<?xml version=\"1.0\" encoding=\"UTF-8\"?><r/>", `{"?xml":{"@_version":"1.0","@_encoding":"UTF-8"},"r":""}`, ParserOptions{IgnoreAttributes: Bool(false)}},
		{"skip PI", "<?xml version=\"1.0\"?><?log something?><r/>", `{"r":""}`, ParserOptions{IgnoreDeclaration: true, IgnorePiTags: true}},
		{"forced arrays", "<r><a>1</a><b>2</b></r>", `{"r":[{"a":[1],"b":2}]}`, ParserOptions{ArrayPaths: []string{"r", "r.a"}}},
		{"UTF-8", "<r>中文 — café</r>", `{"r":"中文 — café"}`, ParserOptions{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := NewParser(tt.opts).Parse(tt.input)
			if err != nil {
				t.Fatal(err)
			}
			requireJSON(t, got, tt.want)
		})
	}
}

func TestInvalidDocuments(t *testing.T) {
	tests := []string{"", "<r>", "<r><a></r>", "</r>", "<a/><b/>", "outside<r/>", "<r/>outside", "<r a=\"1\" a=\"2\"/>", "<r a=\"1/>", "<r>&unknown;</r>", "<!--invalid--comment--><r/>", "<!DOCTYPE root><root/>", " <?xml version=\"1.0\"?><r/>", "<?xml version=\"1.1\"?><r/>", "<r>\x00</r>", "<r>\xff</r>"}
	for _, tt := range tests {
		t.Run(tt, func(t *testing.T) {
			got, err := Parse(tt)
			if got != nil || err == nil {
				t.Fatalf("expected no result and an error; got %v, %v", got, err)
			}
			var parseErr *ParseError
			if !errors.As(err, &parseErr) {
				t.Fatalf("not a ParseError: %T", err)
			}
			if parseErr.Line < 1 || parseErr.Column < 1 {
				t.Fatal("missing source location")
			}
			if Validate(tt) == nil {
				t.Fatal("validator accepted invalid XML")
			}
		})
	}
}

func TestLimitsAndCollision(t *testing.T) {
	tests := []struct {
		opts ParserOptions
		doc  string
	}{
		{ParserOptions{MaxBytes: 2}, "<r/>"},
		{ParserOptions{MaxDepth: 2}, "<r><a><b/></a></r>"},
		{ParserOptions{MaxNodes: 2}, "<r><a/></r>"},
		{ParserOptions{IgnoreAttributes: Bool(false), RemoveNSPrefix: true}, `<r xmlns:p="p" xmlns:q="q" p:a="1" q:a="2"/>`},
		{ParserOptions{TextNodeName: "text"}, `<r><text>value</text></r>`},
	}
	for _, tt := range tests {
		if _, err := NewParser(tt.opts).Parse(tt.doc); err == nil {
			t.Fatalf("accepted disallowed input %q", tt.doc)
		}
	}
}

func TestBuilder(t *testing.T) {
	tests := []struct {
		name  string
		value any
		opts  BuilderOptions
		want  string
	}{
		{"simple", map[string]any{"r": "<&>\"'"}, BuilderOptions{}, "<r>&lt;&amp;&gt;&quot;&apos;</r>"},
		{"deterministic order", map[string]any{"r": map[string]any{"z": 1, "a": 2}}, BuilderOptions{}, "<r><a>2</a><z>1</z></r>"},
		{"attributes", map[string]any{"r": map[string]any{"@_id": 42, "#text": "yes"}}, BuilderOptions{IgnoreAttributes: Bool(false)}, `<r id="42">yes</r>`},
		{"grouped raw attrs", map[string]any{"r": map[string]any{"attrs": map[string]any{"id": 42}, "a": "x"}}, BuilderOptions{IgnoreAttributes: Bool(false), AttributesGroupName: "attrs"}, `<r id="42"><a>x</a></r>`},
		{"grouped prefixed attrs", map[string]any{"r": map[string]any{"attrs": map[string]any{"@_id": 42}, "a": "x"}}, BuilderOptions{IgnoreAttributes: Bool(false), AttributesGroupName: "attrs"}, `<r id="42"><a>x</a></r>`},
		{"empty", map[string]any{"r": map[string]any{"a": "", "b": nil, "c": map[string]any{}}}, BuilderOptions{SuppressEmptyNode: true}, "<r><a/><b/><c/></r>"},
		{"format array", map[string]any{"r": map[string]any{"x": []any{1, 2}}}, BuilderOptions{Format: true}, "<r>\n  <x>1</x>\n  <x>2</x>\n</r>\n"},
		{"ordered", []any{map[string]any{"r": []any{map[string]any{"#text": "x"}, map[string]any{"a": []any{}}, map[string]any{"#text": "y"}}}}, BuilderOptions{PreserveOrder: true}, "<r>x<a></a>y</r>"},
		{"declaration", map[string]any{"?xml": map[string]any{"@_version": "1.0", "@_encoding": "utf-8"}, "r": true}, BuilderOptions{IgnoreAttributes: Bool(false)}, `<?xml version="1.0" encoding="utf-8"?><r>true</r>`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := NewBuilder(tt.opts).Build(tt.value)
			if err != nil {
				t.Fatal(err)
			}
			if got != tt.want {
				t.Fatalf("got %q, want %q", got, tt.want)
			}
		})
	}
}

func TestBuilderFailures(t *testing.T) {
	cycle := map[string]any{}
	cycle["nested"] = cycle
	tests := []struct {
		value any
		opts  BuilderOptions
	}{
		{map[string]any{"a": 1, "b": 2}, BuilderOptions{}},
		{map[string]any{"a b": "x"}, BuilderOptions{}},
		{map[string]any{"a": "invalid\x00"}, BuilderOptions{}},
		{map[string]any{"r": cycle}, BuilderOptions{MaxDepth: 8}},
		{map[string]any{"r": strings.Repeat("x", 20)}, BuilderOptions{MaxBytes: 10}},
		{map[string]any{"r": map[string]any{"@_a b": 1}}, BuilderOptions{IgnoreAttributes: Bool(false)}},
		{map[string]any{"r": map[string]any{"attrs": map[string]any{"a": 1, "@_a": 2}}}, BuilderOptions{IgnoreAttributes: Bool(false), AttributesGroupName: "attrs"}},
		{[]any{map[string]any{"r": []any{}, "x": []any{}}}, BuilderOptions{PreserveOrder: true}},
	}
	for i, tt := range tests {
		if got, err := NewBuilder(tt.opts).Build(tt.value); err == nil || got != "" {
			t.Fatalf("case %d expected error without XML; got %q, %v", i, got, err)
		}
	}
}

func TestOrderedRoundTrip(t *testing.T) {
	input := `<?xml version="1.0"?><r id="1">before<a>2</a><b/>after<a>3</a></r>`
	parser := NewParser(ParserOptions{PreserveOrder: true, IgnoreAttributes: Bool(false)})
	builder := NewBuilder(BuilderOptions{PreserveOrder: true, IgnoreAttributes: Bool(false), SuppressEmptyNode: true})
	before, err := parser.Parse(input)
	if err != nil {
		t.Fatal(err)
	}
	output, err := builder.Build(before)
	if err != nil {
		t.Fatal(err)
	}
	after, err := parser.Parse(output)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(before, after) {
		t.Fatalf("round trip changed values: %v vs %v", before, after)
	}
}

func TestConcurrentReuse(t *testing.T) {
	p := NewParser(ParserOptions{IgnoreAttributes: Bool(false)})
	b := NewBuilder(BuilderOptions{IgnoreAttributes: Bool(false)})
	var wg sync.WaitGroup
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			got, err := p.Parse(`<r id="1">x</r>`)
			if err != nil {
				t.Error(err)
				return
			}
			result, err := b.Build(got)
			if err != nil || result != `<r id="1">x</r>` {
				t.Errorf("got %v, %v", result, err)
			}
		}()
	}
	wg.Wait()
}

func FuzzParseNoPanic(f *testing.F) {
	f.Add("<root/>")
	f.Add("<r id=\"1\">text</r>")
	f.Add("<r><a></r>")
	f.Fuzz(func(t *testing.T, input string) {
		p := NewParser(ParserOptions{MaxBytes: 65536, MaxDepth: 64, MaxNodes: 4096})
		_, _ = p.Parse(input)
	})
}
