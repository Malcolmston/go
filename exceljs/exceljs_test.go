package exceljs

import (
	"archive/zip"
	"bytes"
	"math"
	"path/filepath"
	"reflect"
	"testing"
)

func TestWorkbookCrossRoundTrip(t *testing.T) {
	w := NewWorkbook()
	s, err := w.AddWorksheet("Data & More")
	if err != nil {
		t.Fatal(err)
	}
	empty, err := w.AddWorksheet("你好")
	if err != nil {
		t.Fatal(err)
	}
	for address, v := range map[string]any{"A1": "  text & < >  ", "B1": "", "C1": 1.25, "A2": true, "A3": false, "Z3": Formula{Formula: "1+1", Result: 2}, "AA4": Formula{Formula: "A2=A3", Result: false}, "XFD5": Formula{Formula: "0", Result: 0}} {
		if err = s.SetCell(address, v); err != nil {
			t.Fatal(err)
		}
	}
	row, err := s.AddRow([]any{"new", nil, 4})
	if err != nil || row != 6 {
		t.Fatal(row, err)
	}
	if len(empty.Cells()) != 0 {
		t.Fatal("empty worksheet")
	}
	data, err := w.Bytes()
	if err != nil {
		t.Fatal(err)
	}
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	parts := map[string]bool{}
	for _, f := range z.File {
		parts[f.Name] = true
	}
	for _, part := range []string{"[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/sharedStrings.xml", "xl/styles.xml"} {
		if !parts[part] {
			t.Fatalf("missing %s", part)
		}
	}
	r, err := Read(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	if len(r.Worksheets()) != 2 || !reflect.DeepEqual(r.GetWorksheet("Data & More").Cells(), s.Cells()) {
		t.Fatalf("wrong round trip: %#v", r.Worksheets())
	}
	f := filepath.Join(t.TempDir(), "data.xlsx")
	if err = w.WriteFile(f); err != nil {
		t.Fatal(err)
	}
	if _, err = ReadFile(f); err != nil {
		t.Fatal(err)
	}
}
func TestValidationAndAddresses(t *testing.T) {
	w := NewWorkbook()
	for _, name := range []string{"", "a/b", "'bad", "012345678901234567890123456789012"} {
		if _, err := w.AddWorksheet(name); err == nil {
			t.Fatalf("accepted %q", name)
		}
	}
	s, err := w.AddWorksheet("Data")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = w.AddWorksheet("data"); err == nil {
		t.Fatal("duplicate name")
	}
	for i, expected := range []string{"A1", "Z1", "AA1", "XFD1"} {
		col := []int{1, 26, 27, 16384}[i]
		actual, e := Address(1, col)
		if e != nil || actual != expected {
			t.Fatal(actual, e)
		}
	}
	for _, bad := range []string{"0", "A0", "A01", "A+1", "XFE1", "A1048577", "$A1"} {
		if _, err = s.GetCell(bad); err == nil {
			t.Fatalf("accepted %s", bad)
		}
	}
	c, err := s.GetCell("a1")
	if err != nil || c.Address != "A1" {
		t.Fatal(c, err)
	}
	for _, invalid := range []any{map[string]any{"not": "scalar"}, math.Inf(1), math.NaN(), "\x01", Formula{Formula: ""}} {
		if err = s.SetCell("A1", invalid); err == nil {
			t.Fatalf("accepted %v", invalid)
		}
	}
	if _, err = Address(0, 1); err == nil {
		t.Fatal("accepted row zero")
	}
	if _, err = s.GetCell("A1048576"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.AddRow([]any{1}); err == nil {
		t.Fatal("row overflow")
	}
	if _, err = Read(bytes.NewBufferString("not a zip")); err == nil {
		t.Fatal("accepted non-XLSX")
	}
	if _, err = NewWorkbook().Bytes(); err == nil {
		t.Fatal("accepted empty workbook")
	}
}
func TestInlineStringRead(t *testing.T) {
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	parts := map[string]string{
		"xl/workbook.xml":            `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Data" r:id="r1"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
		"xl/worksheets/sheet1.xml":   `<worksheet><sheetData><row><c r="A1" t="inlineStr"><is><t xml:space="preserve"> hello </t></is></c><c r="B1" t="inlineStr"><is><r><t>rich</t></r><r><t> text</t></r></is></c></row></sheetData></worksheet>`,
	}
	for name, data := range parts {
		f, err := z.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = f.Write([]byte(data)); err != nil {
			t.Fatal(err)
		}
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	w, err := Read(bytes.NewReader(b.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	cells := w.Worksheets()[0].Cells()
	if len(cells) != 2 || cells[0].Value != " hello " || cells[1].Value != "rich text" {
		t.Fatal(cells)
	}
}

func TestRepeatedSharedTextRoundTrip(t *testing.T) {
	w := NewWorkbook()
	s, err := w.AddWorksheet("Data")
	if err != nil {
		t.Fatal(err)
	}
	for _, address := range []string{"A1", "B1", "C1"} {
		if err := s.SetCell(address, "repeated text"); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.SetCell("D1", Formula{Formula: "A1", Result: "repeated text"}); err != nil {
		t.Fatal(err)
	}
	data, err := w.Bytes()
	if err != nil {
		t.Fatal(err)
	}
	got, err := Read(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got.GetWorksheet("Data").Cells(), s.Cells()) {
		t.Fatal("shared text round trip changed cell values")
	}
}

func TestLogicalCellTextAccounting(t *testing.T) {
	remaining := 4
	for _, text := range []string{"ab", "cd"} {
		if err := consumeCellText(&remaining, text); err != nil {
			t.Fatal(err)
		}
	}
	if err := consumeCellText(&remaining, "e"); err == nil {
		t.Fatal("expected exhausted logical text budget")
	}
}

func TestWorksheetNameFoldAndLimit(t *testing.T) {
	for _, names := range [][2]string{{"Data", "data"}, {"K", "K"}, {"Σ", "ς"}} {
		if foldName(names[0]) != foldName(names[1]) {
			t.Fatalf("different folded keys: %q and %q", names[0], names[1])
		}
		w := NewWorkbook()
		if _, err := w.AddWorksheet(names[0]); err != nil {
			t.Fatal(err)
		}
		if _, err := w.AddWorksheet(names[1]); err == nil {
			t.Fatal("expected duplicate worksheet error")
		}
	}
	w := &Workbook{sheets: make([]*Worksheet, maxWorksheets)}
	if _, err := w.AddWorksheet("New"); err == nil {
		t.Fatal("expected worksheet count limit")
	}
}
