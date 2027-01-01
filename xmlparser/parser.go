// Package xmlparser converts bounded, well-formed XML 1.0 documents to and
// from JSON-compatible Go values using the Go standard library.
package xmlparser

import (
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"
	"strconv"
	"strings"
)

const (
	defaultMaxBytes = 8 << 20
	defaultMaxDepth = 256
	defaultMaxNodes = 100_000
)

// Bool specifies an optional boolean option, including an explicit false.
func Bool(value bool) *bool { return &value }

// ParserOptions configures a parser. Nil booleans retain upstream defaults.
// Limits <= 0 use bounded defaults rather than disabling limits.
type ParserOptions struct {
	IgnoreAttributes     *bool    `json:"ignoreAttributes,omitempty"`
	AttributeNamePrefix  string   `json:"attributeNamePrefix,omitempty"`
	AttributesGroupName  string   `json:"attributesGroupName,omitempty"`
	TextNodeName         string   `json:"textNodeName,omitempty"`
	ParseTagValue        *bool    `json:"parseTagValue,omitempty"`
	ParseAttributeValue  bool     `json:"parseAttributeValue,omitempty"`
	TrimValues           *bool    `json:"trimValues,omitempty"`
	AlwaysCreateTextNode bool     `json:"alwaysCreateTextNode,omitempty"`
	IgnoreDeclaration    bool     `json:"ignoreDeclaration,omitempty"`
	IgnorePiTags         bool     `json:"ignorePiTags,omitempty"`
	PreserveOrder        bool     `json:"preserveOrder,omitempty"`
	RemoveNSPrefix       bool     `json:"removeNSPrefix,omitempty"`
	ArrayPaths           []string `json:"arrayPaths,omitempty"`
	MaxBytes             int      `json:"maxBytes,omitempty"`
	MaxDepth             int      `json:"maxDepth,omitempty"`
	MaxNodes             int      `json:"maxNodes,omitempty"`
}

// Parser is reusable and safe for concurrent parsing.
type Parser struct {
	opts                           ParserOptions
	forceArrays                    map[string]bool
	ignoreAttrs, parseValues, trim bool
}

// XMLParser is an alias for the familiar upstream name.
type XMLParser = Parser

// NewParser creates a parser with default options, or one supplied option set.
func NewParser(options ...ParserOptions) *Parser {
	var opts ParserOptions
	if len(options) > 0 {
		opts = options[0]
	}
	if opts.AttributeNamePrefix == "" {
		opts.AttributeNamePrefix = "@_"
	}
	if opts.TextNodeName == "" {
		opts.TextNodeName = "#text"
	}
	if opts.MaxBytes <= 0 {
		opts.MaxBytes = defaultMaxBytes
	}
	if opts.MaxDepth <= 0 {
		opts.MaxDepth = defaultMaxDepth
	}
	if opts.MaxNodes <= 0 {
		opts.MaxNodes = defaultMaxNodes
	}
	p := &Parser{opts: opts, forceArrays: make(map[string]bool)}
	p.ignoreAttrs = optionBool(opts.IgnoreAttributes, true)
	p.parseValues = optionBool(opts.ParseTagValue, true)
	p.trim = optionBool(opts.TrimValues, true)
	for _, path := range opts.ArrayPaths {
		p.forceArrays[path] = true
	}
	return p
}

// NewXMLParser is an alias of NewParser.
func NewXMLParser(options ...ParserOptions) *XMLParser { return NewParser(options...) }

// Parse parses XML using default options.
func Parse(document string) (any, error) { return NewParser().Parse(document) }

func optionBool(value *bool, fallback bool) bool {
	if value != nil {
		return *value
	}
	return fallback
}

// ParseError describes malformed XML, unsupported input, or a resource limit.
type ParseError struct {
	Line, Column int
	Message      string
}

func (e *ParseError) Error() string {
	return fmt.Sprintf("xmlparser: line %d, column %d: %s", e.Line, e.Column, e.Message)
}

type part struct {
	node *element
	text string
}

