package main

import (
	"fmt"
	"github.com/malcolmston/cronparser"
	"time"
)

func main() {
	e, err := cronparser.Parse("*/15 9-17 * * MON-FRI")
	if err != nil {
		panic(err)
	}
	n, err := e.Next(time.Date(2024, 1, 1, 9, 7, 0, 0, time.UTC))
	if err != nil {
		panic(err)
	}
	fmt.Println(n.Format(time.RFC3339))
}
