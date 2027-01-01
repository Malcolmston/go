package main

import (
	"fmt"
	"github.com/malcolmston/humanize-duration"
)

func main() {
	s, err := humanizeduration.Humanize(3661000, humanizeduration.Options{})
	if err != nil {
		panic(err)
	}
	fmt.Println(s)
}
