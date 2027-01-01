package main

import (
	"fmt"
	"github.com/malcolmston/uuid"
)

func main() {
	u, e := uuid.V5("example.com", uuid.DNS)
	if e != nil {
		panic(e)
	}
	fmt.Println(u.String())
}
