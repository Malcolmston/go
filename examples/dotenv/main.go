package main

import (
	"fmt"
	"github.com/malcolmston/dotenv"
)

func main() { fmt.Println(dotenv.Parse("MODE=development")["MODE"]) }
