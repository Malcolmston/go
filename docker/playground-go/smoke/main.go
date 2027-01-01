package main

import (
	"fmt"
	"github.com/malcolmston/commander"
	"github.com/malcolmston/jsonpatch"
	"github.com/malcolmston/xmlparser"
	"github.com/malcolmston/zod"
)

func main() {
	if !zod.String().Min(1).SafeParse("hello").Success {
		panic("zod validation failed")
	}
	fmt.Println("zod OK")
	patched, err := jsonpatch.ApplyPatch(map[string]any{"name": "before"}, []jsonpatch.Operation{{Op: "replace", Path: "/name", Value: "after"}})
	if err != nil || patched.NewDocument.(map[string]any)["name"] != "after" {
		panic("jsonpatch failed")
	}
	fmt.Println("jsonpatch OK")
	called := false
	cmd := commander.NewCommand("smoke").Action(func(*commander.Result) error { called = true; return nil })
	if _, err := cmd.Parse([]string{}); err != nil || !called {
		panic("commander failed")
	}
	fmt.Println("commander OK")
	parsed, err := xmlparser.NewXMLParser(xmlparser.ParserOptions{}).Parse("<message>hello</message>")
	if err != nil || parsed.(map[string]any)["message"] != "hello" {
		panic("xmlparser failed")
	}
	fmt.Println("xmlparser OK")
}
