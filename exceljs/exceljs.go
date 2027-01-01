// Package exceljs provides a small ExcelJS-inspired workbook/cell API and
// interoperable XLSX reading and writing using only the Go standard library.
package exceljs

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"math"
	"os"
	"path"
	"sort"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

const MaxRows = 1048576
const MaxColumns = 16384
const maxArchiveBytes = 64 << 20
const maxXMLPart = 32 << 20
const maxExtractedXML = 128 << 20
const maxLogicalCellText = 128 << 20
const maxWorksheets = 4096

type Formula struct {
	Formula string `json:"formula"`
	Result  any    `json:"result,omitempty"`
}
type Cell struct {
	Address string `json:"address"`
	Value   any    `json:"value"`
}
type Worksheet struct {
	Name   string
	cells  map[string]*Cell
	maxRow int
}
type Workbook struct{ sheets []*Worksheet }

func NewWorkbook() *Workbook { return &Workbook{} }

func validXML(s string) bool {
	if !utf8.ValidString(s) {
		return false
	}
	for _, r := range s {
		if !(r == 9 || r == 10 || r == 13 || r >= 0x20 && r <= 0xD7FF || r >= 0xE000 && r <= 0xFFFD || r >= 0x10000 && r <= 0x10FFFF) {
			return false
		}
	}
	return true
}
func validName(name string) bool {
	return name != "" && utf8.RuneCountInString(name) <= 31 && validXML(name) && !strings.ContainsAny(name, "[]:*?/\\") && !strings.HasPrefix(name, "'") && !strings.HasSuffix(name, "'")
}

// foldName produces one canonical key for each Unicode simple-fold class,
// matching strings.EqualFold even for non-ASCII sheet names.
func foldName(name string) string {
	var b strings.Builder
	for _, r := range name {
		canonical := r
		for next := unicode.SimpleFold(r); next != r; next = unicode.SimpleFold(next) {
			if next < canonical {
				canonical = next
			}
		}
		b.WriteRune(canonical)
	}
	return b.String()
}

func (w *Workbook) appendWorksheet(name string) *Worksheet {
	s := &Worksheet{Name: name, cells: make(map[string]*Cell)}
	w.sheets = append(w.sheets, s)
	return s
}

func (w *Workbook) AddWorksheet(name string) (*Worksheet, error) {
	if len(w.sheets) >= maxWorksheets {
		return nil, fmt.Errorf("worksheet count exceeds limit")
	}
	if !validName(name) {
		return nil, fmt.Errorf("invalid worksheet name %q", name)
	}
	for _, s := range w.sheets {
		if strings.EqualFold(s.Name, name) {
			return nil, fmt.Errorf("duplicate worksheet name %q", name)
		}
	}
	return w.appendWorksheet(name), nil
}
func (w *Workbook) GetWorksheet(name string) *Worksheet {
	for _, s := range w.sheets {
		if s.Name == name {
			return s
		}
	}
	return nil
}
func (w *Workbook) Worksheets() []*Worksheet { return append([]*Worksheet(nil), w.sheets...) }

// Address converts a one-based row and column to an A1 coordinate.
func Address(row, column int) (string, error) {
	if row < 1 || row > MaxRows || column < 1 || column > MaxColumns {
		return "", fmt.Errorf("cell coordinate out of bounds")
	}
	var reversed []byte
	for column > 0 {
		column--
		reversed = append(reversed, byte(column%26)+'A')
		column /= 26
	}
	for i, j := 0, len(reversed)-1; i < j; i, j = i+1, j-1 {
		reversed[i], reversed[j] = reversed[j], reversed[i]
	}
	return string(reversed) + strconv.Itoa(row), nil
}
func coordinates(address string) (row, column int, canonical string, err error) {
	address = strings.ToUpper(address)
	i := 0
	for i < len(address) && address[i] >= 'A' && address[i] <= 'Z' {
		column = column*26 + int(address[i]-'A'+1)
		if column > MaxColumns {
			return 0, 0, "", fmt.Errorf("column too large")
		}
		i++
	}
	if i == 0 || i == len(address) || address[i] == '0' {
		return 0, 0, "", fmt.Errorf("invalid cell address %q", address)
	}
	for j := i; j < len(address); j++ {
		if address[j] < '0' || address[j] > '9' {
			return 0, 0, "", fmt.Errorf("invalid cell address %q", address)
		}
	}
	row, err = strconv.Atoi(address[i:])
	if err != nil || row < 1 || row > MaxRows {
		return 0, 0, "", fmt.Errorf("invalid row")
	}
	return row, column, address, nil
}

