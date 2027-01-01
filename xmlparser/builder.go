package xmlparser

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"
)

// BuilderOptions configures XML serialization. Map keys are sorted for
// deterministic serialization; use PreserveOrder to control sibling ordering.
type BuilderOptions struct {
	IgnoreAttributes    *bool  `json:"ignoreAttributes,omitempty"`
	AttributeNamePrefix string `json:"attributeNamePrefix,omitempty"`
	AttributesGroupName string `json:"attributesGroupName,omitempty"`
	TextNodeName        string `json:"textNodeName,omitempty"`
	PreserveOrder       bool   `json:"preserveOrder,omitempty"`
	Format              bool   `json:"format,omitempty"`
	IndentBy            string `json:"indentBy,omitempty"`
	SuppressEmptyNode   bool   `json:"suppressEmptyNode,omitempty"`
	MaxBytes            int    `json:"maxBytes,omitempty"`
	MaxDepth            int    `json:"maxDepth,omitempty"`
	MaxNodes            int    `json:"maxNodes,omitempty"`
}

type Builder struct {
	opts        BuilderOptions
	ignoreAttrs bool
}
type XMLBuilder = Builder

// NewBuilder creates a reusable, concurrent-safe builder.
func NewBuilder(options ...BuilderOptions) *Builder {
	var opts BuilderOptions
	if len(options) > 0 {
		opts = options[0]
	}
	if opts.TextNodeName == "" {
		opts.TextNodeName = "#text"
	}
	if opts.AttributeNamePrefix == "" {
		opts.AttributeNamePrefix = "@_"
	}
	if opts.IndentBy == "" {
		opts.IndentBy = "  "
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
	return &Builder{opts: opts, ignoreAttrs: optionBool(opts.IgnoreAttributes, true)}
}
func NewXMLBuilder(options ...BuilderOptions) *XMLBuilder { return NewBuilder(options...) }

// Build builds XML using default options.
func Build(value any) (string, error) { return NewBuilder().Build(value) }

type buildState struct {
	builder *Builder
	text    strings.Builder
	nodes   int
	err     error
}

func (s *buildState) write(value string) {
	if s.err != nil {
		return
	}
	if len(value) > s.builder.opts.MaxBytes-s.text.Len() {
		s.err = errors.New("xmlparser: XML output exceeds size limit")
		return
	}
	s.text.WriteString(value)
}
func (s *buildState) visit(depth int) error {
	s.nodes++
	if s.nodes > s.builder.opts.MaxNodes {
		return errors.New("xmlparser: XML output exceeds node limit")
	}
	if depth > s.builder.opts.MaxDepth {
		return errors.New("xmlparser: XML output exceeds depth limit")
	}
	return s.err
}
func (s *buildState) indentation(depth int) {
	if s.builder.opts.Format {
		// Check multiplication before allocating the repeated indentation.
		if depth > 0 && len(s.builder.opts.IndentBy) > s.builder.opts.MaxBytes/depth {
			s.err = errors.New("xmlparser: XML output exceeds size limit")
			return
		}
		s.write(strings.Repeat(s.builder.opts.IndentBy, depth))
	}
}
func (s *buildState) newline() {
	if s.builder.opts.Format {
		s.write("\n")
	}
}

// Build serializes a JSON-compatible map or, with PreserveOrder, an ordered
// array of node maps. It rejects malformed output instead of returning partial XML.
func (b *Builder) Build(value any) (string, error) {
	if b == nil {
		return "", errors.New("xmlparser: nil builder")
	}
	if b.opts.Format && strings.Trim(b.opts.IndentBy, " \t") != "" {
		return "", errors.New("xmlparser: indentation may contain only spaces and tabs")
	}
	state := &buildState{builder: b}
	if b.opts.PreserveOrder {
		nodes, ok := value.([]any)
		if !ok {
			return "", errors.New("xmlparser: ordered builder expects []any")
		}
		if err := state.orderedNodes(nodes, 0, true); err != nil {
			return "", err
		}
	} else {
		m, ok := value.(map[string]any)
		if !ok {
			return "", errors.New("xmlparser: builder expects map[string]any")
		}
		for _, key := range sortedKeys(m) {
			if err := state.element(key, m[key], 0, true); err != nil {
				return "", err
			}
		}
	}
	if state.err != nil {
		return "", state.err
	}
	out := state.text.String()
	// Ensure the result is a single document and that the declaration is valid.
	if err := (Validator{MaxBytes: b.opts.MaxBytes, MaxDepth: b.opts.MaxDepth, MaxNodes: b.opts.MaxNodes}).Validate(out); err != nil {
		return "", err
	}
	return out, nil
}

func sortedKeys(m map[string]any) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func (s *buildState) attributeNames(m map[string]any) []string {
	return sortedKeys(m)
}

func (s *buildState) attrs(m map[string]any, declaration bool) error {
	keys := s.attributeNames(m)
	if declaration {
		order := map[string]int{"version": 0, "encoding": 1, "standalone": 2}
		sort.SliceStable(keys, func(i, j int) bool {
			ai, aok := order[strings.TrimPrefix(keys[i], s.builder.opts.AttributeNamePrefix)]
			aj, bok := order[strings.TrimPrefix(keys[j], s.builder.opts.AttributeNamePrefix)]
			if aok != bok {
				return aok
			}
			return ai < aj
		})
	}
	for _, key := range keys {
		if !strings.HasPrefix(key, s.builder.opts.AttributeNamePrefix) {
			return fmt.Errorf("xmlparser: attribute key %q is missing prefix", key)
		}
		name := strings.TrimPrefix(key, s.builder.opts.AttributeNamePrefix)
		if !validName(name) {
			return fmt.Errorf("xmlparser: invalid attribute name %q", name)
		}
		value, err := scalar(m[key])
		if err != nil {
			return err
		}
		s.write(" " + name + "=\"")
		if err = s.escaped(value); err != nil {
			return err
		}
		s.write("\"")
	}
	return s.err
}

func (s *buildState) extract(m map[string]any) (attrs map[string]any, keys []string, err error) {
	attrs = make(map[string]any)
	opts := s.builder.opts
	if !s.builder.ignoreAttrs && opts.AttributesGroupName != "" {
		if group, found := m[opts.AttributesGroupName]; found {
			raw, ok := group.(map[string]any)
			if !ok {
				return nil, nil, errors.New("xmlparser: attribute group must be map[string]any")
			}
			for key, value := range raw {
				if !strings.HasPrefix(key, opts.AttributeNamePrefix) {
					key = opts.AttributeNamePrefix + key
				}
				if _, exists := attrs[key]; exists {
					return nil, nil, errors.New("xmlparser: duplicate normalized attribute name")
				}
				attrs[key] = value
			}
		}
	}
	for _, key := range sortedKeys(m) {
		if !s.builder.ignoreAttrs {
			if opts.AttributesGroupName != "" && key == opts.AttributesGroupName {
				continue
			}
			if opts.AttributesGroupName == "" && strings.HasPrefix(key, opts.AttributeNamePrefix) {
				attrs[key] = m[key]
				continue
			}
		}
		if key != opts.TextNodeName {
			keys = append(keys, key)
		}
	}
	return attrs, keys, nil
}

func (s *buildState) element(name string, value any, depth int, pretty bool) error {
	if err := s.visit(depth + 1); err != nil {
		return err
	}
	if array, ok := value.([]any); ok {
		for _, item := range array {
			if _, nested := item.([]any); nested {
				return errors.New("xmlparser: nested repeated-element arrays are unsupported")
			}
			if err := s.element(name, item, depth, pretty); err != nil {
				return err
			}
		}
		return nil
	}
	if strings.HasPrefix(name, "?") {
		return s.processingInstruction(name, value, depth, pretty)
	}
	if !validName(name) {
		return fmt.Errorf("xmlparser: invalid element name %q", name)
	}
	if pretty {
		s.indentation(depth)
	}
	s.write("<" + name)
	if m, ok := value.(map[string]any); ok {
		attrs, keys, err := s.extract(m)
		if err != nil {
			return err
		}
		if err := s.attrs(attrs, false); err != nil {
			return err
		}
		text, hasText := m[s.builder.opts.TextNodeName]
		if len(keys) == 0 && (!hasText || text == nil || text == "") && s.builder.opts.SuppressEmptyNode {
			s.write("/>")
		} else {
			s.write(">")
			// For mixed content use inline serialization to avoid adding whitespace.
			block := pretty && s.builder.opts.Format && len(keys) > 0 && !hasText
			if block {
				s.newline()
			}
			if hasText && text != nil {
				str, err := scalar(text)
				if err != nil {
					return err
				}
				if err := s.escaped(str); err != nil {
					return err
				}
			}
			for _, key := range keys {
				if err := s.element(key, m[key], depth+1, block); err != nil {
					return err
				}
			}
			if block {
				s.indentation(depth)
			}
			s.write("</" + name + ">")
		}
	} else {
		str, err := scalar(value)
		if err != nil {
			return err
		}
		if value == nil || str == "" && s.builder.opts.SuppressEmptyNode {
			s.write("/>")
		} else {
			s.write(">")
			if err := s.escaped(str); err != nil {
				return err
			}
			s.write("</" + name + ">")
		}
	}
	if pretty {
		s.newline()
	}
	return s.err
}

func (s *buildState) processingInstruction(name string, value any, depth int, pretty bool) error {
	target := strings.TrimPrefix(name, "?")
	if !validName(target) {
		return errors.New("xmlparser: invalid processing instruction target")
	}
	if pretty {
		s.indentation(depth)
	}
	s.write("<?" + target)
	if m, ok := value.(map[string]any); ok {
		attrs, keys, err := s.extract(m)
		if err != nil {
			return err
		}
		if len(keys) > 0 {
			return errors.New("xmlparser: processing instructions may contain only attributes")
		}
		if text, exists := m[s.builder.opts.TextNodeName]; exists && text != "" && text != nil {
			return errors.New("xmlparser: processing instruction text is unsupported")
		}
		if err := s.attrs(attrs, target == "xml"); err != nil {
			return err
		}
	} else if value != "" && value != nil {
		return errors.New("xmlparser: processing instruction text is unsupported")
	}
	s.write("?>")
	if pretty {
		s.newline()
	}
	return s.err
}

func (s *buildState) orderedNodes(nodes []any, depth int, pretty bool) error {
	for _, entry := range nodes {
		if err := s.visit(depth + 1); err != nil {
			return err
		}
		node, ok := entry.(map[string]any)
		if !ok {
			return errors.New("xmlparser: ordered node must be a map")
		}
		var name string
		var value any
		for key, v := range node {
			if key == ":@" {
				continue
			}
			if name != "" {
				return errors.New("xmlparser: ordered node must have exactly one name")
			}
			name, value = key, v
		}
		if name == "" {
			return errors.New("xmlparser: missing ordered node name")
		}
		if name == s.builder.opts.TextNodeName {
			if len(node) != 1 {
				return errors.New("xmlparser: text node cannot have attributes")
			}
			str, err := scalar(value)
			if err != nil {
				return err
			}
			if err := s.escaped(str); err != nil {
				return err
			}
			continue
		}
		children, ok := value.([]any)
		if !ok {
			return errors.New("xmlparser: ordered element contents must be []any")
		}
		var attrs map[string]any
		if raw, exists := node[":@"]; exists && !s.builder.ignoreAttrs {
			attrs, ok = raw.(map[string]any)
			if !ok {
				return errors.New("xmlparser: ordered attributes must be a map")
			}
		}
		if strings.HasPrefix(name, "?") {
			m := make(map[string]any, len(attrs))
			for k, v := range attrs {
				m[k] = v
			}
			for _, child := range children {
				part, ok := child.(map[string]any)
				if !ok || len(part) != 1 || part[s.builder.opts.TextNodeName] != "" {
					return errors.New("xmlparser: ordered processing instruction data is unsupported")
				}
			}
			if err := s.processingInstruction(name, m, depth, pretty); err != nil {
				return err
			}
			continue
		}
		if !validName(name) {
			return fmt.Errorf("xmlparser: invalid element name %q", name)
		}
		if pretty {
			s.indentation(depth)
		}
		s.write("<" + name)
		if err := s.attrs(attrs, false); err != nil {
			return err
		}
		if len(children) == 0 && s.builder.opts.SuppressEmptyNode {
			s.write("/>")
		} else {
			s.write(">")
			hasText := false
			for _, child := range children {
				if m, ok := child.(map[string]any); ok {
					if _, found := m[s.builder.opts.TextNodeName]; found {
						hasText = true
					}
				}
			}
			block := pretty && s.builder.opts.Format && !hasText && len(children) > 0
			if block {
				s.newline()
			}
			if err := s.orderedNodes(children, depth+1, block); err != nil {
				return err
			}
			if block {
				s.indentation(depth)
			}
			s.write("</" + name + ">")
		}
		if pretty {
			s.newline()
		}
	}
	return s.err
}

func scalar(value any) (string, error) {
	switch v := value.(type) {
	case nil:
		return "", nil
	case string:
		return v, nil
	case bool:
		return strconv.FormatBool(v), nil
	case json.Number:
		if _, err := strconv.ParseFloat(string(v), 64); err != nil || !decimalPattern.MatchString(string(v)) {
			return "", errors.New("xmlparser: invalid JSON number")
		}
		return string(v), nil
	case float64:
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return "", errors.New("xmlparser: non-finite numbers are unsupported")
		}
		if v == 0 {
			return "0", nil
		}
		return strconv.FormatFloat(v, 'g', -1, 64), nil
	case float32:
		if math.IsNaN(float64(v)) || math.IsInf(float64(v), 0) {
			return "", errors.New("xmlparser: non-finite numbers are unsupported")
		}
		if v == 0 {
			return "0", nil
		}
		return strconv.FormatFloat(float64(v), 'g', -1, 32), nil
	case int, int8, int16, int32, int64, uint, uint8, uint16, uint32, uint64:
		return fmt.Sprint(v), nil
	default:
		return "", fmt.Errorf("xmlparser: unsupported scalar type %T", value)
	}
}

