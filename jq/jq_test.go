package jq

import (
	"errors"
	"strings"
	"testing"
)

// runProgram compiles and runs prog against the JSON text input and returns the
// outputs as compact JSON strings joined by a space.
func runProgram(t *testing.T, prog, input string) (string, error) {
	t.Helper()
	var in any
	if input != "" {
		v, err := Unmarshal([]byte(input))
		if err != nil {
			t.Fatalf("bad test input %q: %v", input, err)
		}
		in = v
	}
	out, err := Eval(prog, in)
	if err != nil {
		return "", err
	}
	parts := make([]string, len(out))
	for i, o := range out {
		b, err := Marshal(o)
		if err != nil {
			return "", err
		}
		parts[i] = string(b)
	}
	return strings.Join(parts, " "), nil
}

type progCase struct {
	prog  string
	input string
	want  string
}

func runCases(t *testing.T, cases []progCase) {
	t.Helper()
	for _, c := range cases {
		got, err := runProgram(t, c.prog, c.input)
		if err != nil {
			t.Errorf("%s | input %s: unexpected error: %v", c.prog, c.input, err)
			continue
		}
		if got != c.want {
			t.Errorf("%s | input %s:\n got %s\nwant %s", c.prog, c.input, got, c.want)
		}
	}
}

func TestLexerLiterals(t *testing.T) {
	runCases(t, []progCase{
		{`1`, `null`, `1`},
		{`-1`, `null`, `-1`},
		{`1.5`, `null`, `1.5`},
		{`1e3`, `null`, `1000`},
		{`1E+2`, `null`, `100`},
		{`true, false, null`, `null`, `true false null`},
		{`"plain"`, `null`, `"plain"`},
		{`"esc: \" \\ \/ \b \f \n \r \t"`, `null`, `"esc: \" \\ / \b \f \n \r \t"`},
		{`"\u03bc"`, `null`, `"μ"`},
		{`"\ud83d\ude00"`, `null`, `"😀"`},
		{`. # trailing comment`, `1`, `1`},
		{"# leading comment\n.", `2`, `2`},
		{`"a\("b")c"`, `null`, `"abc"`},
		{`"\(1+1)"`, `null`, `"2"`},
		{`"\("\(1)")"`, `null`, `"1"`},
		{`"x\(.a)y"`, `{"a":[1,2]}`, `"x[1,2]y"`},
	})
}

func TestParserPrecedence(t *testing.T) {
	runCases(t, []progCase{
		{`1 + 2 * 3`, `null`, `7`},
		{`(1 + 2) * 3`, `null`, `9`},
		{`1 - 2 - 3`, `null`, `-4`},
		{`2 * 3 % 4`, `null`, `2`},
		{`1 < 2 and 2 < 3`, `null`, `true`},
		{`false or true and false`, `null`, `false`},
		{`[1,2] | .[0], .[1]`, `null`, `1 2`},
		{`[(1,2) + (10,20)]`, `null`, `[11,12,21,22]`},
		{`1 + 2 as $x | $x`, `null`, `3`},
		{`[.[] | select(. > 1) | . * 2]`, `[1,2,3]`, `[4,6]`},
		{`-(1+2)`, `null`, `-3`},
		{`1 as $x | 2 as $y | $x + $y`, `null`, `3`},
		{`[if . then "y" else "n" end]`, `true`, `["y"]`},
		{`if . == 1 then "a" elif . == 2 then "b" else "c" end`, `2`, `"b"`},
		{`if . then "y" end`, `false`, `false`},
		{`[.[] | if . then 1 else 2 end?]`, `[true]`, `[1]`},
	})
}