// GetCell resolves or creates a cell by case-insensitive A1 address.
func (s *Worksheet) GetCell(address string) (*Cell, error) {
	row, _, canonical, err := coordinates(address)
	if err != nil {
		return nil, err
	}
	if s.cells == nil {
		s.cells = make(map[string]*Cell)
	}
	if s.cells[canonical] == nil {
		s.cells[canonical] = &Cell{Address: canonical}
	}
	s.maxRow = max(s.maxRow, row)
	return s.cells[canonical], nil
}
func (s *Worksheet) SetCell(address string, value any) error {
	normalized, err := normalize(value, true)
	if err != nil {
		return err
	}
	return s.setParsedCell(address, normalized)
}

// The caller must supply an already normalized, validated value. Coordinates
// are still checked for every cell. This is private to avoid bypassing the
// public SetCell validation.
func (s *Worksheet) setParsedCell(address string, value any) error {
	c, err := s.GetCell(address)
	if err != nil {
		return err
	}
	c.Value = value
	return nil
}
func (s *Worksheet) AddRow(values []any) (int, error) {
	row := s.maxRow + 1
	if row > MaxRows || len(values) > MaxColumns {
		return 0, fmt.Errorf("row out of bounds")
	}
	normalized := make([]any, len(values))
	for i, value := range values {
		n, err := normalize(value, true)
		if err != nil {
			return 0, err
		}
		normalized[i] = n
	}
	for i, value := range normalized {
		address, _ := Address(row, i+1)
		cell, _ := s.GetCell(address)
		cell.Value = value
	}
	s.maxRow = row
	return row, nil
}

// Cells returns all nonblank cells, ordered by row then column.
func (s *Worksheet) Cells() []*Cell {
	out := make([]*Cell, 0, len(s.cells))
	for _, c := range s.cells {
		if c.Value != nil {
			out = append(out, c)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		r1, c1, _, _ := coordinates(out[i].Address)
		r2, c2, _, _ := coordinates(out[j].Address)
		if r1 != r2 {
			return r1 < r2
		}
		return c1 < c2
	})
	return out
}

func normalize(value any, formulaAllowed bool) (any, error) {
	switch v := value.(type) {
	case nil, bool:
		return v, nil
	case string:
		if validXML(v) {
			return v, nil
		}
		return nil, fmt.Errorf("invalid XML string")
	case Formula:
		if !formulaAllowed || v.Formula == "" || !validXML(v.Formula) {
			return nil, fmt.Errorf("invalid formula")
		}
		result, err := normalize(v.Result, false)
		if err != nil {
			return nil, err
		}
		return Formula{Formula: v.Formula, Result: result}, nil
	case json.Number, float64, float32, int, int8, int16, int32, int64, uint, uint8, uint16, uint32, uint64:
		b, err := json.Marshal(v)
		if err != nil {
			return nil, err
		}
		n, err := strconv.ParseFloat(string(b), 64)
		if err != nil || math.IsNaN(n) || math.IsInf(n, 0) {
			return nil, fmt.Errorf("invalid spreadsheet number")
		}
		return n, nil
	default:
		return nil, fmt.Errorf("unsupported spreadsheet value %T", value)
	}
}
func esc(s string) string {
	var out bytes.Buffer
	_ = xml.EscapeText(&out, []byte(s))
	return out.String()
}
func rawValue(value any) (kind, body string) {
	switch v := value.(type) {
	case string:
		return "str", esc(v)
	case bool:
		if v {
			return "b", "1"
		}
		return "b", "0"
	case float64:
		return "n", strconv.FormatFloat(v, 'g', -1, 64)
	}
	return "", ""
}
func writeCell(c *Cell, sharedIndex func(string) int) (string, error) {
	value, err := normalize(c.Value, true)
	if err != nil {
		return "", err
	}
	address := esc(c.Address)
	if value == nil {
		return "", nil
	}
	if f, ok := value.(Formula); ok {
		kind, body := rawValue(f.Result)
		var attr, v string
		if kind != "" {
			attr = ` t="` + kind + `"`
			v = "<v>" + body + "</v>"
		}
		return `<c r="` + address + `"` + attr + "><f>" + esc(f.Formula) + "</f>" + v + "</c>", nil
	}
	if s, ok := value.(string); ok {
		return `<c r="` + address + `" t="s"><v>` + strconv.Itoa(sharedIndex(s)) + "</v></c>", nil
	}
	kind, body := rawValue(value)
	return `<c r="` + address + `" t="` + kind + `"><v>` + body + "</v></c>", nil
}

