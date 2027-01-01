package main

import (
	"os"
	"os/exec"
)

func main() {
	cmd := exec.Command("go", "tool", "reactcli", "--help")
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		panic(err)
	}
}
