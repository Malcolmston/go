package main

import (
	"github.com/malcolmston/go/exceljs"
	"log"
)

func main() {
	w := exceljs.NewWorkbook()
	s, err := w.AddWorksheet("Sales")
	if err != nil {
		log.Fatal(err)
	}
	if _, err = s.AddRow([]any{"Product", "Units", "Price"}); err != nil {
		log.Fatal(err)
	}
	if _, err = s.AddRow([]any{"Book", 3, 12.5}); err != nil {
		log.Fatal(err)
	}
	err = s.SetCell("D2", exceljs.Formula{Formula: "B2*C2", Result: 37.5})
	if err != nil {
		log.Fatal(err)
	}
	if err = w.WriteFile("sales.xlsx"); err != nil {
		log.Fatal(err)
	}
}