const declaration = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
const spreadsheetNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
const relNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const packageRelNS = "http://schemas.openxmlformats.org/package/2006/relationships"
const contentNS = "http://schemas.openxmlformats.org/package/2006/content-types"
const baseStyles = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

// Write writes a valid, non-streaming XLSX package.
func (w *Workbook) Write(writer io.Writer) error {
	if len(w.sheets) == 0 {
		return fmt.Errorf("workbook needs at least one worksheet")
	}
	var workbook, rels, types strings.Builder
	workbook.WriteString(`<workbook xmlns="` + spreadsheetNS + `" xmlns:r="` + relNS + `"><sheets>`)
	rels.WriteString(`<Relationships xmlns="` + packageRelNS + `">`)
	types.WriteString(`<Types xmlns="` + contentNS + `"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`)
	parts := make([]struct{ name, data string }, 0, len(w.sheets)+5)
	seen := map[string]bool{}
	shared := map[string]int{}
	sharedValues := []string{}
	sharedCount := 0
	sharedIndex := func(value string) int {
		sharedCount++
		if index, ok := shared[value]; ok {
			return index
		}
		index := len(sharedValues)
		shared[value] = index
		sharedValues = append(sharedValues, value)
		return index
	}
	for i, s := range w.sheets {
		if !validName(s.Name) || seen[foldName(s.Name)] {
			return fmt.Errorf("invalid or duplicate worksheet name")
		}
		seen[foldName(s.Name)] = true
		id := strconv.Itoa(i + 1)
		workbook.WriteString(`<sheet name="` + esc(s.Name) + `" sheetId="` + id + `" r:id="rId` + id + `"/>`)
		rels.WriteString(`<Relationship Id="rId` + id + `" Type="` + relNS + `/worksheet" Target="worksheets/sheet` + id + `.xml"/>`)
		types.WriteString(`<Override PartName="/xl/worksheets/sheet` + id + `.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
		var body strings.Builder
		body.WriteString(`<worksheet xmlns="` + spreadsheetNS + `"><sheetData>`)
		lastRow := 0
		for key, c := range s.cells {
			if c.Address != key {
				return fmt.Errorf("cell address was modified")
			}
		}
		for _, c := range s.Cells() {
			row, _, canonical, err := coordinates(c.Address)
			if err != nil || canonical != c.Address {
				return fmt.Errorf("invalid cell address %q", c.Address)
			}
			if row != lastRow {
				if lastRow != 0 {
					body.WriteString("</row>")
				}
				body.WriteString(`<row r="` + strconv.Itoa(row) + `">`)
				lastRow = row
			}
			cell, err := writeCell(c, sharedIndex)
			if err != nil {
				return err
			}
			body.WriteString(cell)
		}
		if lastRow != 0 {
			body.WriteString("</row>")
		}
		body.WriteString("</sheetData></worksheet>")
		parts = append(parts, struct{ name, data string }{"xl/worksheets/sheet" + id + ".xml", body.String()})
	}
	workbook.WriteString("</sheets></workbook>")
	rels.WriteString(`<Relationship Id="rIdStyles" Type="` + relNS + `/styles" Target="styles.xml"/>`)
	if len(sharedValues) > 0 {
		rels.WriteString(`<Relationship Id="rIdSharedStrings" Type="` + relNS + `/sharedStrings" Target="sharedStrings.xml"/>`)
		types.WriteString(`<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>`)
		var table strings.Builder
		table.WriteString(`<sst xmlns="` + spreadsheetNS + `" count="` + strconv.Itoa(sharedCount) + `" uniqueCount="` + strconv.Itoa(len(sharedValues)) + `">`)
		for _, value := range sharedValues {
			table.WriteString(`<si><t xml:space="preserve">` + esc(value) + "</t></si>")
		}
		table.WriteString("</sst>")
		parts = append(parts, struct{ name, data string }{"xl/sharedStrings.xml", table.String()})
	}
	rels.WriteString("</Relationships>")
	types.WriteString("</Types>")
	parts = append(parts,
		struct{ name, data string }{"[Content_Types].xml", types.String()},
		struct{ name, data string }{"_rels/.rels", `<Relationships xmlns="` + packageRelNS + `"><Relationship Id="rId1" Type="` + relNS + `/officeDocument" Target="xl/workbook.xml"/></Relationships>`},
		struct{ name, data string }{"xl/workbook.xml", workbook.String()},
		struct{ name, data string }{"xl/_rels/workbook.xml.rels", rels.String()},
		struct{ name, data string }{"xl/styles.xml", baseStyles},
	)
	z := zip.NewWriter(writer)
	for _, part := range parts {
		f, err := z.Create(part.name)
		if err != nil {
			_ = z.Close()
			return err
		}
		if _, err = io.WriteString(f, declaration+part.data); err != nil {
			_ = z.Close()
			return err
		}
	}
	return z.Close()
}
func (w *Workbook) Bytes() ([]byte, error) {
	var b bytes.Buffer
	if err := w.Write(&b); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}
func (w *Workbook) WriteFile(file string) error {
	data, err := w.Bytes()
	if err != nil {
		return err
	}
	return os.WriteFile(file, data, 0644)
}

type workbookXML struct {
	Sheets []struct {
		Name string `xml:"name,attr"`
		ID   string `xml:"id,attr"`
	} `xml:"sheets>sheet"`
}
type relationships struct {
	Entries []struct {
		ID     string `xml:"Id,attr"`
		Target string `xml:"Target,attr"`
		Type   string `xml:"Type,attr"`
		Mode   string `xml:"TargetMode,attr"`
	} `xml:"Relationship"`
}
type stringItem struct {
	Text []string `xml:"t"`
	Runs []struct {
		Text string `xml:"t"`
	} `xml:"r"`
}

func (s stringItem) text() string {
	var b strings.Builder
	for _, v := range s.Text {
		b.WriteString(v)
	}
	for _, r := range s.Runs {
		b.WriteString(r.Text)
	}
	return b.String()
}

type sharedStringsXML struct {
	Items []stringItem `xml:"si"`
}
type sheetXML struct {
	Rows []struct {
		Cells []struct {
			Address string     `xml:"r,attr"`
			Kind    string     `xml:"t,attr"`
			Value   *string    `xml:"v"`
			Inline  stringItem `xml:"is"`
			Formula *struct {
				Text string `xml:",chardata"`
				Type string `xml:"t,attr"`
			} `xml:"f"`
		} `xml:"c"`
	} `xml:"sheetData>row"`
}

func readScalar(kind string, value *string, inline stringItem, shared []string) (any, error) {
	if kind == "inlineStr" {
		return normalize(inline.text(), false)
	}
	if value == nil {
		return nil, nil
	}
	v := *value
	switch kind {
	case "s":
		idx, err := strconv.Atoi(v)
		if err != nil || idx < 0 || idx >= len(shared) {
			return nil, fmt.Errorf("bad shared-string index")
		}
		return shared[idx], nil
	case "str":
		return normalize(v, false)
	case "b":
		if v == "0" || v == "false" {
			return false, nil
		}
		if v == "1" || v == "true" {
			return true, nil
		}
		return nil, fmt.Errorf("bad boolean cell")
	case "", "n":
		n, err := strconv.ParseFloat(v, 64)
		if err != nil || math.IsNaN(n) || math.IsInf(n, 0) {
			return nil, fmt.Errorf("bad numeric cell")
		}
		return n, nil
	default:
		return nil, fmt.Errorf("unsupported XLSX cell type %q", kind)
	}
}
func relationshipTarget(target string) (string, error) {
	if strings.Contains(target, "\\") || strings.Contains(target, ":") {
		return "", fmt.Errorf("invalid relationship target")
	}
	var resolved string
	if strings.HasPrefix(target, "/") {
		resolved = path.Clean(strings.TrimPrefix(target, "/"))
	} else {
		resolved = path.Join("xl", target)
	}
	if !strings.HasPrefix(resolved, "xl/") {
		return "", fmt.Errorf("relationship outside workbook directory")
	}
	return resolved, nil
}

func consumeCellText(remaining *int, text string) error {
	if len(text) > *remaining {
		return fmt.Errorf("XLSX logical cell text exceeds limit")
	}
	*remaining -= len(text)
	return nil
}

// Read loads the workbook and supported cell values from an XLSX stream.
// Archive and XML extraction sizes are bounded.
func Read(reader io.Reader) (*Workbook, error) {
	data, err := io.ReadAll(io.LimitReader(reader, maxArchiveBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxArchiveBytes {
		return nil, fmt.Errorf("XLSX exceeds archive limit")
	}
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, err
	}
	files := map[string]*zip.File{}
	for _, f := range z.File {
		if files[f.Name] != nil {
			return nil, fmt.Errorf("duplicate XLSX ZIP entry")
		}
		files[f.Name] = f
	}
	var extracted int
	part := func(name string, dest any) error {
		f := files[name]
		if f == nil {
			return fmt.Errorf("missing XLSX part %q", name)
		}
		if f.UncompressedSize64 > maxXMLPart {
			return fmt.Errorf("XLSX XML part too large")
		}
		r, err := f.Open()
		if err != nil {
			return err
		}
		defer r.Close()
		b, err := io.ReadAll(io.LimitReader(r, maxXMLPart+1))
		if err != nil {
			return err
		}
		extracted += len(b)
		if len(b) > maxXMLPart || extracted > maxExtractedXML {
			return fmt.Errorf("XLSX XML extraction too large")
		}
		return xml.Unmarshal(b, dest)
	}
	var book workbookXML
	if err = part("xl/workbook.xml", &book); err != nil {
		return nil, err
	}
	var rel relationships
	if err = part("xl/_rels/workbook.xml.rels", &rel); err != nil {
		return nil, err
	}
	targets := map[string]string{}
	shared := []string{}
	for _, r := range rel.Entries {
		if r.Mode == "External" {
			continue
		}
		if !strings.HasSuffix(r.Type, "/worksheet") && !strings.HasSuffix(r.Type, "/sharedStrings") {
			continue
		}
		target, err := relationshipTarget(r.Target)
		if err != nil {
			return nil, err
		}
		if strings.HasSuffix(r.Type, "/worksheet") {
			targets[r.ID] = target
		}
		if strings.HasSuffix(r.Type, "/sharedStrings") {
			var stringsPart sharedStringsXML
			if err = part(target, &stringsPart); err != nil {
				return nil, err
			}
			for _, s := range stringsPart.Items {
				text := s.text()
				if !validXML(text) {
					return nil, fmt.Errorf("invalid XML shared string")
				}
				shared = append(shared, text)
			}
		}
	}
	if len(book.Sheets) > maxWorksheets {
		return nil, fmt.Errorf("worksheet count exceeds limit")
	}
	w := NewWorkbook()
	textBudget := maxLogicalCellText
	seenNames := make(map[string]bool, len(book.Sheets))
	for _, s := range book.Sheets {
		if !validName(s.Name) {
			return nil, fmt.Errorf("invalid worksheet name")
		}
		key := foldName(s.Name)
		if seenNames[key] {
			return nil, fmt.Errorf("duplicate worksheet name")
		}
		seenNames[key] = true
		// All names are checked in a single pass; avoid calling the public
		// AddWorksheet method, which must account for mutable worksheet names.
		ws := w.appendWorksheet(s.Name)
		target := targets[s.ID]
		if target == "" {
			return nil, fmt.Errorf("missing worksheet relationship")
		}
		var sheet sheetXML
		if err = part(target, &sheet); err != nil {
			return nil, err
		}
		for _, row := range sheet.Rows {
			for _, cell := range row.Cells {
				value, err := readScalar(cell.Kind, cell.Value, cell.Inline, shared)
				if err != nil {
					return nil, err
				}
				// Shared strings have already been validated once when their table
				// was read. Charge logical text length (constant time) for each
				// cell without walking the same UTF-8 string again.
				if text, ok := value.(string); ok {
					if err = consumeCellText(&textBudget, text); err != nil {
						return nil, err
					}
				}
				if cell.Formula != nil {
					if cell.Formula.Text == "" || !validXML(cell.Formula.Text) || cell.Formula.Type == "shared" || cell.Formula.Type == "array" {
						return nil, fmt.Errorf("unsupported shared or array formula")
					}
					if err = consumeCellText(&textBudget, cell.Formula.Text); err != nil {
						return nil, err
					}
					value = Formula{Formula: cell.Formula.Text, Result: value}
				}
				if err = ws.setParsedCell(cell.Address, value); err != nil {
					return nil, err
				}
			}
		}
	}
	if len(w.sheets) == 0 {
		return nil, fmt.Errorf("XLSX has no worksheets")
	}
	return w, nil
}
func ReadFile(file string) (*Workbook, error) {
	f, err := os.Open(file)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return Read(f)
}