type element struct {
	name   string
	prefix string
	attrs  []xml.Attr
	parts  []part
	pi     bool
}

// Parse reads a single UTF-8 XML 1.0 document. Normal output is map[string]any;
// PreserveOrder instead returns []any with ordered child maps. Syntax errors
// and resource limit violations return no partial result.
func (p *Parser) Parse(document string) (any, error) {
	if p == nil {
		return nil, errors.New("xmlparser: nil parser")
	}
	if p.opts.AttributesGroupName != "" && p.opts.AttributesGroupName == p.opts.TextNodeName {
		return nil, errors.New("xmlparser: attribute group and text keys must differ")
	}
	nodes, err := p.read(document)
	if err != nil {
		return nil, err
	}
	if p.opts.PreserveOrder {
		out := make([]any, 0, len(nodes))
		for _, node := range nodes {
			value, err := p.ordered(node)
			if err != nil {
				return nil, err
			}
			out = append(out, value)
		}
		return out, nil
	}
	root := make(map[string]any)
	for _, node := range nodes {
		name := p.elementName(node)
		value, err := p.unordered(node, name)
		if err != nil {
			return nil, err
		}
		insert(root, name, value, p.forceArrays[name])
	}
	return root, nil
}

func (p *Parser) read(document string) ([]*element, error) {
	if len(document) > p.opts.MaxBytes {
		return nil, &ParseError{1, 1, "input exceeds size limit"}
	}
	document = strings.TrimPrefix(document, "\uFEFF")
	dec := xml.NewDecoder(strings.NewReader(document))
	dec.Strict = true
	var nodes, stack []*element
	rootSeen := false
	tokenCount := 0
	hadDeclaration := false
	fail := func(msg string) ([]*element, error) {
		line, column := dec.InputPos()
		return nil, &ParseError{line, column, msg}
	}
	appendNode := func(e *element) {
		if len(stack) == 0 {
			nodes = append(nodes, e)
		} else {
			parent := stack[len(stack)-1]
			parent.parts = append(parent.parts, part{node: e})
		}
	}
	for {
		offset := dec.InputOffset()
		token, err := dec.RawToken()
		if err == io.EOF {
			if len(stack) != 0 {
				return fail("unclosed element " + stack[len(stack)-1].name)
			}
			if !rootSeen {
				return fail("missing document element")
			}
			break
		}
		if err != nil {
			return fail(err.Error())
		}
		tokenCount++
		if tokenCount > p.opts.MaxNodes {
			return fail("token count exceeds limit")
		}
		switch t := token.(type) {
		case xml.StartElement:
			if len(stack) == 0 {
				if rootSeen {
					return fail("multiple document elements")
				}
				rootSeen = true
			}
			if len(stack) >= p.opts.MaxDepth {
				return fail("element nesting exceeds limit")
			}
			seenAttrs := make(map[xml.Name]bool)
			for _, attr := range t.Attr {
				if seenAttrs[attr.Name] {
					return fail("duplicate attribute " + qualified(attr.Name))
				}
				seenAttrs[attr.Name] = true
			}
			node := &element{name: t.Name.Local, prefix: t.Name.Space, attrs: append([]xml.Attr(nil), t.Attr...)}
			appendNode(node)
			stack = append(stack, node)
		case xml.EndElement:
			if len(stack) == 0 {
				return fail("unexpected end element " + qualified(t.Name))
			}
			top := stack[len(stack)-1]
			if top.name != t.Name.Local || top.prefix != t.Name.Space {
				return fail("mismatched end element " + qualified(t.Name))
			}
			stack = stack[:len(stack)-1]
		case xml.CharData:
			value := string(t)
			isCDATA := strings.HasPrefix(document[offset:], "<![CDATA[")
			if len(stack) == 0 {
				if strings.Trim(value, " \t\r\n") != "" || isCDATA {
					return fail("text outside the document element")
				}
			} else {
				top := stack[len(stack)-1]
				top.parts = append(top.parts, part{text: value})
			}
		case xml.Directive:
			// No DTD, entity declarations, external identifiers, or general directives.
			return fail("XML directives, including DOCTYPE, are unsupported")
		case xml.ProcInst:
			node := &element{name: "?" + t.Target, pi: true}
			if strings.EqualFold(t.Target, "xml") {
				if t.Target != "xml" || offset != 0 || hadDeclaration || rootSeen {
					return fail("invalid XML declaration position")
				}
				hadDeclaration = true
				attrs, err := readDeclaration(string(t.Inst))
				if err != nil {
					return fail(err.Error())
				}
				node.attrs = attrs
				if p.opts.IgnoreDeclaration {
					continue
				}
			} else if p.opts.IgnorePiTags {
				continue
			}
			appendNode(node)
		case xml.Comment:
			// Comments are discarded. XML cannot include double hyphens in a comment.
			if strings.Contains(string(t), "--") || strings.HasSuffix(string(t), "-") {
				return fail("invalid XML comment")
			}
		}
	}
	return nodes, nil
}

