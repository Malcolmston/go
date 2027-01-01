// Package he implements HTML entity encoding, text-context decoding and escaping.
package he

import (
	"html"
	"strconv"
	"strings"
)

type Options struct {
	Decimal            bool
	EncodeEverything   bool
	AllowUnsafeSymbols bool
}

func unsafe(r rune) bool {
	return r == '&' || r == '<' || r == '>' || r == '"' || r == '\'' || r == '`'
}

// Encode represents non-ASCII characters and unsafe symbols using numeric entities.
func Encode(s string, o Options) string {
	var b strings.Builder
	for _, r := range s {
		encode := o.EncodeEverything || r > 126 || (r < 32 && r != '\r' && r != '\n') || (unsafe(r) && !o.AllowUnsafeSymbols)
		// The upstream encoder leaves U+0000 alone.
		if !encode || r == 0 {
			b.WriteRune(r)
			continue
		}
		if o.Decimal {
			b.WriteString("&#")
			b.WriteString(strconv.FormatInt(int64(r), 10))
		} else {
			b.WriteString("&#x")
			b.WriteString(strings.ToUpper(strconv.FormatInt(int64(r), 16)))
		}
		b.WriteByte(';')
	}
	return b.String()
}

// Decode interprets HTML5 entities in text context, delegating the named entity table to the Go standard library.
func Decode(s string) string { return html.UnescapeString(s) }

var escaper = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\"", "&quot;", "'", "&#x27;", "`", "&#x60;")

// Escape escapes the six unsafe HTML symbols without encoding other characters.
func Escape(s string) string { return escaper.Replace(s) }

// Unescape interprets HTML entities, like Decode.
func Unescape(s string) string { return Decode(s) }
