package markdown

import (
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

// delimiter is an entry on the emphasis delimiter stack described in the
// CommonMark appendix "Phase 2: inline structure".
type delimiter struct {
	cc         byte
	numdelims  int
	origdelims int
	node       *Node
	prev, next *delimiter
	canOpen    bool
	canClose   bool
}

// bracket is an entry on the link/image opener stack.
type bracket struct {
	node         *Node
	prev         *bracket
	prevDelim    *delimiter
	index        int // index just past the opening "["
	image        bool
	active       bool
	bracketAfter bool
}

type inlineParser struct {
	subject    []byte
	pos        int
	delimiters *delimiter
	brackets   *bracket
	refmap     map[string]linkRef
	opts       Options
}

func textNode(s string) *Node { return &Node{Type: Text, Literal: s} }

func (ip *inlineParser) peek() int {
	if ip.pos < len(ip.subject) {
		return int(ip.subject[ip.pos])
	}
	return -1
}

// parse fills block with the inline nodes contained in its accumulated text.
func (ip *inlineParser) parse(block *Node) {
	ip.subject = []byte(strings.TrimSpace(string(block.content)))
	ip.pos = 0
	ip.delimiters = nil
	ip.brackets = nil
	for ip.parseInline(block) {
	}
	block.content = nil
	ip.processEmphasis(nil)
}

func (ip *inlineParser) parseInline(block *Node) bool {
	c := ip.peek()
	if c == -1 {
		return false
	}
	res := false
	switch c {
	case '\n':
		res = ip.parseNewline(block)
	case '\\':
		res = ip.parseBackslash(block)
	case '`':
		res = ip.parseBackticks(block)
	case '*', '_':
		res = ip.handleDelim(byte(c), block)
	case '\'', '"':
		res = ip.opts.Typographer && ip.handleDelim(byte(c), block)
	case '[':
		res = ip.parseOpenBracket(block)
	case '!':
		res = ip.parseBang(block)
	case ']':
		res = ip.parseCloseBracket(block)
	case '<':
		res = ip.parseAutolink(block) || ip.parseHTMLTag(block)
	case '&':
		res = ip.parseEntity(block)
	default:
		res = ip.parseString(block)
	}
	if !res {
		ip.pos++
		block.inlAppend(textNode(string(rune(c))))
	}
	return true
}

const mainStopChars = "\n`[]\\!<&*_'\""

func (ip *inlineParser) parseString(block *Node) bool {
	start := ip.pos
	for ip.pos < len(ip.subject) && !strings.ContainsRune(mainStopChars, rune(ip.subject[ip.pos])) {
		ip.pos++
	}
	if ip.pos == start {
		return false
	}
	s := string(ip.subject[start:ip.pos])
	if ip.opts.Typographer {
		s = smartPunctuation(s)
	}
	block.inlAppend(textNode(s))
	return true
}

func (ip *inlineParser) parseNewline(block *Node) bool {
	ip.pos++
	last := block.inlLast
	if last != nil && last.Type == Text && strings.HasSuffix(last.Literal, " ") {
		hard := strings.HasSuffix(last.Literal, "  ")
		last.Literal = strings.TrimRight(last.Literal, " ")
		if hard {
			block.inlAppend(&Node{Type: HardBreak})
		} else {
			block.inlAppend(&Node{Type: SoftBreak})
		}
	} else {
		block.inlAppend(&Node{Type: SoftBreak})
	}
	for ip.peek() == ' ' {
		ip.pos++
	}
	return true
}

const escapableChars = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~"

func isEscapable(c byte) bool { return strings.IndexByte(escapableChars, c) >= 0 }

func (ip *inlineParser) parseBackslash(block *Node) bool {
	ip.pos++
	switch {
	case ip.peek() == '\n':
		ip.pos++
		block.inlAppend(&Node{Type: HardBreak})
	case ip.pos < len(ip.subject) && isEscapable(ip.subject[ip.pos]):
		block.inlAppend(textNode(string(ip.subject[ip.pos])))
		ip.pos++
	default:
		block.inlAppend(textNode("\\"))
	}
	return true
}

func (ip *inlineParser) parseBackticks(block *Node) bool {
	start := ip.pos
	for ip.peek() == '`' {
		ip.pos++
	}
	ticks := ip.pos - start
	afterOpen := ip.pos
	for ip.pos < len(ip.subject) {
		if ip.subject[ip.pos] != '`' {
			ip.pos++
			continue
		}
		runStart := ip.pos
		for ip.peek() == '`' {
			ip.pos++
		}
		if ip.pos-runStart == ticks {
			contents := strings.ReplaceAll(string(ip.subject[afterOpen:runStart]), "\n", " ")
			if len(contents) > 0 && strings.Trim(contents, " ") != "" &&
				contents[0] == ' ' && contents[len(contents)-1] == ' ' {
				contents = contents[1 : len(contents)-1]
			}
			block.inlAppend(&Node{Type: Code, Literal: contents})
			return true
		}
	}
	ip.pos = afterOpen
	block.inlAppend(textNode(strings.Repeat("`", ticks)))
	return true
}

// scanEntity returns the length of an HTML entity reference at i and its
// decoded replacement text, or 0.
func scanEntity(b []byte, i int) (int, string) {
	if peek(b, i) != '&' {
		return 0, ""
	}
	j := i + 1
	if peek(b, j) == '#' {
		j++
		if peek(b, j) == 'x' || peek(b, j) == 'X' {
			j++
			s := j
			for j < len(b) && isHexDigit(b[j]) && j-s < 6 {
				j++
			}
			if j == s || peek(b, j) != ';' {
				return 0, ""
			}
			n, _ := strconv.ParseInt(string(b[s:j]), 16, 32)
			return j + 1 - i, codepointString(rune(n))
		}
		s := j
		for j < len(b) && isDigit(b[j]) && j-s < 7 {
			j++
		}
		if j == s || peek(b, j) != ';' {
			return 0, ""
		}
		n, _ := strconv.ParseInt(string(b[s:j]), 10, 64)
		return j + 1 - i, codepointString(rune(n))
	}
	s := j
	if !isAlpha(peek(b, j)) {
		return 0, ""
	}
	for j < len(b) && isAlnum(b[j]) && j-s < 32 {
		j++
	}
	if peek(b, j) != ';' {
		return 0, ""
	}
	name := string(b[i : j+1])
	if v, ok := htmlEntities[name]; ok {
		return j + 1 - i, v
	}
	return 0, ""
}

func codepointString(r rune) string {
	if r == 0 || r > 0x10FFFF || (r >= 0xD800 && r <= 0xDFFF) {
		return "�"
	}
	return string(r)
}

func (ip *inlineParser) parseEntity(block *Node) bool {
	n, s := scanEntity(ip.subject, ip.pos)
	if n == 0 {
		return false
	}
	ip.pos += n
	block.inlAppend(textNode(s))
	return true
}

func (ip *inlineParser) parseAutolink(block *Node) bool {
	if n, dest := scanEmailAutolink(ip.subject, ip.pos); n > 0 {
		ip.pos += n
		node := &Node{Type: Link, Destination: "mailto:" + dest}
		node.inlAppend(textNode(dest))
		block.inlAppend(node)
		return true
	}
	if n, dest := scanURIAutolink(ip.subject, ip.pos); n > 0 {
		ip.pos += n
		node := &Node{Type: Link, Destination: dest}
		node.inlAppend(textNode(dest))
		block.inlAppend(node)
		return true
	}
	return false
}

// scanURIAutolink matches <scheme:rest> where scheme is 2-32 characters.
func scanURIAutolink(b []byte, i int) (int, string) {
	if peek(b, i) != '<' {
		return 0, ""
	}
	j := i + 1
	if !isAlpha(peek(b, j)) {
		return 0, ""
	}
	j++
	n := 1
	for j < len(b) && (isAlnum(b[j]) || b[j] == '.' || b[j] == '+' || b[j] == '-') {
		j++
		n++
	}
	if n < 2 || n > 32 || peek(b, j) != ':' {
		return 0, ""
	}
	j++
	for j < len(b) {
		c := b[j]
		if c == '>' {
			return j + 1 - i, string(b[i+1 : j])
		}
		if c == '<' || c <= 0x20 {
			return 0, ""
		}
		j++
	}
	return 0, ""
}

func isEmailLocalChar(c byte) bool {
	return isAlnum(c) || strings.IndexByte(".!#$%&'*+/=?^_`{|}~-", c) >= 0
}

func scanEmailAutolink(b []byte, i int) (int, string) {
	if peek(b, i) != '<' {
		return 0, ""
	}
	j := i + 1
	s := j
	for j < len(b) && isEmailLocalChar(b[j]) {
		j++
	}
	if j == s || peek(b, j) != '@' {
		return 0, ""
	}
	j++
	for {
		ls := j
		if !isAlnum(peek(b, j)) {
			return 0, ""
		}
		j++
		for j < len(b) && (isAlnum(b[j]) || b[j] == '-') {
			j++
		}
		if j-ls > 63 || b[j-1] == '-' {
			return 0, ""
		}
		if peek(b, j) == '.' {
			j++
			continue
		}
		break
	}
	if peek(b, j) != '>' {
		return 0, ""
	}
	return j + 1 - i, string(b[s:j])
}

func (ip *inlineParser) parseHTMLTag(block *Node) bool {
	n := scanHTMLTag(ip.subject, ip.pos)
	if n == 0 {
		return false
	}
	lit := string(ip.subject[ip.pos : ip.pos+n])
	ip.pos += n
	block.inlAppend(&Node{Type: HTMLInline, Literal: lit})
	return true
}

type delimRun struct {
	numdelims int
	canOpen   bool
	canClose  bool
}

func (ip *inlineParser) scanDelims(cc byte) *delimRun {
	numdelims := 0
	startpos := ip.pos
	if cc == '\'' || cc == '"' {
		numdelims++
		ip.pos++
	} else {
		for ip.peek() == int(cc) {
			numdelims++
			ip.pos++
		}
	}
	if numdelims == 0 {
		return nil
	}
	charBefore := rune('\n')
	if startpos > 0 {
		charBefore, _ = utf8.DecodeLastRune(ip.subject[:startpos])
	}
	charAfter := rune('\n')
	if ip.pos < len(ip.subject) {
		charAfter, _ = utf8.DecodeRune(ip.subject[ip.pos:])
	}

	afterWS := isUnicodeWhitespace(charAfter)
	afterPunct := isUnicodePunct(charAfter)
	beforeWS := isUnicodeWhitespace(charBefore)
	beforePunct := isUnicodePunct(charBefore)

	leftFlanking := !afterWS && (!afterPunct || beforeWS || beforePunct)
	rightFlanking := !beforeWS && (!beforePunct || afterWS || afterPunct)

	var canOpen, canClose bool
	switch cc {
	case '_':
		canOpen = leftFlanking && (!rightFlanking || beforePunct)
		canClose = rightFlanking && (!leftFlanking || afterPunct)
	case '\'', '"':
		canOpen = leftFlanking && !rightFlanking && charBefore != ']' && charBefore != ')'
		canClose = rightFlanking
	default:
		canOpen = leftFlanking
		canClose = rightFlanking
	}
	ip.pos = startpos
	return &delimRun{numdelims: numdelims, canOpen: canOpen, canClose: canClose}
}

func (ip *inlineParser) handleDelim(cc byte, block *Node) bool {
	res := ip.scanDelims(cc)
	if res == nil {
		return false
	}
	startpos := ip.pos
	ip.pos += res.numdelims
	var contents string
	switch cc {
	case '\'':
		contents = "’"
	case '"':
		contents = "“"
	default:
		contents = string(ip.subject[startpos:ip.pos])
	}
	node := textNode(contents)
	block.inlAppend(node)

	if (res.canOpen || res.canClose) && (ip.opts.Typographer || (cc != '\'' && cc != '"')) {
		d := &delimiter{cc: cc, numdelims: res.numdelims, origdelims: res.numdelims,
			node: node, prev: ip.delimiters, canOpen: res.canOpen, canClose: res.canClose}
		if d.prev != nil {
			d.prev.next = d
		}
		ip.delimiters = d
	}
	return true
}

func (ip *inlineParser) removeDelimiter(d *delimiter) {
	if d.prev != nil {
		d.prev.next = d.next
	}
	if d.next == nil {
		ip.delimiters = d.prev
	} else {
		d.next.prev = d.prev
	}
}

func removeDelimitersBetween(bottom, top *delimiter) {
	if bottom.next != top {
		bottom.next = top
		top.prev = bottom
	}
}

func (ip *inlineParser) processEmphasis(stackBottom *delimiter) {
	type key struct {
		mod int
		cc  byte
	}
	openersBottom := map[key]*delimiter{}
	bottomFor := func(mod int, cc byte) *delimiter {
		if d, ok := openersBottom[key{mod, cc}]; ok {
			return d
		}
		return stackBottom
	}

	// find first closer above stackBottom
	closer := ip.delimiters
	for closer != nil && closer.prev != stackBottom {
		closer = closer.prev
	}

	for closer != nil {
		closercc := closer.cc
		if !closer.canClose {
			closer = closer.next
			continue
		}
		opener := closer.prev
		openerFound := false
		oddMatch := false
		limit := bottomFor(closer.origdelims%3, closercc)
		for opener != nil && opener != stackBottom && opener != limit {
			oddMatch = (closer.canOpen || opener.canClose) &&
				closer.origdelims%3 != 0 &&
				(opener.origdelims+closer.origdelims)%3 == 0
			if opener.cc == closer.cc && opener.canOpen && !oddMatch {
				openerFound = true
				break
			}
			opener = opener.prev
		}
		oldCloser := closer

		if closercc == '*' || closercc == '_' {
			if !openerFound {
				closer = closer.next
			} else {
				useDelims := 1
				if closer.numdelims >= 2 && opener.numdelims >= 2 {
					useDelims = 2
				}
				openerInl := opener.node
				closerInl := closer.node
				opener.numdelims -= useDelims
				closer.numdelims -= useDelims
				openerInl.Literal = openerInl.Literal[:len(openerInl.Literal)-useDelims]
				closerInl.Literal = closerInl.Literal[:len(closerInl.Literal)-useDelims]

				typ := Emph
				if useDelims == 2 {
					typ = Strong
				}
				emph := &Node{Type: typ}
				for tmp := openerInl.inlNext; tmp != nil && tmp != closerInl; {
					next := tmp.inlNext
					emph.inlAppend(tmp)
					tmp = next
				}
				openerInl.inlInsertAfter(emph)

				removeDelimitersBetween(opener, closer)

				if opener.numdelims == 0 {
					openerInl.inlUnlink()
					ip.removeDelimiter(opener)
				}
				if closer.numdelims == 0 {
					closerInl.inlUnlink()
					tempstack := closer.next
					ip.removeDelimiter(closer)
					closer = tempstack
				}
			}
		} else if closercc == '\'' {
			closer.node.Literal = "’"
			if openerFound {
				opener.node.Literal = "‘"
			}
			closer = closer.next
		} else if closercc == '"' {
			closer.node.Literal = "”"
			if openerFound {
				opener.node.Literal = "“"
			}
			closer = closer.next
		}

		if !openerFound {
			openersBottom[key{oldCloser.origdelims % 3, closercc}] = oldCloser.prev
			if !oldCloser.canOpen {
				ip.removeDelimiter(oldCloser)
			}
		}
	}

	for ip.delimiters != nil && ip.delimiters != stackBottom {
		ip.removeDelimiter(ip.delimiters)
	}
}

func (ip *inlineParser) addBracket(node *Node, index int, image bool) {
	if ip.brackets != nil {
		ip.brackets.bracketAfter = true
	}
	ip.brackets = &bracket{node: node, prev: ip.brackets, prevDelim: ip.delimiters,
		index: index, image: image, active: true}
}

func (ip *inlineParser) removeBracket() {
	if ip.brackets != nil {
		ip.brackets = ip.brackets.prev
	}
}

func (ip *inlineParser) parseOpenBracket(block *Node) bool {
	startpos := ip.pos
	ip.pos++
	node := textNode("[")
	block.inlAppend(node)
	ip.addBracket(node, startpos+1, false)
	return true
}

func (ip *inlineParser) parseBang(block *Node) bool {
	startpos := ip.pos
	ip.pos++
	if ip.peek() == '[' {
		ip.pos++
		node := textNode("![")
		block.inlAppend(node)
		ip.addBracket(node, startpos+2, true)
	} else {
		block.inlAppend(textNode("!"))
	}
	return true
}

// spnl skips optional whitespace containing at most one line ending.
func (ip *inlineParser) spnl() {
	seenNewline := false
	for ip.pos < len(ip.subject) {
		c := ip.subject[ip.pos]
		if c == ' ' || c == '\t' {
			ip.pos++
			continue
		}
		if c == '\n' && !seenNewline {
			seenNewline = true
			ip.pos++
			continue
		}
		break
	}
}

// parseLinkLabel returns the length of a bracketed link label starting at the
// current position, including both brackets, or 0.
func (ip *inlineParser) parseLinkLabel() int {
	if ip.peek() != '[' {
		return 0
	}
	start := ip.pos
	i := ip.pos + 1
	n := 0
	for i < len(ip.subject) {
		c := ip.subject[i]
		switch {
		case c == ']':
			ip.pos = i + 1
			return ip.pos - start
		case c == '[':
			return 0
		case c == '\\':
			i += 2
			n++
		default:
			i++
			n++
		}
		if n > 1000 {
			return 0
		}
	}
	return 0
}

func (ip *inlineParser) parseLinkDestination() (string, bool) {
	if ip.peek() == '<' {
		save := ip.pos
		i := ip.pos + 1
		for i < len(ip.subject) {
			c := ip.subject[i]
			switch {
			case c == '>':
				dest := string(ip.subject[save+1 : i])
				ip.pos = i + 1
				return unescapeString(dest), true
			case c == '<' || c == '\n':
				ip.pos = save
				return "", false
			case c == '\\' && i+1 < len(ip.subject) && ip.subject[i+1] != '\n':
				i += 2
			default:
				i++
			}
		}
		ip.pos = save
		return "", false
	}
	savepos := ip.pos
	openparens := 0
	c := -1
	for {
		c = ip.peek()
		if c == -1 {
			break
		}
		switch {
		case c == '\\' && ip.pos+1 < len(ip.subject) && isEscapable(ip.subject[ip.pos+1]):
			ip.pos += 2
		case c == '(':
			ip.pos++
			openparens++
		case c == ')':
			if openparens < 1 {
				goto done
			}
			ip.pos++
			openparens--
		case c == ' ' || c == '\t' || c == '\n' || c == '\v' || c == '\f' || c == '\r':
			goto done
		default:
			ip.pos++
		}
	}
done:
	if ip.pos == savepos && c != ')' {
		return "", false
	}
	if openparens != 0 {
		return "", false
	}
	return unescapeString(string(ip.subject[savepos:ip.pos])), true
}

func (ip *inlineParser) parseLinkTitle() (string, bool) {
	c := ip.peek()
	var closer byte
	switch c {
	case '"':
		closer = '"'
	case '\'':
		closer = '\''
	case '(':
		closer = ')'
	default:
		return "", false
	}
	save := ip.pos
	i := ip.pos + 1
	for i < len(ip.subject) {
		ch := ip.subject[i]
		switch {
		case ch == '\\' && i+1 < len(ip.subject):
			i += 2
		case ch == closer:
			title := string(ip.subject[save+1 : i])
			ip.pos = i + 1
			return unescapeString(title), true
		case closer == ')' && ch == '(':
			ip.pos = save
			return "", false
		default:
			i++
		}
	}
	ip.pos = save
	return "", false
}

// atLineEnd reports whether only spaces and tabs remain before the next line
// ending or the end of the subject, consuming them when so.
func (ip *inlineParser) atLineEnd() bool {
	i := ip.pos
	for i < len(ip.subject) && (ip.subject[i] == ' ' || ip.subject[i] == '\t') {
		i++
	}
	if i >= len(ip.subject) {
		ip.pos = i
		return true
	}
	if ip.subject[i] == '\n' {
		ip.pos = i + 1
		return true
	}
	return false
}

// normalizeReference folds a link label to its canonical form.
func normalizeReference(s string) string {
	s = strings.TrimSpace(s)
	var b strings.Builder
	space := false
	for _, r := range s {
		if r == ' ' || r == '\t' || r == '\n' || r == '\r' {
			space = true
			continue
		}
		if space && b.Len() > 0 {
			b.WriteByte(' ')
		}
		space = false
		b.WriteRune(r)
	}
	return fullFold(b.String())
}

// fullFold applies the case folding CommonMark prescribes for link labels:
// lowercase, then uppercase using the full (expanding) Unicode mappings.
func fullFold(s string) string {
	s = strings.ToLower(s)
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if u, ok := fullUpperCase[r]; ok {
			b.WriteString(u)
			continue
		}
		b.WriteRune(unicode.ToUpper(r))
	}
	return b.String()
}

