package dotenv

import (
	"reflect"
	"strings"
	"testing"
)

func TestParse(t *testing.T) {
	got := Parse("A=1\nexport B=\"line\\nline\"\nC='x # y'\nA=last\n")
	want := map[string]string{"A": "last", "B": "line\nline", "C": "x # y"}
	if !reflect.DeepEqual(got, want) {
		t.Fatal(got)
	}
}
func TestRead(t *testing.T) {
	got, e := Read(strings.NewReader("A=x\r\nB = y # comment"))
	if e != nil || got["B"] != "y" {
		t.Fatal(got, e)
	}
}
func TestNoEnvChange(t *testing.T) {
	if Parse("X: a")["X"] != "a" {
		t.Fatal("colon")
	}
}
