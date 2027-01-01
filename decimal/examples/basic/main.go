package main

import (
	"fmt"
	"github.com/malcolmston/go/decimal"
	"log"
)

func main() {
	price, err := decimal.New("19.95")
	if err != nil {
		log.Fatal(err)
	}
	quantity, err := decimal.New("3")
	if err != nil {
		log.Fatal(err)
	}
	total, err := price.Times(quantity).ToFixed(2)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(total)
}