func readDeclaration(instruction string) ([]xml.Attr, error) {
	d := xml.NewDecoder(strings.NewReader("<decl " + instruction + "/>"))
	t, err := d.RawToken()
	if err != nil {
		return nil, errors.New("invalid XML declaration")
	}
	start, ok := t.(xml.StartElement)
	if !ok || len(start.Attr) == 0 || start.Attr[0].Name.Local != "version" || start.Attr[0].Value != "1.0" {
		return nil, errors.New("XML 1.0 declaration requires version=\"1.0\"")
	}
	previous := -1
	for _, a := range start.Attr {
		position := -1
		switch a.Name.Local {
		case "version":
			position = 0
		case "encoding":
			position = 1
			if !strings.EqualFold(a.Value, "utf-8") && !strings.EqualFold(a.Value, "utf8") {
				return nil, errors.New("only UTF-8 XML is supported")
			}
		case "standalone":
			position = 2
			if a.Value != "yes" && a.Value != "no" {
				return nil, errors.New("invalid standalone declaration")
			}
		}
		if a.Name.Space != "" || position <= previous {
			return nil, errors.New("invalid XML declaration attributes")
		}
		previous = position
	}
	if end, err := d.RawToken(); err != nil {
		return nil, errors.New("invalid XML declaration")
	} else if _, ok := end.(xml.EndElement); !ok {
		return nil, errors.New("invalid XML declaration")
	}
	if _, err := d.RawToken(); err != io.EOF {
		return nil, errors.New("invalid XML declaration")
	}
	return start.Attr, nil
}

func qualified(name xml.Name) string {
	if name.Space == "" {
		return name.Local
	}
	return name.Space + ":" + name.Local
}

func (p *Parser) elementName(e *element) string {
	if p.opts.RemoveNSPrefix || e.prefix == "" {
		return e.name
	}
	return e.prefix + ":" + e.name
}

func (p *Parser) attributes(e *element) (map[string]any, error) {
	attrs := make(map[string]any)
	if p.ignoreAttrs {
		return attrs, nil
	}
	for _, attr := range e.attrs {
		name := qualified(attr.Name)
		if p.opts.RemoveNSPrefix {
			if name == "xmlns" || attr.Name.Space == "xmlns" {
				continue
			}
			name = attr.Name.Local
		}
		value := attr.Value
		if p.trim {
			value = strings.TrimSpace(value)
		}
		key := p.opts.AttributeNamePrefix + name
		if _, exists := attrs[key]; exists {
			return nil, fmt.Errorf("xmlparser: duplicate attribute output name %q", key)
		}
		attrs[key] = convert(value, p.opts.ParseAttributeValue)
	}
	return attrs, nil
}

func (p *Parser) text(value string) any {
	if p.trim {
		value = strings.TrimSpace(value)
	}
	return convert(value, p.parseValues)
}