func (ip *inlineParser) parseCloseBracket(block *Node) bool {
	startpos := ip.pos
	ip.pos++

	opener := ip.brackets
	if opener == nil {
		block.inlAppend(textNode("]"))
		return true
	}
	if !opener.active {
		block.inlAppend(textNode("]"))
		ip.removeBracket()
		return true
	}

	isImage := opener.image
	savepos := ip.pos
	matched := false
	dest := ""
	title := ""

	// Inline link?
	if ip.peek() == '(' {
		ip.pos++
		ip.spnl()
		if d, ok := ip.parseLinkDestination(); ok {
			beforeTitle := ip.pos
			ip.spnl()
			if ip.pos != beforeTitle {
				if t, ok := ip.parseLinkTitle(); ok {
					title = t
				} else {
					ip.pos = beforeTitle
				}
			}
			ip.spnl()
			if ip.peek() == ')' {
				ip.pos++
				dest = d
				matched = true
			}
		}
		if !matched {
			ip.pos = savepos
			title = ""
		}
	}

	if !matched {
		beforelabel := ip.pos
		n := ip.parseLinkLabel()
		var reflabel string
		if n > 2 {
			reflabel = string(ip.subject[beforelabel+1 : beforelabel+n-1])
		} else if !opener.bracketAfter {
			reflabel = string(ip.subject[opener.index:startpos])
		}
		if n == 0 {
			ip.pos = savepos
		}
		if reflabel != "" {
			if ref, ok := ip.refmap[normalizeReference(reflabel)]; ok {
				dest = ref.destination
				title = ref.title
				matched = true
			}
		}
	}

	if matched {
		typ := Link
		if isImage {
			typ = Image
		}
		node := &Node{Type: typ, Destination: dest, Title: title}
		for tmp := opener.node.inlNext; tmp != nil; {
			next := tmp.inlNext
			node.inlAppend(tmp)
			tmp = next
		}
		block.inlAppend(node)
		ip.processEmphasis(opener.prevDelim)
		ip.removeBracket()
		opener.node.inlUnlink()

		if !isImage {
			for b := ip.brackets; b != nil; b = b.prev {
				if !b.image {
					b.active = false
				}
			}
		}
		return true
	}

	ip.removeBracket()
	ip.pos = startpos + 1
	block.inlAppend(textNode("]"))
	return true
}

