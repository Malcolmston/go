package markdown

import (
	"strings"
	"unicode"
)

const codeIndent = 4
const tabStop = 4

func isSpaceOrTab(c byte) bool { return c == ' ' || c == '\t' }

func isLineEnd(c byte) bool { return c == '\n' || c == '\r' || c == 0 }

func isASCIISpace(c byte) bool {
	return c == ' ' || c == '\t' || c == '\n' || c == '\v' || c == '\f' || c == '\r'
}

func isDigit(c byte) bool { return c >= '0' && c <= '9' }

func isAlpha(c byte) bool {
	return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
}

func isAlnum(c byte) bool { return isAlpha(c) || isDigit(c) }

func isHexDigit(c byte) bool {
	return isDigit(c) || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')
}

// isUnicodeWhitespace reports whether r is a CommonMark "Unicode whitespace
// character": a Zs character, tab, line feed, form feed or carriage return.
func isUnicodeWhitespace(r rune) bool {
	switch r {
	case ' ', '\t', '\n', '\f', '\r':
		return true
	}
	return unicode.Is(unicode.Zs, r)
}

// isUnicodePunct reports whether r is a CommonMark "Unicode punctuation
// character": one of the Unicode general categories P* or S*.
func isUnicodePunct(r rune) bool {
	return unicode.IsPunct(r) || unicode.IsSymbol(r)
}

func peek(b []byte, i int) byte {
	if i < 0 || i >= len(b) {
		return 0
	}
	return b[i]
}

// scanATXHeadingStart returns the number of bytes consumed by an ATX heading
// marker starting at i (the hashes plus the required following whitespace), or
// 0 when there is no marker.
func scanATXHeadingStart(b []byte, i int) int {
	n := 0
	for peek(b, i+n) == '#' {
		n++
	}
	if n < 1 || n > 6 {
		return 0
	}
	j := i + n
	c := peek(b, j)
	if c == '\n' || c == 0 {
		return n + 1
	}
	if !isSpaceOrTab(c) {
		return 0
	}
	for isSpaceOrTab(peek(b, j)) {
		j++
	}
	return j - i
}

// scanOpenCodeFence returns the length of a code fence opening at i, or 0.
func scanOpenCodeFence(b []byte, i int) int {
	c := peek(b, i)
	if c != '`' && c != '~' {
		return 0
	}
	n := 0
	for peek(b, i+n) == c {
		n++
	}
	if n < 3 {
		return 0
	}
	if c == '`' {
		// The info string of a backtick fence may not contain backticks.
		for j := i + n; j < len(b) && b[j] != '\n'; j++ {
			if b[j] == '`' {
				return 0
			}
		}
	}
	return n
}

// scanCloseCodeFence returns the length of a closing code fence at i that is
// at least length long, or 0.
func scanCloseCodeFence(b []byte, i, length int) int {
	c := peek(b, i)
	if c != '`' && c != '~' {
		return 0
	}
	n := 0
	for peek(b, i+n) == c {
		n++
	}
	if n < length {
		return 0
	}
	j := i + n
	for isSpaceOrTab(peek(b, j)) {
		j++
	}
	if !isLineEnd(peek(b, j)) {
		return 0
	}
	return n
}

// scanThematicBreak returns the number of bytes consumed by a thematic break
// starting at i, or 0.
func scanThematicBreak(b []byte, i int) int {
	c := peek(b, i)
	if c != '*' && c != '-' && c != '_' {
		return 0
	}
	n := 0
	j := i
	for j < len(b) && !isLineEnd(b[j]) {
		switch {
		case b[j] == c:
			n++
		case isSpaceOrTab(b[j]):
		default:
			return 0
		}
		j++
	}
	if n < 3 {
		return 0
	}
	return j - i
}