func TestIdentityAndIndexing(t *testing.T) {
	runCases(t, []progCase{
		{`.`, `{"a":1}`, `{"a":1}`},
		{`.a`, `{"a":1}`, `1`},
		{`.a.b`, `{"a":{"b":2}}`, `2`},
		{`.["a"]`, `{"a":1}`, `1`},
		{`."a"`, `{"a":1}`, `1`},
		{`.a?`, `1`, ``},
		{`.[0]`, `[9,8]`, `9`},
		{`.[-1]`, `[9,8]`, `8`},
		{`.[5]`, `[9,8]`, `null`},
		{`.[1:3]`, `[0,1,2,3,4]`, `[1,2]`},
		{`.[:2]`, `[0,1,2]`, `[0,1]`},
		{`.[2:]`, `[0,1,2]`, `[2]`},
		{`.[1:3]`, `"abcdef"`, `"bc"`},
		{`.[-2:]`, `[0,1,2]`, `[1,2]`},
		{`[.[]]`, `[1,2]`, `[1,2]`},
		{`[.[]]`, `{"b":2,"a":1}`, `[1,2]`},
		{`[.[]?]`, `3`, `[]`},
		{`[..]`, `{"a":[1]}`, `[{"a":[1]},[1],1]`},
		{`.a.b.c`, `{}`, `null`},
	})
}

func TestGeneratorsAndControlFlow(t *testing.T) {
	runCases(t, []progCase{
		{`empty`, `1`, ``},
		{`1,2,3`, `null`, `1 2 3`},
		{`[range(3)]`, `null`, `[0,1,2]`},
		{`[range(1;4)]`, `null`, `[1,2,3]`},
		{`[range(0;10;3)]`, `null`, `[0,3,6,9]`},
		{`[range(3;0;-1)]`, `null`, `[3,2,1]`},
		{`[limit(2; 1,2,3)]`, `null`, `[1,2]`},
		{`[limit(0; 1,2)]`, `null`, `[]`},
		{`[first(range(10))]`, `null`, `[0]`},
		{`[last(range(3))]`, `null`, `[2]`},
		{`[first(empty)]`, `null`, `[]`},
		{`[while(. < 20; . * 2)]`, `1`, `[1,2,4,8,16]`},
		{`until(. > 20; . * 2)`, `1`, `32`},
		{`[limit(3; repeat(.*2))]`, `1`, `[1,2,4]`},
		{`[recurse(if . < 3 then .+1 else empty end)]`, `0`, `[0,1,2,3]`},
		{`label $out | 1, break $out, 2`, `null`, `1`},
		{`[.[] | select(. % 2 == 0)]`, `[1,2,3,4]`, `[2,4]`},
		{`reduce .[] as $x (0; . + $x)`, `[1,2,3]`, `6`},
		{`[foreach .[] as $x (0; . + $x)]`, `[1,2,3]`, `[1,3,6]`},
		{`[foreach .[] as $x (0; . + $x; [$x, .])]`, `[1,2]`, `[[1,1],[2,3]]`},
		{`isempty(empty), isempty(1)`, `null`, `true false`},
	})
}

func TestDestructuring(t *testing.T) {
	runCases(t, []progCase{
		{`. as [$a, $b] | $a + $b`, `[1,2]`, `3`},
		{`. as [$a, [$b, $c]] | [$a,$b,$c]`, `[1,[2,3]]`, `[1,2,3]`},
		{`. as {$a} | $a`, `{"a":7}`, `7`},
		{`. as {a: $x} | $x`, `{"a":7}`, `7`},
		{`. as {"a": $x} | $x`, `{"a":7}`, `7`},
		{`. as {$a, $b} | [$a,$b]`, `{"a":1,"b":2}`, `[1,2]`},
		{`. as [$a] ?// $a | $a`, `3`, `3`},
		{`. as [$a] ?// $a | $a`, `[9]`, `9`},
		{`[(1,2) as $x | $x * 10]`, `null`, `[10,20]`},
		{`. as {a: [$x, $y]} | [$x,$y]`, `{"a":[1,2]}`, `[1,2]`},
	})
}

