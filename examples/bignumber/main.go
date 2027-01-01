package main

import (
	"fmt"
	"goported.com/bignumber"
)

func main() { a, _ := bignumber.New("0.1"); b, _ := bignumber.New("0.2"); fmt.Println(a.Plus(b)) }