func (p *Parser) ordered(e *element) (map[string]any, error) {
	children := make([]any, 0, len(e.parts))
	for _, item := range e.parts {
		if item.node != nil {
			nested, err := p.ordered(item.node)
			if err != nil {
				return nil, err
			}
			children = append(children, nested)
			continue
		}
		value := p.text(item.text)
		if value == "" {
			continue
		}
		children = append(children, map[string]any{p.opts.TextNodeName: value})
	}
	if len(children) == 0 && e.pi {
		children = append(children, map[string]any{p.opts.TextNodeName: ""})
	}
	out := map[string]any{p.elementName(e): children}
	attrs, err := p.attributes(e)
	if err != nil {
		return nil, err
	}
	if len(attrs) > 0 {
		out[":@"] = attrs
	}
	return out, nil
}

func (p *Parser) unordered(e *element, path string) (any, error) {
	m := make(map[string]any)
	var texts []any
	hasChild := false
	for _, item := range e.parts {
		if item.node == nil {
			value := p.text(item.text)
			if value != "" {
				texts = append(texts, value)
			}
			continue
		}
		hasChild = true
		name := p.elementName(item.node)
		if name == p.opts.TextNodeName || name == p.opts.AttributesGroupName && p.opts.AttributesGroupName != "" {
			return nil, fmt.Errorf("xmlparser: element name %q collides with reserved output name", name)
		}
		childPath := path + "." + name
		value, err := p.unordered(item.node, childPath)
		if err != nil {
			return nil, err
		}
		insert(m, name, value, p.forceArrays[childPath])
	}
	attrs, err := p.attributes(e)
	if err != nil {
		return nil, err
	}
	if len(attrs) > 0 {
		if p.opts.AttributesGroupName != "" {
			m[p.opts.AttributesGroupName] = attrs
		} else {
			for key, value := range attrs {
				if _, exists := m[key]; exists || key == p.opts.TextNodeName {
					return nil, fmt.Errorf("xmlparser: attribute output name %q collides", key)
				}
				m[key] = value
			}
		}
	}
	var value any = ""
	if len(texts) == 1 {
		value = texts[0]
	} else if len(texts) > 1 {
		var joined strings.Builder
		for _, text := range texts {
			joined.WriteString(fmt.Sprint(text))
		}
		value = joined.String()
	}
	if len(m) == 0 && !p.opts.AlwaysCreateTextNode {
		return value, nil
	}
	if len(texts) > 0 || p.opts.AlwaysCreateTextNode && !hasChild {
		m[p.opts.TextNodeName] = value
	}
	return m, nil
}

func insert(m map[string]any, name string, value any, forceArray bool) {
	if old, exists := m[name]; exists {
		if arr, ok := old.([]any); ok {
			m[name] = append(arr, value)
		} else {
			m[name] = []any{old, value}
		}
	} else if forceArray {
		m[name] = []any{value}
	} else {
		m[name] = value
	}
}

var decimalPattern = regexp.MustCompile(`^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$`)
var hexPattern = regexp.MustCompile(`^[+-]?0[xX][0-9a-fA-F]+$`)

func convert(value string, parse bool) any {
	if !parse {
		return value
	}
	switch value {
	case "true":
		return true
	case "false":
		return false
	}
	if hexPattern.MatchString(value) {
		hex := strings.TrimLeft(value, "+-")
		if n, err := strconv.ParseUint(hex[2:], 16, 64); err == nil {
			if strings.HasPrefix(value, "-") {
				return -float64(n)
			}
			return float64(n)
		}
	}
	if decimalPattern.MatchString(value) {
		if n, err := strconv.ParseFloat(value, 64); err == nil && !math.IsInf(n, 0) && !math.IsNaN(n) {
			return n
		}
	}
	return value
}

// Validator offers the upstream-style Validate entry point with idiomatic Go errors.
type Validator struct{ MaxBytes, MaxDepth, MaxNodes int }
type XMLValidator = Validator

// Validate validates an XML document using default resource limits.
func Validate(document string) error { return (Validator{}).Validate(document) }

// Validate checks well-formedness without converting to JSON.
func (v Validator) Validate(document string) error {
	p := NewParser(ParserOptions{MaxBytes: v.MaxBytes, MaxDepth: v.MaxDepth, MaxNodes: v.MaxNodes})
	_, err := p.read(document)
	return err
}
