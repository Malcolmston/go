package main

import (
	"fmt"
	"github.com/malcolmston/exceljs"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	book := exceljs.NewWorkbook()
	sheet, err := book.AddWorksheet("Sales")
	check(err)
	_, err = sheet.AddRow([]any{"Book", 3})
	check(err)
	fmt.Println("Workbook created")
}
