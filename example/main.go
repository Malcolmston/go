package main

import (
	"fmt"
	"github.com/malcolmston/plimit"
)

func main() {
	l, e := plimit.New(2)
	if e != nil {
		panic(e)
	}
	r := <-l.Submit(func() (any, error) { return "done", nil })
	if r.Err != nil {
		panic(r.Err)
	}
	fmt.Println(r.Value)
}
