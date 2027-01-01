package pandas

import (
	"strings"
	"testing"
)

func TestReadCSVRejectsExtraFields(t *testing.T) {
	for _, opts := range []*ReadCSVOptions{nil, {NoHeader: true}} {
		if _, err := ReadCSV(strings.NewReader("a,b\n1,2,3\n"), opts); err == nil {
			t.Fatal("expected an error instead of silently discarding the third field")
		}
	}
}

func TestReadCSVShortRowsStillRepresentMissingValues(t *testing.T) {
	df, err := ReadCSV(strings.NewReader("a,b\n1\n"), nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := df.MustCol("b").At(0); ok {
		t.Fatal("short row must represent missing data")
	}
}
