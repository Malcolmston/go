// Package docx builds editable Office Open XML Word documents using a small
// docx.js-inspired paragraph and text-run API, with no external dependencies.
package docx

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"io"
	"os"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Heading accepts the standard paragraph heading/style IDs.
type Heading string

const (
	Title    Heading = "Title"
	Heading1 Heading = "Heading1"
	Heading2 Heading = "Heading2"
	Heading3 Heading = "Heading3"
	Heading4 Heading = "Heading4"
	Heading5 Heading = "Heading5"
	Heading6 Heading = "Heading6"
)

// Alignment is paragraph alignment.
type Alignment string

const (
	Left      Alignment = "left"
	Center    Alignment = "center"
	Right     Alignment = "right"
	Justified Alignment = "both"
)

// TextRun is a sequence of editable text with optional direct formatting.
// Size is in half-points; Break inserts line breaks before Text.
type TextRun struct {
	Text      string `json:"text"`
	Bold      bool   `json:"bold,omitempty"`
	Italic    bool   `json:"italic,omitempty"`
	Underline bool   `json:"underline,omitempty"`
	Color     string `json:"color,omitempty"`
	Font      string `json:"font,omitempty"`
	Size      int    `json:"size,omitempty"`
	Break     int    `json:"break,omitempty"`
}

// Paragraph holds ordered runs, or a single plain Text as shorthand.
type Paragraph struct {
	Text            string    `json:"text,omitempty"`
	Runs            []TextRun `json:"runs,omitempty"`
	Heading         Heading   `json:"heading,omitempty"`
	Alignment       Alignment `json:"alignment,omitempty"`
	SpacingAfter    int       `json:"spacingAfter,omitempty"`
	PageBreakBefore bool      `json:"pageBreakBefore,omitempty"`
}

// Document holds the body paragraphs and optional core metadata.
type Document struct {
	Paragraphs  []Paragraph `json:"paragraphs"`
	Title       string      `json:"title,omitempty"`
	Creator     string      `json:"creator,omitempty"`
	Description string      `json:"description,omitempty"`
}

func NewTextRun(text string) TextRun     { return TextRun{Text: text} }
func NewParagraph(text string) Paragraph { return Paragraph{Text: text} }
func NewDocument(paragraphs ...Paragraph) *Document {
	return &Document{Paragraphs: append([]Paragraph(nil), paragraphs...)}
}
func (d *Document) AddParagraph(p Paragraph) { d.Paragraphs = append(d.Paragraphs, p) }

var colorPattern = regexp.MustCompile(`^[0-9a-fA-F]{6}$`)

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
func validateRun(r TextRun) error {
	if !validXML(r.Text) || !validXML(r.Font) {
		return fmt.Errorf("invalid XML text or font")
	}
	if r.Color != "" && !colorPattern.MatchString(r.Color) {
		return fmt.Errorf("invalid run color %q; use RRGGBB", r.Color)
	}
	if r.Size < 0 || r.Size > 1638 {
		return fmt.Errorf("invalid font size")
	}
	if r.Break < 0 || r.Break > 1000 {
		return fmt.Errorf("invalid line break count")
	}
	return nil
}
func validateParagraph(p Paragraph) error {
	switch p.Heading {
	case "", Title, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6:
	default:
		return fmt.Errorf("unsupported heading %q", p.Heading)
	}
	switch p.Alignment {
	case "", Left, Center, Right, Justified:
	default:
		return fmt.Errorf("unsupported alignment %q", p.Alignment)
	}
	if p.SpacingAfter < 0 || p.SpacingAfter > 31680 {
		return fmt.Errorf("invalid spacing after")
	}
	if p.Text != "" && len(p.Runs) > 0 {
		return fmt.Errorf("use either paragraph Text or Runs")
	}
	if !validXML(p.Text) {
		return fmt.Errorf("invalid XML text")
	}
	for _, r := range p.Runs {
		if err := validateRun(r); err != nil {
			return err
		}
	}
	return nil
}

