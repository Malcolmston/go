// Package markdown is a standard-library-only CommonMark 0.31.2 parser and
// HTML renderer, in the spirit of markdown-it.
//
// # Overview
//
// Rendering is a two-phase process, the same one the CommonMark reference
// parsers use. The block phase walks the input line by line, matching the
// continuation prefixes of the currently open container blocks (block quotes,
// list items), trying new block starts, and buffering leaf-block text. The
// inline phase then re-scans each paragraph and heading, resolving code spans,
// links, images, autolinks, raw HTML, character references, and — with the
// delimiter-stack algorithm from the specification appendix — emphasis and
// strong emphasis. There are no third-party dependencies and no cgo.
//
// # Rendering
//
// The package-level helpers use CommonMark-strict settings:
//
//	html := markdown.Render("# Title\n\nSome *emphasis*.\n")
//	err := markdown.RenderTo(os.Stdout, src)
//
// The output is an HTML fragment, not a whole document: no <html>, <head> or
// <body> wrapper is generated.
//
// # Options
//
// New returns a reusable, concurrency-safe renderer:
//
//	md := markdown.New(markdown.Options{
//	        HTML:        true,   // pass raw HTML through (CommonMark default)
//	        Typographer: true,   // smart quotes, en/em dashes, ellipses
//	        LineBreaks:  true,   // soft breaks become <br />
//	        LinkTarget:  "_blank",
//	})
//	html := md.Render(src)
//
// DefaultOptions reports the configuration the package-level functions use:
// Options{HTML: true}. With HTML set to false, raw HTML blocks and inline tags
// are escaped rather than passed through.
//
// # The AST
//
// Parse exposes the document tree, which Node.Walk traverses:
//
//	doc := markdown.Parse(src)
//	doc.Walk(func(n *markdown.Node) bool {
//	        if n.Type == markdown.Link {
//	                fmt.Println(n.Destination)
//	        }
//	        return true
//	})
//
// NodeType names the eighteen CommonMark node kinds; NodeType.IsBlock
// distinguishes block-level from inline nodes. Which Node fields carry meaning
// depends on the node type — see the Node documentation.
//
// # Conformance
//
// Every one of the 652 examples in the CommonMark 0.31.2 specification
// renders byte for byte identically to the reference output, including tab
// expansion to four-column tab stops, the left- and right-flanking delimiter
// run rules, link reference label case folding (full Unicode folding, so that
// "ẞ" and "SS" name the same reference), percent-encoding of link
// destinations, and the full WHATWG HTML5 named character reference table.
//
// # Errors
//
// Only RenderTo can fail, and only because the underlying io.Writer failed.
// Its error wraps both ErrWrite and the writer's own error, so either can be
// matched with errors.Is.
//
// This package is an independent re-implementation, not affiliated with or
// endorsed by markdown-it or the CommonMark project.
package markdown