func (s *buildState) escaped(value string) error {
	if !utf8.ValidString(value) {
		return errors.New("xmlparser: invalid UTF-8")
	}
	for _, r := range value {
		if !validCharacter(r) {
			return fmt.Errorf("xmlparser: invalid XML character U+%04X", r)
		}
		switch r {
		case '&':
			s.write("&amp;")
		case '<':
			s.write("&lt;")
		case '>':
			s.write("&gt;")
		case '"':
			s.write("&quot;")
		case '\'':
			s.write("&apos;")
		default:
			s.write(string(r))
		}
		if s.err != nil {
			return s.err
		}
	}
	return nil
}

func validCharacter(r rune) bool {
	return r == 0x9 || r == 0xa || r == 0xd || r >= 0x20 && r <= 0xd7ff || r >= 0xe000 && r <= 0xfffd || r >= 0x10000 && r <= 0x10ffff
}
func nameStart(r rune) bool {
	return r == '_' || r >= 'A' && r <= 'Z' || r >= 'a' && r <= 'z' || r >= 0xc0 && r <= 0xd6 || r >= 0xd8 && r <= 0xf6 || r >= 0xf8 && r <= 0x2ff || r >= 0x370 && r <= 0x37d || r >= 0x37f && r <= 0x1fff || r >= 0x200c && r <= 0x200d || r >= 0x2070 && r <= 0x218f || r >= 0x2c00 && r <= 0x2fef || r >= 0x3001 && r <= 0xd7ff || r >= 0xf900 && r <= 0xfdcf || r >= 0xfdf0 && r <= 0xfffd || r >= 0x10000 && r <= 0xeffff
}
func validName(name string) bool {
	if name == "" || !utf8.ValidString(name) {
		return false
	}
	parts := strings.Split(name, ":")
	if len(parts) > 2 {
		return false
	}
	for _, part := range parts {
		if part == "" {
			return false
		}
		for i, r := range part {
			if i == 0 {
				if !nameStart(r) {
					return false
				}
			} else if !nameStart(r) && r != '-' && r != '.' && !(r >= '0' && r <= '9') && r != 0xb7 && !(r >= 0x300 && r <= 0x36f) && !(r >= 0x203f && r <= 0x2040) {
				return false
			}
		}
	}
	return true
}
