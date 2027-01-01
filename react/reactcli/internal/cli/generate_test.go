package cli

import (
	"strings"
	"testing"
)

func TestPropIdentifierValidation(t *testing.T) {
	for _, tc := range []struct {
		name  string
		props []string
		state bool
	}{
		{"empty identifier", []string{"@"}, false},
		{"keyword", []string{"type"}, false},
		{"duplicate identifiers", []string{"foo-bar", "foo_bar"}, false},
		{"parameter conflict", []string{"props"}, false},
		{"import conflict", []string{"react"}, false},
		{"state conflict", []string{"value"}, true},
		{"setter conflict", []string{"setValue"}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := parsePropSpecs(tc.props, tc.state); err == nil {
				t.Fatal("expected validation error")
			}
		})
	}
	got, err := parsePropSpecs([]string{"name:string", "value:int"}, false)
	if err != nil || len(got) != 2 || !strings.Contains(got[1].Field, "value") {
		t.Fatalf("unexpected valid specs: %v, %v", got, err)
	}
}
