// Package validator contains scoped string-format validation predicates.
package validator

import (
	"encoding/base64"
	"encoding/json"
	"net/netip"
	"regexp"
	"strings"
	"unicode/utf8"
)

var (
	integer   = regexp.MustCompile(`^[+-]?[0-9]+$`)
	numeric   = regexp.MustCompile(`^[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$`)
	hexcolor  = regexp.MustCompile(`(?i)^#?(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$`)
	uuid      = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)
	alpha     = regexp.MustCompile(`^[A-Za-z]+$`)
	alnum     = regexp.MustCompile(`^[A-Za-z0-9]+$`)
	localpart = regexp.MustCompile(`^[A-Za-z0-9!#$%&'*+/=?^_` + "`" + `{|}~.-]+$`)
	domain    = regexp.MustCompile(`^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$`)
	tld       = regexp.MustCompile(`^[A-Za-z]{2,}$`)
)

func IsInt(s string) bool      { return integer.MatchString(s) }
func IsNumeric(s string) bool  { return numeric.MatchString(s) }
func IsHexColor(s string) bool { return hexcolor.MatchString(s) }
func IsUUID(s string) bool {
	return uuid.MatchString(s) || s == "00000000-0000-0000-0000-000000000000" || strings.EqualFold(s, "ffffffff-ffff-ffff-ffff-ffffffffffff")
}
func IsIP(s string) bool { a, e := netip.ParseAddr(s); return e == nil && a.Zone() == "" }
func IsJSON(s string) bool {
	var v any
	if json.Unmarshal([]byte(s), &v) != nil {
		return false
	}
	switch v.(type) {
	case []any, map[string]any:
		return true
	}
	return false
}
func IsBase64(s string) bool {
	if strings.ContainsAny(s, "\r\n") {
		return false
	}
	_, e := base64.StdEncoding.DecodeString(s)
	return e == nil
}
func IsAlpha(s string) bool        { return alpha.MatchString(s) }
func IsAlphanumeric(s string) bool { return alnum.MatchString(s) }
func IsBoolean(s string) bool      { return s == "true" || s == "false" || s == "0" || s == "1" }
func IsEmpty(s string) bool        { return s == "" }
func IsLength(s string, min, max int) bool {
	n := utf8.RuneCountInString(s)
	return min >= 0 && max >= min && n >= min && n <= max
}
func Contains(s, needle string) bool { return strings.Contains(s, needle) }
func Equals(s, other string) bool    { return s == other }
func IsEmail(s string) bool {
	if len(s) > 254 || strings.Count(s, "@") != 1 {
		return false
	}
	l, d, _ := strings.Cut(s, "@")
	if len(l) > 64 || !localpart.MatchString(l) || strings.HasPrefix(l, ".") || strings.HasSuffix(l, ".") || strings.Contains(l, "..") {
		return false
	}
	parts := strings.Split(d, ".")
	if len(parts) < 2 || !tld.MatchString(parts[len(parts)-1]) {
		return false
	}
	for _, p := range parts {
		if len(p) > 63 || !domain.MatchString(p) {
			return false
		}
	}
	return true
}