// Validate checks text, style options and simple resource bounds.
func (d *Document) Validate() error {
	if d == nil {
		return fmt.Errorf("nil document")
	}
	if !validXML(d.Title) || !validXML(d.Creator) || !validXML(d.Description) {
		return fmt.Errorf("invalid metadata")
	}
	for i, p := range d.Paragraphs {
		if err := validateParagraph(p); err != nil {
			return fmt.Errorf("paragraph %d: %w", i, err)
		}
	}
	return nil
}
func esc(s string) string              { var b bytes.Buffer; _ = xml.EscapeText(&b, []byte(s)); return b.String() }
func valTag(name, value string) string { return "<w:" + name + ` w:val="` + esc(value) + `"/>` }
func runXML(r TextRun) string {
	var b strings.Builder
	b.WriteString("<w:r>")
	if r.Bold || r.Italic || r.Underline || r.Color != "" || r.Font != "" || r.Size > 0 {
		b.WriteString("<w:rPr>")
		if r.Font != "" {
			f := esc(r.Font)
			b.WriteString(`<w:rFonts w:ascii="` + f + `" w:hAnsi="` + f + `" w:cs="` + f + `" w:eastAsia="` + f + `"/>`)
		}
		if r.Bold {
			b.WriteString("<w:b/><w:bCs/>")
		}
		if r.Italic {
			b.WriteString("<w:i/><w:iCs/>")
		}
		if r.Color != "" {
			b.WriteString(valTag("color", strings.ToUpper(r.Color)))
		}
		if r.Size > 0 {
			size := strconv.Itoa(r.Size)
			b.WriteString(valTag("sz", size) + valTag("szCs", size))
		}
		if r.Underline {
			b.WriteString(valTag("u", "single"))
		}
		b.WriteString("</w:rPr>")
	}
	for i := 0; i < r.Break; i++ {
		b.WriteString("<w:br/>")
	}
	text := strings.ReplaceAll(strings.ReplaceAll(r.Text, "\r\n", "\n"), "\r", "\n")
	for i, line := range strings.Split(text, "\n") {
		if i > 0 {
			b.WriteString("<w:br/>")
		}
		if line != "" || text == "" {
			b.WriteString(`<w:t xml:space="preserve">` + esc(line) + "</w:t>")
		}
	}
	b.WriteString("</w:r>")
	return b.String()
}
func paragraphXML(p Paragraph) string {
	var b strings.Builder
	b.WriteString("<w:p>")
	if p.Heading != "" || p.Alignment != "" || p.SpacingAfter > 0 || p.PageBreakBefore {
		b.WriteString("<w:pPr>")
		if p.Heading != "" {
			b.WriteString(valTag("pStyle", string(p.Heading)))
		}
		if p.PageBreakBefore {
			b.WriteString("<w:pageBreakBefore/>")
		}
		if p.SpacingAfter > 0 {
			b.WriteString(`<w:spacing w:after="` + strconv.Itoa(p.SpacingAfter) + `"/>`)
		}
		if p.Alignment != "" {
			b.WriteString(valTag("jc", string(p.Alignment)))
		}
		b.WriteString("</w:pPr>")
	}
	if p.Text != "" {
		b.WriteString(runXML(TextRun{Text: p.Text}))
	} else {
		for _, r := range p.Runs {
			b.WriteString(runXML(r))
		}
	}
	b.WriteString("</w:p>")
	return b.String()
}

const declaration = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
const wordNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
const relNS = "http://schemas.openxmlformats.org/package/2006/relationships"
const officeRelNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

func stylesXML() string {
	var b strings.Builder
	b.WriteString(`<w:styles xmlns:w="` + wordNS + `"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`)
	b.WriteString(`<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr><w:sz w:val="48"/></w:rPr></w:style>`)
	for i := 1; i <= 6; i++ {
		n := strconv.Itoa(i)
		size := strconv.Itoa(max(24, 36-i*2))
		b.WriteString(`<w:style w:type="paragraph" w:styleId="Heading` + n + `"><w:name w:val="heading ` + n + `"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:outlineLvl w:val="` + strconv.Itoa(i-1) + `"/></w:pPr><w:rPr><w:b/><w:sz w:val="` + size + `"/></w:rPr></w:style>`)
	}
	b.WriteString("</w:styles>")
	return b.String()
}
func (d *Document) documentXML() string {
	var b strings.Builder
	b.WriteString(`<w:document xmlns:w="` + wordNS + `"><w:body>`)
	for _, p := range d.Paragraphs {
		b.WriteString(paragraphXML(p))
	}
	b.WriteString(`<w:sectPr><w:pgSz w:w="11906" w:h="16838" w:orient="portrait"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/><w:pgNumType/><w:docGrid w:linePitch="360"/></w:sectPr></w:body></w:document>`)
	return b.String()
}
func (d *Document) coreXML() string {
	var b strings.Builder
	b.WriteString(`<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">`)
	for _, entry := range []struct{ name, value string }{{"title", d.Title}, {"creator", d.Creator}, {"description", d.Description}} {
		if entry.value != "" {
			b.WriteString("<dc:" + entry.name + ">" + esc(entry.value) + "</dc:" + entry.name + ">")
		}
	}
	b.WriteString("</cp:coreProperties>")
	return b.String()
}

const contentTypes = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`
const rootRelationships = `<Relationships xmlns="` + relNS + `"><Relationship Id="rId1" Type="` + officeRelNS + `/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="` + relNS + `/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`
const documentRelationships = `<Relationships xmlns="` + relNS + `"><Relationship Id="rId1" Type="` + officeRelNS + `/styles" Target="styles.xml"/></Relationships>`

// Write writes a DOCX ZIP containing actual editable WordprocessingML XML.
func (d *Document) Write(writer io.Writer) error {
	if err := d.Validate(); err != nil {
		return err
	}
	parts := []struct{ name, data string }{
		{"[Content_Types].xml", contentTypes}, {"_rels/.rels", rootRelationships},
		{"word/document.xml", d.documentXML()}, {"word/styles.xml", stylesXML()},
		{"word/_rels/document.xml.rels", documentRelationships}, {"docProps/core.xml", d.coreXML()},
	}
	z := zip.NewWriter(writer)
	for _, part := range parts {
		w, err := z.Create(part.name)
		if err != nil {
			_ = z.Close()
			return err
		}
		if _, err = io.WriteString(w, declaration+part.data); err != nil {
			_ = z.Close()
			return err
		}
	}
	return z.Close()
}

// ToBuffer packs a document as a DOCX byte slice.
func ToBuffer(d *Document) ([]byte, error) { return d.Bytes() }
func (d *Document) Bytes() ([]byte, error) {
	var b bytes.Buffer
	if err := d.Write(&b); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}
func (d *Document) WriteFile(file string) error {
	data, err := d.Bytes()
	if err != nil {
		return err
	}
	return os.WriteFile(file, data, 0644)
}
