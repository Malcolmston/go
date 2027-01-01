package papaparse

import (
	"reflect"
	"testing"
)

func TestQuotedRoundtrip(t *testing.T) {
	rows := [][]string{{"name", "amount"}, {"a,b", "1"}, {"multi\nline", `he said "hi"`}}
	s, e := Unparse(rows, Options{})
	if e != nil {
		t.Fatal(e)
	}
	got, e := Parse(s, Options{})
	if e != nil || !reflect.DeepEqual(rows, got) {
		t.Fatal(got, e)
	}
}
func TestDelimiters(t *testing.T) {
	got, e := Parse("a;b\r\nc;d\r\n", Options{Delimiter: ';', SkipEmptyLines: true})
	if e != nil || len(got) != 2 || got[1][0] != "c" {
		t.Fatal(got, e)
	}
}
func TestMalformed(t *testing.T) {
	if _, e := Parse(`"no end`, Options{}); e == nil {
		t.Fatal("expected failure")
	}
}
