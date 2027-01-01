package micromatch_test

import (
	"encoding/json"
	"github.com/malcolmston/micromatch/internal/paritycase"
	"os"
	"reflect"
	"testing"
)

func TestRecordedOracle(t *testing.T) {
	var x struct {
		Cases []struct {
			ID    string
			Input json.RawMessage
		}
	}
	var expected []any
	data, e := os.ReadFile("parity/cases.json")
	if e != nil {
		t.Fatal(e)
	}
	if e = json.Unmarshal(data, &x); e != nil {
		t.Fatal(e)
	}
	data, e = os.ReadFile("parity/expected.json")
	if e != nil {
		t.Fatal(e)
	}
	if e = json.Unmarshal(data, &expected); e != nil {
		t.Fatal(e)
	}
	if len(x.Cases) != len(expected) {
		t.Fatal("case count mismatch")
	}
	for n, c := range x.Cases {
		t.Run(c.ID, func(t *testing.T) {
			v, e := paritycase.Eval(c.Input)
			r := map[string]any{"ok": e == nil}
			if e == nil {
				r["value"] = v
			}
			b, e := json.Marshal(r)
			if e != nil {
				t.Fatal(e)
			}
			var normalized any
			if e = json.Unmarshal(b, &normalized); e != nil {
				t.Fatal(e)
			}
			if !reflect.DeepEqual(normalized, expected[n]) {
				t.Errorf("got %s, expected %v", b, expected[n])
			}
		})
	}
}
