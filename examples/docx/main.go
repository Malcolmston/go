package main

import (
	"fmt"
	"github.com/malcolmston/docx"
	"os"
	"path/filepath"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	dir, err := os.MkdirTemp("", "go-docx-")
	check(err)
	defer os.RemoveAll(dir)
	doc := docx.NewDocument(docx.NewParagraph("Hello"))
	check(doc.WriteFile(filepath.Join(dir, "report.docx")))
	fmt.Println("DOCX generated")
}
