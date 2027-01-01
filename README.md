# docx

Install: `go get github.com/malcolmston/docx@v0.1.0`.

An original, dependency-free Go implementation of a scoped
[docx.js](https://docx.js.org/)-inspired document writer. It produces real,
editable WordprocessingML .docx ZIP packages with paragraphs and styled text
runs, rather than images of documents.

```go
import "github.com/malcolmston/docx"

doc := docx.NewDocument(
    docx.Paragraph{Text:"Project report", Heading:docx.Heading1},
    docx.Paragraph{Runs:[]docx.TextRun{
        {Text:"Status: ", Bold:true},
        {Text:"Complete", Color:"228833"},
    }},
)
doc.Title = "Project report"
return doc.WriteFile("report.docx")
```

## API

- `NewDocument(paragraphs ...Paragraph)`, `AddParagraph`, `NewParagraph`
  and `NewTextRun`.
- Paragraphs support plain text or ordered runs, standard title/Heading1–6
  styles, alignment, spacing after (twips), and page break before.
- Runs support text, Unicode, bold, italic, single underline, hex color,
  font, size (half-points), and line breaks; embedded CR/LF sequences become
  actual WordprocessingML breaks.
- Document metadata supports title, creator and description.
- `Validate`, `Write(io.Writer)`, `Bytes`, `ToBuffer` and `WriteFile`.

The initial version writes one text body with A4 portrait page dimensions and
one-inch margins and contains valid package relationships, content types,
heading styles and core properties.

```sh
go test -race ./...
go vet ./...
go run ./examples/basic
cd parity && npm ci && npm run parity
```

Live parity runs the pinned npm `docx@9.24.0` Packer and compares normalized
editable WordprocessingML structures from both actual ZIP files. See
API-DEVIATIONS.md for the implemented subset; a passing parity result is not
complete DOCX conformance or a visual Word rendering test.