func TestFunctionsAndClosures(t *testing.T) {
	runCases(t, []progCase{
		{`def f: . + 1; f`, `1`, `2`},
		{`def f(x): x + x; f(2)`, `null`, `4`},
		{`def f(g): g, g; [f(1,2)]`, `null`, `[1,2,1,2]`},
		{`def f($v): $v + 1; f(2)`, `null`, `3`},
		{`def fact: if . <= 1 then 1 else . * (. - 1 | fact) end; fact`, `5`, `120`},
		{`def add2(a; b): a + b; add2(1; 2)`, `null`, `3`},
		{`def outer: def inner: 2; inner * 3; outer`, `null`, `6`},
		{`2 as $x | def f: $x; 3 as $x | f`, `null`, `2`},
		{`def f: .+1; [1,2] | map(f)`, `null`, `[2,3]`},
	})
}

func TestPathsAndAssignment(t *testing.T) {
	runCases(t, []progCase{
		{`path(.a[0].b)`, `null`, `["a",0,"b"]`},
		{`[path(.a, .b)]`, `null`, `[["a"],["b"]]`},
		{`[path(.[])]`, `[1,2]`, `[[0],[1]]`},
		{`getpath(["a","b"])`, `{"a":{"b":5}}`, `5`},
		{`setpath(["a"]; 9)`, `{}`, `{"a":9}`},
		{`delpaths([["a"],["b"]])`, `{"a":1,"b":2,"c":3}`, `{"c":3}`},
		{`del(.a)`, `{"a":1,"b":2}`, `{"b":2}`},
		{`del(.[0])`, `[1,2,3]`, `[2,3]`},
		{`del(.[] | select(. == 2))`, `[1,2,3]`, `[1,3]`},
		{`.a = 5`, `{"a":1}`, `{"a":5}`},
		{`.a |= . + 1`, `{"a":1}`, `{"a":2}`},
		{`.a += 2`, `{"a":1}`, `{"a":3}`},
		{`.a -= 1`, `{"a":3}`, `{"a":2}`},
		{`.a *= 2`, `{"a":3}`, `{"a":6}`},
		{`.a /= 2`, `{"a":6}`, `{"a":3}`},
		{`.a %= 2`, `{"a":7}`, `{"a":1}`},
		{`.a //= 5`, `{"a":null}`, `{"a":5}`},
		{`.a //= 5`, `{"a":1}`, `{"a":1}`},
		{`(.a, .b) = 1`, `{}`, `{"a":1,"b":1}`},
		{`.[] |= . * 2`, `[1,2]`, `[2,4]`},
		{`.a[1] = 9`, `{"a":[0,1]}`, `{"a":[0,9]}`},
		{`.a.b = 1`, `null`, `{"a":{"b":1}}`},
		{`[paths]`, `{"a":[1]}`, `[["a"],["a",0]]`},
		{`[leaf_paths]`, `{"a":[1]}`, `[["a",0]]`},
		{`.[1:2] = ["x"]`, `[1,2,3]`, `[1,"x",3]`},
		{`.a |= empty`, `{"a":1,"b":2}`, `{"b":2}`},
		{`to_entries`, `{"a":1}`, `[{"key":"a","value":1}]`},
		{`from_entries`, `[{"key":"a","value":1}]`, `{"a":1}`},
		{`with_entries(.value += 1)`, `{"a":1}`, `{"a":2}`},
	})
}

func TestAlternativeAndTry(t *testing.T) {
	runCases(t, []progCase{
		{`.a // "d"`, `{"a":1}`, `1`},
		{`.a // "d"`, `{}`, `"d"`},
		{`.a // "d"`, `{"a":null}`, `"d"`},
		{`.a // "d"`, `{"a":false}`, `"d"`},
		{`(error("x")) // "d"`, `null`, `"d"`},
		{`[(1,null,2) // "d"]`, `null`, `[1,2]`},
		{`try error("boom") catch .`, `null`, `"boom"`},
		{`try error({a:1}) catch .a`, `null`, `1`},
		{`[.[] | (.a)?]`, `[{"a":1},2]`, `[1]`},
		{`[.[] | try .a]`, `[{"a":1},2]`, `[1]`},
		{`try (1,error("e"),3) catch "c"`, `null`, `1 "c"`},
		{`[1,2] | try .[] catch "c"`, `null`, `1 2`},
	})
}