// parseReference parses one link reference definition at the start of s,
// recording it in the parser's reference map. It returns the number of bytes
// consumed, or 0 when s does not begin with a definition.
func (p *blockParser) parseReference(s []byte) int {
	ip := &inlineParser{subject: s, refmap: p.refmap, opts: p.opts}
	return ip.parseReferenceDefinition()
}

func (ip *inlineParser) parseReferenceDefinition() int {
	startpos := ip.pos

	n := ip.parseLinkLabel()
	if n == 0 {
		return 0
	}
	rawlabel := string(ip.subject[startpos+1 : startpos+n-1])

	if ip.peek() != ':' {
		ip.pos = startpos
		return 0
	}
	ip.pos++

	ip.spnl()
	dest, ok := ip.parseLinkDestination()
	if !ok {
		ip.pos = startpos
		return 0
	}

	beforetitle := ip.pos
	ip.spnl()
	title := ""
	haveTitle := false
	if ip.pos != beforetitle {
		if t, ok := ip.parseLinkTitle(); ok {
			title = t
			haveTitle = true
		}
	}
	if !haveTitle {
		ip.pos = beforetitle
	}

	if !ip.atLineEnd() {
		if !haveTitle {
			ip.pos = startpos
			return 0
		}
		title = ""
		ip.pos = beforetitle
		if !ip.atLineEnd() {
			ip.pos = startpos
			return 0
		}
	}

	normlabel := normalizeReference(rawlabel)
	if normlabel == "" {
		ip.pos = startpos
		return 0
	}
	if _, exists := ip.refmap[normlabel]; !exists {
		ip.refmap[normlabel] = linkRef{destination: dest, title: title}
	}
	return ip.pos - startpos
}

