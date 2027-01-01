package main

import (
	"fmt"
	"goported.com/validator"
)

func main() {
	fmt.Println(validator.IsEmail("alice@example.com"), validator.IsInt("15"), validator.IsIP("127.0.0.1"))
}
