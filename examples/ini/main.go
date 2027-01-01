package main

import (
	"fmt"
	"goported.com/ini"
)

func main() {
	config := ini.Parse("[server]\nport=8080")
	fmt.Println(config["server"].(map[string]any)["port"])
}
