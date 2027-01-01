package docx

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func zipParts(t *testing.T, data []byte) map[string][]byte {
	t.Helper()
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	out := map[string][]byte{}
	for _, f := range z.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		b, err := io.ReadAll(r)
		_ = r.Close()
		if err != nil {
			t.Fatal(err)
		}
		var root struct{ XMLName xml.Name }
		if err = xml.Unmarshal(b, &root); err != nil {
			t.Fatalf("invalid XML part %s: %v", f.Name, err)
		}
		out[f.Name] = b
	}
	return out
}

func TestEditablePackage(t *testing.T) {
	doc := NewDocument(
		Paragraph{Text: "Report & notes", Heading: Heading1, Alignment: Center},
		Paragraph{Runs: []TextRun{{Text: " x < y ", Bold: true, Italic: true, Underline: true, Font: "Arial", Color: "ab0022", Size: 28}, {Text: "one\r\ntwo\rthree", Break: 2}}, SpacingAfter: 240, PageBreakBefore: true},
		Paragraph{},
	)
	doc.Title = "A & B"
	doc.Creator = "Demo"
	doc.Description = "你好"
	doc.AddParagraph(NewParagraph("Last"))
	data, err := ToBuffer(doc)
	if err != nil {
		t.Fatal(err)
	}
	parts := zipParts(t, data)
	for _, part := range []string{"[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/_rels/document.xml.rels", "docProps/core.xml"} {
		if len(parts[part]) == 0 {
			t.Fatalf("missing %s", part)
		}
	}
	var decoded struct {
		XMLName xml.Name
		Body    struct {
			Paragraphs []struct {
				Runs []struct {
					Text   []string   `xml:"t"`
					Breaks []struct{} `xml:"br"`
				} `xml:"r"`
			} `xml:"p"`
		} `xml:"body"`
	}
	if err = xml.Unmarshal(parts["word/document.xml"], &decoded); err != nil {
		t.Fatal(err)
	}
	p := decoded.Body.Paragraphs
	if decoded.XMLName.Space != wordNS || len(p) != 4 || p[0].Runs[0].Text[0] != "Report & notes" || p[1].Runs[0].Text[0] != " x < y " || strings.Join(p[1].Runs[1].Text, "|") != "one|two|three" || len(p[1].Runs[1].Breaks) != 4 || p[3].Runs[0].Text[0] != "Last" {
		t.Fatalf("unexpected editable content: %#v", p)
	}
	xmlText := string(parts["word/document.xml"])
	for _, fragment := range []string{`<w:pStyle w:val="Heading1"/>`, `<w:jc w:val="center"/>`, "<w:b/>", "<w:i/>", `<w:u w:val="single"/>`, `<w:color w:val="AB0022"/>`, `<w:sz w:val="28"/>`, `<w:spacing w:after="240"/>`, "<w:pageBreakBefore/>"} {
		if !strings.Contains(xmlText, fragment) {
			t.Errorf("missing %s", fragment)
		}
	}
	if !strings.Contains(string(parts["docProps/core.xml"]), "你好") {
		t.Fatal("metadata lost")
	}
	if !strings.Contains(string(parts["word/styles.xml"]), `w:styleId="Heading1"`) {
		t.Fatal("heading style missing")
	}
	file := filepath.Join(t.TempDir(), "editable.docx")
	if err = doc.WriteFile(file); err != nil {
		t.Fatal(err)
	}
	fileData, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(data, fileData) {
		t.Fatal("nondeterministic output")
	}
}

func TestEmptyAndValidation(t *testing.T) {
	if _, err := NewDocument().Bytes(); err != nil {
		t.Fatal(err)
	}
	if _, err := ToBuffer(nil); err == nil {
		t.Fatal("accepted nil document")
	}
	for _, p := range []Paragraph{
		{Text: "\x01"}, {Text: string([]byte{0xff})},
		{Text: "A", Runs: []TextRun{NewTextRun("B")}},
		{Heading: Heading("bad")}, {Alignment: Alignment("bad")}, {SpacingAfter: -1},
		{Runs: []TextRun{{Text: "x", Color: "bad"}}}, {Runs: []TextRun{{Text: "x", Size: -1}}},
		{Runs: []TextRun{{Text: "x", Break: 1001}}}, {Runs: []TextRun{{Text: "x", Font: "\x02"}}},
	} {
		if _, err := NewDocument(p).Bytes(); err == nil {
			t.Errorf("accepted invalid paragraph %#v", p)
		}
	}
	d := NewDocument()
	d.Creator = "\x01"
	if err := d.Validate(); err == nil {
		t.Fatal("accepted invalid metadata")
	}
}

type brokenWriter struct{}

func (brokenWriter) Write(p []byte) (int, error) { return 0, errors.New("write failed") }
func TestWriterError(t *testing.T) {
	if err := NewDocument(NewParagraph("hi")).Write(brokenWriter{}); err == nil {
		t.Fatal("expected writer error")
	}
}
