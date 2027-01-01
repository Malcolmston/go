package sqlite

import (
	"math"
	"regexp"
	"strconv"
	"strings"
)

// SQLite's boolean and numeric aggregate contexts read the numeric prefix of
// text (including BLOBs interpreted as text); non-numeric input is zero.
var numericPrefix = regexp.MustCompile(`^[\t\n\v\f\r ]*[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?`)

func sqliteNumericPrefix(v Value) float64 {
	if v.isNumeric() {
		return v.asFloat()
	}
	if v.IsNull() {
		return 0
	}
	s := numericPrefix.FindString(v.String())
	if s == "" {
		return 0
	}
	f, _ := strconv.ParseFloat(strings.TrimSpace(s), 64)
	return f
}

func sqliteText(v Value) string {
	if v.Type != TypeReal || math.IsInf(v.f, 0) || math.IsNaN(v.f) {
		return v.String()
	}
	if v.f == 0 {
		return "0.0"
	}
	s := strconv.FormatFloat(v.f, 'g', 15, 64)
	if !strings.Contains(s, ".") {
		if i := strings.IndexAny(s, "eE"); i >= 0 {
			s = s[:i] + ".0" + s[i:]
		} else {
			s += ".0"
		}
	}
	return s
}

func scalarExtremum(a []Value, maximum bool) (Value, error) {
	if len(a) < 2 {
		return Null(), funcArity("min/max")
	}
	best := a[0]
	for _, v := range a {
		if v.IsNull() {
			return Null(), nil
		}
		c := compare(v, best)
		if (maximum && c > 0) || (!maximum && c <= 0) {
			best = v
		}
	}
	return best, nil
}

func scalarHint(name string, a []Value) (Value, error) {
	if len(a) != 1 {
		return Null(), funcArity(name)
	}
	return a[0], nil
}

func isLazyScalar(name string) bool {
	return name == "IIF" || name == "COALESCE" || name == "IFNULL"
}

// evalLazyScalar evaluates only the needed branch, including when it contains
// nested aggregate expressions. CallScalar receives pre-evaluated Go values.
func evalLazyScalar(fn *FuncExpr, evaluate func(Expr) (Value, error)) (Value, error) {
	if fn.Name == "IIF" {
		if len(fn.Args) != 3 {
			return Null(), funcArity(fn.Name)
		}
		c, err := evaluate(fn.Args[0])
		if err != nil {
			return Null(), err
		}
		if sqliteNumericPrefix(c) != 0 {
			return evaluate(fn.Args[1])
		}
		return evaluate(fn.Args[2])
	}
	if len(fn.Args) < 2 || (fn.Name == "IFNULL" && len(fn.Args) != 2) {
		return Null(), funcArity(fn.Name)
	}
	for _, arg := range fn.Args {
		v, err := evaluate(arg)
		if err != nil {
			return Null(), err
		}
		if !v.IsNull() {
			return v, nil
		}
	}
	return Null(), nil
}

func scalarLike(a []Value) (Value, error) {
	if len(a) < 2 || len(a) > 3 {
		return Null(), funcArity("like")
	}
	for _, v := range a {
		if v.IsNull() {
			return Null(), nil
		}
	}
	pattern, text := a[0].String(), a[1].String()
	if len(a) == 2 {
		return boolVal(likeMatch(pattern, text)), nil
	}
	escape := []rune(a[2].String())
	if len(escape) != 1 {
		return Null(), &FuncError{Func: "like", Msg: "ESCAPE expression must be a single character"}
	}
	return boolVal(likeEscapeMatch(pattern, text, escape[0])), nil
}

func likeEscapeMatch(pattern, text string, escape rune) bool {
	type token struct {
		r    rune
		kind byte
	} // l literal, s star, a any
	var tokens []token
	p := []rune(pattern)
	for i := 0; i < len(p); i++ {
		r := p[i]
		switch r {
		case escape:
			i++
			if i == len(p) {
				return false
			}
			tokens = append(tokens, token{r: p[i], kind: 'l'})
		case '%':
			tokens = append(tokens, token{kind: 's'})
		case '_':
			tokens = append(tokens, token{kind: 'a'})
		default:
			tokens = append(tokens, token{r: r, kind: 'l'})
		}
	}
	fold := func(r rune) rune {
		if r >= 'A' && r <= 'Z' {
			return r + 32
		}
		return r
	}
	s := []rune(text)
	pi, si, star, back := 0, 0, -1, 0
	for si < len(s) {
		if pi < len(tokens) && (tokens[pi].kind == 'a' || (tokens[pi].kind == 'l' && fold(tokens[pi].r) == fold(s[si]))) {
			pi++
			si++
		} else if pi < len(tokens) && tokens[pi].kind == 's' {
			star = pi
			back = si
			pi++
		} else if star >= 0 {
			pi = star + 1
			back++
			si = back
		} else {
			return false
		}
	}
	for pi < len(tokens) && tokens[pi].kind == 's' {
		pi++
	}
	return pi == len(tokens)
}