func TestBuiltinSweep(t *testing.T) {
	runCases(t, []progCase{
		{`length`, `"abc"`, `3`},
		{`length`, `[1,2]`, `2`},
		{`length`, `{"a":1}`, `1`},
		{`length`, `null`, `0`},
		{`length`, `-5`, `5`},
		{`utf8bytelength`, `"μ"`, `2`},
		{`keys`, `{"b":1,"a":2}`, `["a","b"]`},
		{`keys_unsorted`, `{"b":1,"a":2}`, `["a","b"]`},
		{`values`, `1`, `1`},
		{`has("a")`, `{"a":1}`, `true`},
		{`has(1)`, `[1,2]`, `true`},
		{`"a" | in({"a":1})`, `null`, `true`},
		{`map(.+1)`, `[1,2]`, `[2,3]`},
		{`map_values(.+1)`, `{"a":1}`, `{"a":2}`},
		{`type`, `[]`, `"array"`},
		{`[.[] | type]`, `[null,true,1,"a",[],{}]`, `["null","boolean","number","string","array","object"]`},
		{`sort`, `[3,1,2]`, `[1,2,3]`},
		{`sort`, `[null,false,true,1,"a",[],{}]`, `[null,false,true,1,"a",[],{}]`},
		{`sort_by(-.)`, `[1,3,2]`, `[3,2,1]`},
		{`sort_by(.a)`, `[{"a":2},{"a":1}]`, `[{"a":1},{"a":2}]`},
		{`group_by(. % 2)`, `[1,2,3,4]`, `[[2,4],[1,3]]`},
		{`unique`, `[3,1,3,2]`, `[1,2,3]`},
		{`unique_by(length)`, `["a","bb","c"]`, `["a","bb"]`},
		{`min, max`, `[3,1,2]`, `1 3`},
		{`min_by(.a).a, max_by(.a).a`, `[{"a":3},{"a":1}]`, `1 3`},
		{`add`, `[1,2,3]`, `6`},
		{`add`, `[]`, `null`},
		{`add`, `["a","b"]`, `"ab"`},
		{`any, all`, `[true,false]`, `true false`},
		{`any(. > 2), all(. > 0)`, `[1,2,3]`, `true true`},
		{`floor, ceil, round`, `1.4`, `1 2 1`},
		{`sqrt`, `9`, `3`},
		{`pow(2; 10)`, `null`, `1024`},
		{`fabs`, `-3`, `3`},
		{`tostring`, `[1,"a"]`, `"[1,\"a\"]"`},
		{`tostring`, `"a"`, `"a"`},
		{`tonumber`, `"1.5"`, `1.5`},
		{`tojson`, `{"a":1}`, `"{\"a\":1}"`},
		{`fromjson`, `"[1,2]"`, `[1,2]`},
		{`ascii_downcase, ascii_upcase`, `"AbC"`, `"abc" "ABC"`},
		{`explode`, `"ab"`, `[97,98]`},
		{`implode`, `[97,98]`, `"ab"`},
		{`split(",")`, `"a,b"`, `["a","b"]`},
		{`join("-")`, `["a","b"]`, `"a-b"`},
		{`join("-")`, `["a",null,1]`, `"a--1"`},
		{`ltrimstr("ab")`, `"abc"`, `"c"`},
		{`rtrimstr("bc")`, `"abc"`, `"a"`},
		{`startswith("ab"), endswith("bc")`, `"abc"`, `true true`},
		{`test("^a")`, `"abc"`, `true`},
		{`test("A"; "i")`, `"abc"`, `true`},
		{`match("b").offset`, `"abc"`, `1`},
		{`[match("[ab]"; "g").string]`, `"abc"`, `["a","b"]`},
		{`capture("(?<x>a)(?<y>b)")`, `"ab"`, `{"x":"a","y":"b"}`},
		{`sub("a"; "X")`, `"banana"`, `"bXnana"`},
		{`gsub("a"; "X")`, `"banana"`, `"bXnXnX"`},
		{`gsub("(?<c>[ab])"; "<\(.c)>")`, `"ab"`, `"<a><b>"`},
		{`[scan("[a-z]+")]`, `"ab cd"`, `["ab","cd"]`},
		{`[splits(", *")]`, `"a, b,c"`, `["a","b","c"]`},
		{`contains("bc")`, `"abcd"`, `true`},
		{`contains({a:1})`, `{"a":1,"b":2}`, `true`},
		{`inside([1,2,3])`, `[1,3]`, `true`},
		{`index("b"), rindex("b")`, `"abcb"`, `1 3`},
		{`indices("b")`, `"abcb"`, `[1,3]`},
		{`indices([1,2])`, `[0,1,2,1,2]`, `[1,3]`},
		{`flatten`, `[1,[2,[3]]]`, `[1,2,3]`},
		{`flatten(1)`, `[1,[2,[3]]]`, `[1,2,[3]]`},
		{`reverse`, `[1,2,3]`, `[3,2,1]`},
		{`reverse`, `"abc"`, `"cba"`},
		{`isnan, isinfinite`, `1`, `false false`},
		{`infinite > 1e308, (nan | isnan)`, `null`, `true true`},
		{`env | type`, `null`, `"object"`},
		{`$ENV | type`, `null`, `"object"`},
		{`now | type`, `null`, `"number"`},
		{`1425599531 | todate`, `null`, `"2015-03-05T23:52:11Z"`},
		{`"2015-03-05T23:52:11Z" | fromdate`, `null`, `1425599531`},
		{`1425599531 | gmtime | mktime`, `null`, `1425599531`},
		{`0 | strftime("%Y-%m-%d")`, `null`, `"1970-01-01"`},
		{`walk(if type == "number" then . + 1 else . end)`, `{"a":[1]}`, `{"a":[2]}`},
		{`[combinations]`, `[[1,2],[3]]`, `[[1,3],[2,3]]`},
		{`transpose`, `[[1,2],[3]]`, `[[1,3],[2,null]]`},
		{`input_line_number`, `null`, `0`},
		{`[.[] | numbers]`, `[1,"a",null]`, `[1]`},
		{`[.[] | strings]`, `[1,"a"]`, `["a"]`},
		{`[.[] | scalars]`, `[1,[2]]`, `[1]`},
		{`nth(1; range(5))`, `null`, `1`},
		{`[.[] | tostream?] | length > 0`, `{"a":1}`, `true`},
		{`abs`, `-3`, `3`},
		{`toarray`, `1`, `[1]`},
		{`trim`, `"  a  "`, `"a"`},
		{`pick(.a)`, `{"a":1,"b":2}`, `{"a":1}`},
		{`INDEX(.id)`, `[{"id":"x"}]`, `{"x":{"id":"x"}}`},
		{`bsearch(2)`, `[1,2,3]`, `1`},
	})
}