// scanSetextHeadingLine returns 1 for a "=" underline, 2 for a "-" underline,
// and 0 when the line at i is not a setext heading underline.
func scanSetextHeadingLine(b []byte, i int) int {
	c := peek(b, i)
	if c != '=' && c != '-' {
		return 0
	}
	j := i
	for peek(b, j) == c {
		j++
	}
	for isSpaceOrTab(peek(b, j)) {
		j++
	}
	if !isLineEnd(peek(b, j)) {
		return 0
	}
	if c == '=' {
		return 1
	}
	return 2
}

// blockTags is the CommonMark 0.31.2 list of tag names that begin a type 6
// HTML block.
var blockTags = map[string]bool{}

func init() {
	for _, t := range strings.Fields(`address article aside base basefont blockquote body caption
		center col colgroup dd details dialog dir div dl dt fieldset figcaption figure footer form
		frame frameset h1 h2 h3 h4 h5 h6 head header hr html iframe legend li link main menu
		menuitem nav noframes ol optgroup option p param search section summary table tbody td
		tfoot th thead title tr track ul`) {
		blockTags[t] = true
	}
}

// scanHTMLBlockStart returns the HTML block type (1-6) beginning at i, or 0.
func scanHTMLBlockStart(b []byte, i int) int {
	if peek(b, i) != '<' {
		return 0
	}
	rest := b[i:]
	// type 2: <!--
	if hasPrefixFold(rest, "<!--") {
		return 2
	}
	// type 3: <?
	if hasPrefixFold(rest, "<?") {
		return 3
	}
	// type 5: <![CDATA[
	if hasPrefixFold(rest, "<![CDATA[") {
		return 5
	}
	// type 4: <! followed by an ASCII letter
	if len(rest) > 2 && rest[1] == '!' && isAlpha(rest[2]) {
		return 4
	}
	// type 1 and 6 need a tag name
	j := 1
	if peek(b, i+j) == '/' {
		j++
	}
	start := j
	for isAlnum(peek(b, i+j)) || peek(b, i+j) == '-' {
		j++
	}
	if j == start {
		return 0
	}
	name := strings.ToLower(string(b[i+start : i+j]))
	next := peek(b, i+j)
	switch name {
	case "script", "pre", "style", "textarea":
		if b[i+1] != '/' && (isASCIISpace(next) || next == '>' || next == 0) {
			return 1
		}
	}
	if blockTags[name] {
		if isASCIISpace(next) || next == '>' || next == 0 ||
			(next == '/' && peek(b, i+j+1) == '>') {
			return 6
		}
	}
	return 0
}

// scanHTMLBlockStart7 reports whether a complete open or closing tag, followed
// only by whitespace to the end of the line, begins at i. It returns 7 or 0.
func scanHTMLBlockStart7(b []byte, i int) int {
	n := scanHTMLTag(b, i)
	if n == 0 {
		return 0
	}
	j := i + n
	for isSpaceOrTab(peek(b, j)) {
		j++
	}
	if !isLineEnd(peek(b, j)) {
		return 0
	}
	return 7
}

func hasPrefixFold(b []byte, s string) bool {
	if len(b) < len(s) {
		return false
	}
	return strings.EqualFold(string(b[:len(s)]), s)
}

func containsAt(b []byte, i int, s string) bool {
	for ; i < len(b); i++ {
		if b[i] == '\n' {
			return false
		}
		if i+len(s) <= len(b) && string(b[i:i+len(s)]) == s {
			return true
		}
	}
	return false
}

func containsFoldAt(b []byte, i int, opts ...string) bool {
	for ; i < len(b); i++ {
		if b[i] == '\n' {
			return false
		}
		for _, s := range opts {
			if i+len(s) <= len(b) && strings.EqualFold(string(b[i:i+len(s)]), s) {
				return true
			}
		}
	}
	return false
}

// htmlBlockEnds reports whether the line b (starting at first non-space
// position i) satisfies the end condition for an HTML block of the given type.
func htmlBlockEnds(typ int, b []byte, i int) bool {
	switch typ {
	case 1:
		return containsFoldAt(b, i, "</script>", "</pre>", "</style>", "</textarea>")
	case 2:
		return containsAt(b, i, "-->")
	case 3:
		return containsAt(b, i, "?>")
	case 4:
		return containsAt(b, i, ">")
	case 5:
		return containsAt(b, i, "]]>")
	}
	return false
}

