package main

import (
	"fmt"
	"goported.com/json5"
)

func main() {
	v, e := json5.Parse("{answer:0x2a, /* config */ ready:true,}")
	if e != nil {
		panic(e)
	}
	fmt.Println(v.(map[string]any)["answer"])
}
