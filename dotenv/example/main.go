package main

import (
	"fmt"
	"goported.com/dotenv"
)

func main() { fmt.Println(dotenv.Parse("MODE=development")["MODE"]) }
