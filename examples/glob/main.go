package main

import (
	"fmt"
	"github.com/malcolmston/glob"
	"testing/fstest"
)

func main() {
	root := fstest.MapFS{"a.go": &fstest.MapFile{}, "src/b.go": &fstest.MapFile{}, "notes.txt": &fstest.MapFile{}}
	matches, e := glob.GlobFS(root, "**/*.go", glob.Options{NoDir: true})
	if e != nil {
		panic(e)
	}
	fmt.Println(matches)
}
