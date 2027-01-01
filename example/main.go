package main

import (
	"fmt"
	"github.com/malcolmston/papaparse"
)

func main() {
	rows, e := papaparse.Parse("name,score\nAda,42", papaparse.Options{})
	if e != nil {
		panic(e)
	}
	fmt.Println(rows[1][0], rows[1][1])
}
