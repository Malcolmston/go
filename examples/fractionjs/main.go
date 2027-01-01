package main

import (
	"fmt"
	"github.com/malcolmston/fractionjs"
)

func main() { a, _ := fractionjs.New("1/3"); b, _ := fractionjs.New("2/5"); fmt.Println(a.Add(b)) }
