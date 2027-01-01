package main

import (
	"fmt"
	"github.com/malcolmston/filesize"
)

func main() {
	s, err := filesize.Format(1048576, filesize.Options{Base2: true, IEC: true})
	if err != nil {
		panic(err)
	}
	fmt.Println(s)
}
