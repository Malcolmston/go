package main

import (
	"fmt"
	"github.com/malcolmston/commander"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	program := commander.NewCommand("tool").Option("-v, --verbose", "Verbose")
	result, err := program.Parse([]string{"--verbose"})
	check(err)
	fmt.Println(result.Opts())
}