func TestFormatStrings(t *testing.T) {
	runCases(t, []progCase{
		{`@text`, `[1]`, `"[1]"`},
		{`@json`, `{"a":1}`, `"{\"a\":1}"`},
		{`@base64`, `"hi"`, `"aGk="`},
		{`@base64d`, `"aGk="`, `"hi"`},
		{`@csv`, `[1,"a,b",null,true]`, `"1,\"a,b\",,true"`},
		{`@tsv`, `["a\tb","c"]`, `"a\\tb\tc"`},
		{`@html`, `"<a href='x'>&</a>"`, `"&lt;a href=&#39;x&#39;&gt;&amp;&lt;/a&gt;"`},
		{`@uri`, `"a b/c"`, `"a%20b%2Fc"`},
		{`@sh`, `"it's"`, `"'it'\\''s'"`},
		{`@sh`, `["a","b"]`, `"'a' 'b'"`},
		{`@base64 "v=\(.)"`, `"hi"`, `"v=aGk="`},
		{`@uri "?q=\(.)"`, `"a b"`, `"?q=a%20b"`},
		{`@json "x=\(.)"`, `[1]`, `"x=[1]"`},
	})
}

func TestObjectAndArrayConstruction(t *testing.T) {
	runCases(t, []progCase{
		{`{a: 1}`, `null`, `{"a":1}`},
		{`{"a": 1}`, `null`, `{"a":1}`},
		{`{a}`, `{"a":1,"b":2}`, `{"a":1}`},
		{`{a, b}`, `{"a":1,"b":2}`, `{"a":1,"b":2}`},
		{`{(.k): .v}`, `{"k":"x","v":1}`, `{"x":1}`},
		{`1 as $x | {$x}`, `null`, `{"x":1}`},
		{`[{a: (1,2)}]`, `null`, `[{"a":1},{"a":2}]`},
		{`{if: 1}`, `null`, `{"if":1}`},
		{`{a: .b | .c}`, `{"b":{"c":3}}`, `{"a":3}`},
		{`[]`, `null`, `[]`},
		{`[1, 2]`, `null`, `[1,2]`},
		{`[.[] | . * 2]`, `[1,2]`, `[2,4]`},
		{`$__loc__.line`, `null`, `1`},
	})
}

