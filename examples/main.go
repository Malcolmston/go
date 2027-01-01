package main

import (
	"fmt"
	"github.com/malcolmston/tar"
)

func main() {
	b, e := tar.Create([]tar.Entry{{Name: "hello.txt", Data: []byte("hello")}})
	if e != nil {
		panic(e)
	}
	files, e := tar.Load(b)
	if e != nil {
		panic(e)
	}
	fmt.Printf("%s: %s\n", files[0].Name, files[0].Data)
}
