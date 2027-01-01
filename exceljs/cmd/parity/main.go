// Command parity constructs and reads workbooks for cross-runtime comparison.
package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"

	"github.com/malcolmston/go/exceljs"
)

type CellInput struct {
	Address string `json:"address"`
	Value   any    `json:"value"`
}
type SheetInput struct {
	Name  string
	Cells []CellInput
	Rows  [][]any
}
type Case struct {
	Fn    string
	Input struct {
		Sheets       []SheetInput
		UpstreamXLSX string
		Row, Column  int
	}
}
type SheetModel struct {
	Name  string          `json:"name"`
	Cells []*exceljs.Cell `json:"cells"`
}

func model(w *exceljs.Workbook) []SheetModel {
	out := make([]SheetModel, 0)
	for _, s := range w.Worksheets() {
		out = append(out, SheetModel{Name: s.Name, Cells: s.Cells()})
	}
	return out
}
func value(v any) any {
	if m, ok := v.(map[string]any); ok {
		if formula, ok := m["formula"].(string); ok {
			return exceljs.Formula{Formula: formula, Result: m["result"]}
		}
	}
	return v
}
func fail() any { return map[string]any{"error": "invalid"} }
func run(c Case) any {
	p := c.Input
	if c.Fn == "address" {
		a, e := exceljs.Address(p.Row, p.Column)
		if e != nil {
			return fail()
		}
		return a
	}
	w := exceljs.NewWorkbook()
	for _, s := range p.Sheets {
		sheet, err := w.AddWorksheet(s.Name)
		if err != nil {
			return fail()
		}
		for _, cell := range s.Cells {
			if err = sheet.SetCell(cell.Address, value(cell.Value)); err != nil {
				return fail()
			}
		}
		for _, row := range s.Rows {
			for i, v := range row {
				row[i] = value(v)
			}
			if _, err = sheet.AddRow(row); err != nil {
				return fail()
			}
		}
	}
	encoded, err := w.Bytes()
	if err != nil {
		return fail()
	}
	r, err := exceljs.Read(bytes.NewReader(encoded))
	if err != nil {
		return map[string]any{"error": "go-roundtrip"}
	}
	upstream, err := base64.StdEncoding.DecodeString(p.UpstreamXLSX)
	if err != nil {
		return fail()
	}
	other, err := exceljs.Read(bytes.NewReader(upstream))
	if err != nil {
		return map[string]any{"error": "go-read-upstream", "detail": err.Error()}
	}
	return map[string]any{"readUpstream": model(other), "readSelf": model(r), "output": base64.StdEncoding.EncodeToString(encoded)}
}
func main() {
	var cases []Case
	decoder := json.NewDecoder(os.Stdin)
	decoder.UseNumber()
	if err := decoder.Decode(&cases); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	out := make([]any, len(cases))
	for i, c := range cases {
		out[i] = run(c)
	}
	if err := json.NewEncoder(os.Stdout).Encode(out); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