func TestArithmeticSemantics(t *testing.T) {
	runCases(t, []progCase{
		{`1 + null, null + 1, null + null`, `null`, `1 1 null`},
		{`"a" + "b"`, `null`, `"ab"`},
		{`[1] + [2]`, `null`, `[1,2]`},
		{`{"a":1} + {"b":2}`, `null`, `{"a":1,"b":2}`},
		{`{"a":1} + {"a":2}`, `null`, `{"a":2}`},
		{`{"a":{"b":1}} * {"a":{"c":2}}`, `null`, `{"a":{"b":1,"c":2}}`},
		{`[1,2,3] - [2]`, `null`, `[1,3]`},
		{`"ab" * 2`, `null`, `"abab"`},
		{`"ab" * -1`, `null`, `null`},
		{`"a,b" / ","`, `null`, `["a","b"]`},
		{`10 / 4`, `null`, `2.5`},
		{`7 % 3, -7 % 3`, `null`, `1 -1`},
		{`1 == 1.0, "a" < "b", [1] < [2], null < false`, `null`, `true true true true`},
		{`[1,2] == [1,2]`, `null`, `true`},
		{`{"a":1} == {"a":1}`, `null`, `true`},
		{`1 != 2`, `null`, `true`},
		{`false and error("x")`, `null`, `false`},
		{`true or error("x")`, `null`, `true`},
		{`[.[] | not]`, `[true,false,null,1]`, `[false,true,true,false]`},
	})
}

func TestNumberFormatting(t *testing.T) {
	cases := []struct{ in, want string }{
		{`1`, "1"},
		{`1.0`, "1"},
		{`-0.5`, "-0.5"},
		{`0.1 + 0.2`, "0.30000000000000004"},
		{`1/3`, "0.3333333333333333"},
		{`1e15 + 0`, "1000000000000000"},
		{`1e16 + 0`, "1e+16"},
		{`1e-5 + 0`, "1e-05"},
		{`1e-4 + 0`, "0.0001"},
		{`infinite`, "1.7976931348623157e+308"},
		{`-infinite`, "-1.7976931348623157e+308"},
		{`nan`, "null"},
	}
	for _, c := range cases {
		got, err := runProgram(t, c.in, `null`)
		if err != nil {
			t.Errorf("%s: %v", c.in, err)
			continue
		}
		if got != c.want {
			t.Errorf("%s: got %s want %s", c.in, got, c.want)
		}
	}
}

func TestMarshalUnmarshal(t *testing.T) {
	v, err := Unmarshal([]byte(`{"b":[1,2],"a":"x"}`))
	if err != nil {
		t.Fatal(err)
	}
	m, ok := v.(map[string]any)
	if !ok {
		t.Fatalf("got %T, want map[string]any", v)
	}
	if _, ok := m["b"].([]any); !ok {
		t.Fatalf("array decoded as %T", m["b"])
	}
	b, err := Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	if string(b) != `{"a":"x","b":[1,2]}` {
		t.Fatalf("Marshal = %s", b)
	}
	// A byte order mark is tolerated.
	if _, err := Unmarshal([]byte("\xef\xbb\xbf1")); err != nil {
		t.Fatalf("BOM: %v", err)
	}
	if _, err := Unmarshal([]byte(`{`)); err == nil {
		t.Fatal("want an error for malformed JSON")
	}
	// jq does not escape HTML-significant characters.
	b, _ = Marshal("<&>")
	if string(b) != `"<&>"` {
		t.Fatalf("Marshal(%q) = %s", "<&>", b)
	}
}

