package markdown_test

import (
	"fmt"
	"os"

	"github.com/malcolmston/markdown"
)

func ExampleRender() {
	fmt.Print(markdown.Render("# Title\n\nSome *emphasis* and a [link](/url).\n"))
	// Output:
	// <h1>Title</h1>
	// <p>Some <em>emphasis</em> and a <a href="/url">link</a>.</p>
}

func ExampleRenderTo() {
	if err := markdown.RenderTo(os.Stdout, "- a\n- b\n"); err != nil {
		fmt.Println("error:", err)
	}
	// Output:
	// <ul>
	// <li>a</li>
	// <li>b</li>
	// </ul>
}

func ExampleNew() {
	md := markdown.New(markdown.Options{
		HTML:        true,
		Typographer: true,
		LinkTarget:  "_blank",
	})
	fmt.Print(md.Render(`He said "hi" -- then [left](/away).` + "\n"))
	// Output:
	// <p>He said “hi” – then <a href="/away" target="_blank">left</a>.</p>
}

func ExampleParse() {
	doc := markdown.Parse("See [the spec](https://spec.commonmark.org) and [RFC](/rfc).\n")
	doc.Walk(func(n *markdown.Node) bool {
		if n.Type == markdown.Link {
			fmt.Println(n.Destination)
		}
		return true
	})
	// Output:
	// https://spec.commonmark.org
	// /rfc
}

func ExampleNode_Walk() {
	doc := markdown.Parse("# One\n\n## Two\n\n### Three\n")
	doc.Walk(func(n *markdown.Node) bool {
		if n.Type == markdown.Heading {
			fmt.Printf("h%d\n", n.Level)
		}
		return true
	})
	// Output:
	// h1
	// h2
	// h3
}
