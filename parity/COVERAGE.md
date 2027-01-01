# Upstream coverage

Pinned oracle: exceljs@4.4.0, installed by npm ci. Every workbook case uses the
same checked-in worksheet/cell/row inputs to generate actual upstream XLSX,
which Go reads. Go then independently writes XLSX; Go and upstream both read
that file. The three decoded worksheet/cell models must match the upstream
model. Formula metadata uses the upstream public cell.result getter so cached
zero and false values are observed rather than lost from its cell.value view.

| ExcelJS surface | Go surface |
|---|---|
| Workbook / addWorksheet / worksheets | NewWorkbook / AddWorksheet / Worksheets |
| Worksheet.getCell(address).value | GetCell / SetCell |
| Worksheet.getCell(row,col).address | Address |
| Worksheet.addRow | AddRow |
| Workbook.xlsx.writeBuffer / load | Workbook.Bytes / Read |
| Cells, scalar types and formula/result | Cell, Formula |

The harness compares exact worksheet names and ordering, A1 addresses,
and typed scalar or formula values, not file bytes. Invalid worksheet
names, duplicates, empty, sparse, wide, multi-sheet, escaped/unicode text,
mixed typed rows, and simple formula caches are exercised. Styling,
streaming, dates and formula evaluation are outside the measured corpus.