func TestCompileErrors(t *testing.T) {
	for _, prog := range []string{
		`.a |`,
		`(`,
		`{a:`,
		`if . then 1`,
		`"unterminated`,
		`1 +`,
		`def f: 1`,
		`.[`,
		`$nope`,
		`nosuchfunction`,
		`nosuchfunction(1; 2)`,
		`break $nope`,
	} {
		_, err := Compile(prog)
		if err == nil {
			// Undefined names are reported when the program runs, since a
			// variable may still be supplied by WithVariables.
			q := MustCompile(prog)
			if _, err = q.Run(nil); err == nil {
				t.Errorf("%s: want a compile error", prog)
				continue
			}
		}
		if !errors.Is(err, ErrCompile) {
			t.Errorf("%s: error %v does not match ErrCompile", prog, err)
		}
		var ce *CompileError
		if !errors.As(err, &ce) {
			t.Errorf("%s: error %v is not a *CompileError", prog, err)
			continue
		}
		if ce.Msg == "" {
			t.Errorf("%s: empty message", prog)
		}
	}
}

func TestCompileErrorFields(t *testing.T) {
	_, err := Compile(".a | @")
	var ce *CompileError
	if !errors.As(err, &ce) {
		t.Fatalf("got %v", err)
	}
	if ce.Program != ".a | @" {
		t.Errorf("Program = %q", ce.Program)
	}
	if ce.Offset < 0 || ce.Offset > len(ce.Program) {
		t.Errorf("Offset = %d", ce.Offset)
	}
	if !strings.Contains(ce.Error(), "syntax error") {
		t.Errorf("Error() = %q", ce.Error())
	}
}

func TestRuntimeErrors(t *testing.T) {
	cases := []struct {
		prog    string
		input   string
		isType  bool
		wantMsg string
	}{
		{`1 + {}`, `null`, true, "cannot be added"},
		{`.a`, `1`, true, "Cannot index number"},
		{`.[]`, `1`, true, "Cannot iterate over number"},
		{`error("boom")`, `null`, false, "boom"},
		{`1/0`, `null`, true, "divisor is zero"},
		{`path(1 + 1)`, `null`, true, "Invalid path expression"},
		{`"a" | tonumber`, `null`, true, "cannot be parsed as a number"},
	}
	for _, c := range cases {
		_, err := Eval(c.prog, mustUnmarshal(t, c.input))
		if err == nil {
			t.Errorf("%s: want an error", c.prog)
			continue
		}
		if !errors.Is(err, ErrRuntime) {
			t.Errorf("%s: %v does not match ErrRuntime", c.prog, err)
		}
		if c.isType && !errors.Is(err, ErrType) {
			t.Errorf("%s: %v does not match ErrType", c.prog, err)
		}
		var re *RuntimeError
		if !errors.As(err, &re) {
			t.Errorf("%s: %v is not a *RuntimeError", c.prog, err)
			continue
		}
		if !strings.Contains(re.Msg, c.wantMsg) {
			t.Errorf("%s: message %q does not contain %q", c.prog, re.Msg, c.wantMsg)
		}
	}
}

func TestRuntimeErrorValue(t *testing.T) {
	_, err := Eval(`error({code: 42})`, nil)
	var re *RuntimeError
	if !errors.As(err, &re) {
		t.Fatalf("got %v", err)
	}
	v, ok := re.Value()
	if !ok {
		t.Fatal("Value reported no value")
	}
	m, ok := v.(map[string]any)
	if !ok || m["code"] != float64(42) {
		t.Fatalf("Value = %#v", v)
	}
}

func mustUnmarshal(t *testing.T, s string) any {
	t.Helper()
	if s == "" {
		return nil
	}
	v, err := Unmarshal([]byte(s))
	if err != nil {
		t.Fatalf("bad input %q: %v", s, err)
	}
	return v
}

