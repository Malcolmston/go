package main

import (
	"fmt"
	"github.com/malcolmston/bignumber"
)

func main() { a, _ := bignumber.New("0.1"); b, _ := bignumber.New("0.2"); fmt.Println(a.Plus(b)) }
