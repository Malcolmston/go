# xmlparser

A standalone Go port inspired by [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser), implementing an intentionally bounded XML parser, builder, and validator with no external Go dependencies. This is an independent implementation, not an upstream-endorsed project.

**Status:** initial API; the measured compatibility corpus is not exhaustive. Against fast-xml-parser@5.12.2, the checked-in [parity report](parity.json) records **71 matches, 0 unexplained mismatches and 7 documented deviations across 78 cases**. The 100% reported parity is measured only across non-deviation cases.

## Install

Install the initial standalone release:

```sh
go get github.com/malcolmston/xmlparser@v0.1.0
```

Requires Go 1.24.7 or later. Build and test locally from the module root.

## XML to Go values

```go
package main

import (
    "encoding/json"
    "fmt"
    "log"

    "github.com/malcolmston/xmlparser"
)

func main() {
    parser := xmlparser.NewXMLParser(xmlparser.ParserOptions{
        IgnoreAttributes: xmlparser.Bool(false),
        ParseAttributeValue: true,
    })

    value, err := parser.Parse(`<book id="42"><title>Example</title><available>true</available></book>`)
    if err != nil {
        log.Fatal(err)
    }
    data, err := json.MarshalIndent(value, "", "  ")
    if err != nil {
        log.Fatal(err)
    }
    fmt.Println(string(data))
}
```

The return value is JSON-compatible:

```json
{
  "book": {
    "@_id": 42,
    "available": true,
    "title": "Example"
  }
}
```

Unordered mode uses map[string]any. Repeated sibling elements become []any. Text is normalized to strings, finite float64 values, or booleans by default; empty leaf elements become empty strings. Set PreserveOrder: true for an ordered slice of node maps instead of grouping siblings, including #text entries and :@ attribute maps.

## Go values to XML

```go
builder := xmlparser.NewXMLBuilder(xmlparser.BuilderOptions{
    IgnoreAttributes: xmlparser.Bool(false),
    SuppressEmptyNode: true,
})
document, err := builder.Build(map[string]any{
    "book": map[string]any{
        "@_id": 42,
        "title": "Example",
    },
})
if err != nil {
    log.Fatal(err)
}
fmt.Println(document)
```

The output is `<book id="42"><title>Example</title></book>`. Special XML characters in scalar text and attributes are escaped. By default, maps are sorted for deterministic serialization; use the ordered representation to preserve sibling order.

To round-trip declaration attributes, parse and build with IgnoreAttributes: xmlparser.Bool(false). Alternatively, omit the declaration during parsing with IgnoreDeclaration: true.

## Validation

```go
if err := xmlparser.Validate(document); err != nil {
    log.Printf("Invalid XML: %v", err)
}
```

Validate returns nil on success or an error with a line and column when malformed XML or unsupported input is detected. xmlparser.Validator is available for custom limits.

### Options

| Parser option | Default | Purpose |
| --- | --- | --- |
| IgnoreAttributes | true | Hide attribute values unless explicitly disabled with Bool(false). |
| AttributeNamePrefix | @_ | Prefix attribute keys. |
| AttributesGroupName | unset | Group attributes under a separate property in unordered mode. |
| TextNodeName | #text | Key assigned to text when an element becomes an object. |
| ParseTagValue | true | Convert recognized boolean/numeric scalar text. |
| ParseAttributeValue | false | Convert recognized boolean/numeric attribute text. |
| TrimValues | true | Trim whitespace around text/attribute values. |
| AlwaysCreateTextNode | false | Keep text properties on leaf objects, including empty leaves. |
| IgnoreDeclaration | false | Omit XML declaration metadata. |
| IgnorePiTags | false | Omit non-declaration processing instructions. |
| PreserveOrder | false | Return ordered node slices. |
| RemoveNSPrefix | false | Strip namespace prefixes and declarations from output. |
| ArrayPaths | none | Force dot-separated element paths to be arrays. |

Builder options share IgnoreAttributes, AttributeNamePrefix, AttributesGroupName, TextNodeName and PreserveOrder. The builder further offers Format (off), IndentBy (two spaces), and SuppressEmptyNode (off). Nil values generate self-closing tags.

### Safety and limits

Only single-root XML 1.0 UTF-8 documents are supported. XML DTDs, external references, directives, undefined entities, malformed names, and resource-limit violations are rejected. This does not validate against an XSD, DTD or namespace schema. No network access or entity resolution is performed.

Default limits are 8 MiB input/output, 256 nested elements and 100,000 tokens/nodes. The parser, validator and builder expose MaxBytes, MaxDepth and MaxNodes for stricter or deliberately adjusted limits. Values less than or equal to zero select the default limit. The validator checks syntax plus these restrictions; it is not an XML namespace or business-rule validator.

## Test and parity

```sh
go test -race -cover ./...
go vet ./...
cd parity
npm ci --ignore-scripts
npm test
```

The parity harness installs the exactly pinned upstream npm package and runs identical parser, builder and validator cases against Node.js and the Go command at cmd/parity. It compares successful values using structural equality (including exact builder output) and failures by success/failure class. Results are written to parity.json and parity/results.json. An unexplained mismatch fails the harness. Deviations and unsupported surfaces are documented in [API-DEVIATIONS.md](API-DEVIATIONS.md).

License: MIT.


## Go collection

This library is part of [Malcolmston/go](https://github.com/Malcolmston/go). The standalone import path supersedes the initial aggregator-only module path. The initial test corpus is scoped, not full upstream conformance.