func TestWithVariables(t *testing.T) {
	q, err := Compile(`$x + $y.a`)
	if err != nil {
		t.Fatal(err)
	}
	q = q.WithVariables(map[string]any{
		"x": float64(1),
		"y": map[string]any{"a": float64(2)},
	})
	out, err := q.Run(nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(out) != 1 || out[0] != float64(3) {
		t.Fatalf("got %#v", out)
	}
	// The original query is unchanged.
	if _, err := MustCompile(`$x`).Run(nil); err == nil {
		t.Fatal("want an error for an unbound variable")
	}
}

func TestRunFuncStops(t *testing.T) {
	q := MustCompile(`range(1000000)`)
	stop := errors.New("stop")
	n := 0
	err := q.RunFunc(nil, func(any) error {
		n++
		if n == 3 {
			return stop
		}
		return nil
	})
	if !errors.Is(err, stop) {
		t.Fatalf("got %v, want stop", err)
	}
	if n != 3 {
		t.Fatalf("callback ran %d times", n)
	}
}

func TestStepLimit(t *testing.T) {
	q := MustCompile(`[repeat(.)]`)
	if _, err := q.Run(float64(1)); !errors.Is(err, ErrStepLimit) {
		t.Fatalf("got %v, want ErrStepLimit", err)
	}
	// The program cannot swallow the budget with its own try/catch.
	q = MustCompile(`try [repeat(.)] catch "caught"`)
	if _, err := q.Run(float64(1)); !errors.Is(err, ErrStepLimit) {
		t.Fatalf("got %v, want ErrStepLimit", err)
	}
	// A smaller budget trips sooner.
	small := MustCompile(`[range(100000)]`).WithMaxSteps(100)
	if _, err := small.Run(nil); !errors.Is(err, ErrStepLimit) {
		t.Fatalf("got %v, want ErrStepLimit", err)
	}
}

func TestBreakOutsideLabel(t *testing.T) {
	q := MustCompile(`label $a | 1, break $a`)
	if _, err := q.Run(nil); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestQueryIsReusableAndConcurrent(t *testing.T) {
	q := MustCompile(`.a + 1`)
	for i := 0; i < 3; i++ {
		out, err := q.Run(map[string]any{"a": float64(i)})
		if err != nil {
			t.Fatal(err)
		}
		if out[0] != float64(i+1) {
			t.Fatalf("run %d: got %v", i, out[0])
		}
	}
	done := make(chan error, 4)
	for i := 0; i < 4; i++ {
		go func() {
			_, err := q.Run(map[string]any{"a": float64(1)})
			done <- err
		}()
	}
	for i := 0; i < 4; i++ {
		if err := <-done; err != nil {
			t.Fatal(err)
		}
	}
}

func TestString(t *testing.T) {
	if got := MustCompile(".a").String(); got != ".a" {
		t.Fatalf("String() = %q", got)
	}
}

func TestRegexUnsupportedConstructs(t *testing.T) {
	// RE2 has no backreferences; the failure must be an ordinary runtime error
	// rather than a panic.
	_, err := Eval(`test("(a)\\1")`, "aa")
	if err == nil {
		t.Fatal("want an error for a backreference")
	}
	if !errors.Is(err, ErrRuntime) {
		t.Fatalf("got %v", err)
	}
}

func TestSortStability(t *testing.T) {
	got, err := runProgram(t, `sort_by(.k)`, `[{"k":1,"i":0},{"k":1,"i":1},{"k":0,"i":2}]`)
	if err != nil {
		t.Fatal(err)
	}
	want := `[{"i":2,"k":0},{"i":0,"k":1},{"i":1,"k":1}]`
	if got != want {
		t.Fatalf("got %s want %s", got, want)
	}
}

func TestDeepRecursionIsBounded(t *testing.T) {
	q := MustCompile(`def f: f; f`)
	if _, err := q.Run(nil); !errors.Is(err, ErrStepLimit) {
		t.Fatalf("got %v, want ErrStepLimit", err)
	}
}
