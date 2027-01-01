package main

import (
	"fmt"
	"goported.com/jszip"
)

func main() {
	b, e := jszip.Create([]jszip.Entry{{Name: "hello.txt", Data: []byte("hello")}}, true)
	if e != nil {
		panic(e)
	}
	files, e := jszip.Load(b)
	if e != nil {
		panic(e)
	}
	fmt.Printf("%s: %s\n", files[0].Name, files[0].Data)
}
