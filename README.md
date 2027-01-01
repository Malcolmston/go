# exceljs

Install: `go get github.com/malcolmston/exceljs@v0.1.0`.

A dependency-free, original Go implementation of a bounded
[ExcelJS](https://github.com/exceljs/exceljs)-inspired XLSX API. Build workbooks,
add worksheets and rows, manipulate A1-addressed cells, and read/write editable
Excel-compatible .xlsx ZIP packages.

```go
import "github.com/malcolmston/exceljs"

book := exceljs.NewWorkbook()
sheet, err := book.AddWorksheet("Sales")
if err != nil { return err }
if _, err = sheet.AddRow([]any{"Product", "Units"}); err != nil { return err }
if _, err = sheet.AddRow([]any{"Book", 3}); err != nil { return err }
if err = sheet.SetCell("C2", exceljs.Formula{Formula:"B2*2", Result:6}); err != nil {
    return err
}
return book.WriteFile("sales.xlsx")
```

Read a workbook with `exceljs.ReadFile`, `exceljs.Read(io.Reader)`. Obtain
a sheet using `GetWorksheet(name)` or `Worksheets()`; `GetCell` returns
a mutable cell with a Value field, and `SetCell` validates input. Cells
returns nonblank cells in row/column order. Address converts one-based row and
column coordinates to A1 notation. Write uses shared strings and reads both
shared strings and inline strings.

Supported values: blank/nil, booleans, valid XML strings, finite numbers,
and simple formulas with optional caller-supplied cached scalar results.
Formulas are written, not evaluated.

```sh
go test -race ./...
go vet ./...
go run ./examples/basic
cd parity && npm ci && npm run parity
```

Parity executes the actual ExcelJS 4.4.0 package, validating that Go reads
upstream-produced XLSX workbooks, Go reads its own output, and upstream reads
Go-produced XLSX with the same editable worksheet/cell model. It is a
semantic workbook comparison, not ZIP byte equality. See API-DEVIATIONS.md.