// scanHTMLTag returns the length of a complete HTML tag (open tag, closing
// tag, comment, processing instruction, declaration or CDATA section) starting
// at i, or 0.
func scanHTMLTag(b []byte, i int) int {
	if peek(b, i) != '<' {
		return 0
	}
	switch {
	case peek(b, i+1) == '!':
		return scanHTMLDeclarationLike(b, i)
	case peek(b, i+1) == '?':
		// processing instruction
		for j := i + 2; j+1 < len(b); j++ {
			if b[j] == '?' && b[j+1] == '>' {
				return j + 2 - i
			}
		}
		return 0
	case peek(b, i+1) == '/':
		j := i + 2
		if !isAlpha(peek(b, j)) {
			return 0
		}
		for isAlnum(peek(b, j)) || peek(b, j) == '-' {
			j++
		}
		for isASCIISpace(peek(b, j)) {
			j++
		}
		if peek(b, j) != '>' {
			return 0
		}
		return j + 1 - i
	default:
		return scanHTMLOpenTag(b, i)
	}
}

func scanHTMLDeclarationLike(b []byte, i int) int {
	rest := b[i:]
	if hasPrefixFold(rest, "<!--") {
		// CommonMark 0.31.2: <!--> and <!---> are comments.
		if hasPrefixFold(rest, "<!-->") {
			return 5
		}
		if hasPrefixFold(rest, "<!--->") {
			return 6
		}
		for j := i + 4; j+3 <= len(b); j++ {
			if b[j] == '-' && b[j+1] == '-' && b[j+2] == '>' {
				return j + 3 - i
			}
		}
		return 0
	}
	if hasPrefixFold(rest, "<![CDATA[") {
		for j := i + 9; j+3 <= len(b); j++ {
			if b[j] == ']' && b[j+1] == ']' && b[j+2] == '>' {
				return j + 3 - i
			}
		}
		return 0
	}
	// declaration: <! followed by an ASCII letter, then anything up to >
	if !isAlpha(peek(b, i+2)) {
		return 0
	}
	for j := i + 2; j < len(b); j++ {
		if b[j] == '>' {
			return j + 1 - i
		}
	}
	return 0
}

func scanHTMLOpenTag(b []byte, i int) int {
	j := i + 1
	if !isAlpha(peek(b, j)) {
		return 0
	}
	for isAlnum(peek(b, j)) || peek(b, j) == '-' {
		j++
	}
	for {
		// attributes
		k := j
		for isASCIISpace(peek(b, k)) {
			k++
		}
		if k == j {
			break
		}
		c := peek(b, k)
		if !(isAlpha(c) || c == '_' || c == ':') {
			j = k
			break
		}
		k++
		for {
			c := peek(b, k)
			if isAlnum(c) || c == '_' || c == '.' || c == ':' || c == '-' {
				k++
				continue
			}
			break
		}
		// optional value
		v := k
		for isASCIISpace(peek(b, v)) {
			v++
		}
		if peek(b, v) == '=' {
			v++
			for isASCIISpace(peek(b, v)) {
				v++
			}
			switch peek(b, v) {
			case '\'':
				v++
				for v < len(b) && b[v] != '\'' {
					v++
				}
				if v >= len(b) {
					return 0
				}
				v++
			case '"':
				v++
				for v < len(b) && b[v] != '"' {
					v++
				}
				if v >= len(b) {
					return 0
				}
				v++
			default:
				s := v
				for v < len(b) && !isASCIISpace(b[v]) && !strings.ContainsRune("\"'=<>`", rune(b[v])) {
					v++
				}
				if v == s {
					return 0
				}
			}
			k = v
		}
		j = k
	}
	for isASCIISpace(peek(b, j)) {
		j++
	}
	if peek(b, j) == '/' {
		j++
	}
	if peek(b, j) != '>' {
		return 0
	}
	return j + 1 - i
}