// unescapeString resolves backslash escapes and entity references in raw
// link destinations, titles and info strings.
func unescapeString(s string) string {
	if !strings.ContainsAny(s, "\\&") {
		return s
	}
	b := []byte(s)
	var out strings.Builder
	out.Grow(len(s))
	for i := 0; i < len(b); {
		switch {
		case b[i] == '\\' && i+1 < len(b) && isEscapable(b[i+1]):
			out.WriteByte(b[i+1])
			i += 2
		case b[i] == '&':
			if n, rep := scanEntity(b, i); n > 0 {
				out.WriteString(rep)
				i += n
				continue
			}
			out.WriteByte(b[i])
			i++
		default:
			out.WriteByte(b[i])
			i++
		}
	}
	return out.String()
}

// smartPunctuation applies the Typographer transformations for ellipses and
// dashes.
func smartPunctuation(s string) string {
	s = strings.ReplaceAll(s, "...", "…")
	var out strings.Builder
	for i := 0; i < len(s); {
		if s[i] != '-' {
			out.WriteByte(s[i])
			i++
			continue
		}
		j := i
		for j < len(s) && s[j] == '-' {
			j++
		}
		n := j - i
		if n < 2 {
			out.WriteString(s[i:j])
			i = j
			continue
		}
		var em, en int
		switch {
		case n%3 == 0:
			em = n / 3
		case n%2 == 0:
			en = n / 2
		case n%3 == 2:
			en, em = 1, (n-2)/3
		default:
			en, em = 2, (n-4)/3
		}
		out.WriteString(strings.Repeat("—", em))
		out.WriteString(strings.Repeat("–", en))
		i = j
	}
	return out.String()
}
