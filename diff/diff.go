// Package diff computes bounded text edit differences.
package diff

import (
	"errors"
	"strings"
)

const MaxCells = 4_000_000

type Change struct {
	Added   bool   `json:"added"`
	Removed bool   `json:"removed"`
	Count   int    `json:"count"`
	Value   string `json:"value"`
}

func chars(s string) []string {
	out := make([]string, 0, len(s))
	for _, r := range s {
		out = append(out, string(r))
	}
	return out
}
func lines(s string) []string {
	if s == "" {
		return nil
	}
	a := strings.SplitAfter(s, "\n")
	if len(a) > 0 && a[len(a)-1] == "" {
		a = a[:len(a)-1]
	}
	return a
}
func calculate(a, b []string) ([]Change, error) {
	n, m := len(a), len(b)
	if m+1 > MaxCells/(n+1) {
		return nil, errors.New("diff: input exceeds edit matrix limit")
	}
	width := m + 1
	dp := make([]uint32, (n+1)*width)
	at := func(i, j int) int { return i*width + j }
	for i := n - 1; i >= 0; i-- {
		for j := m - 1; j >= 0; j-- {
			if a[i] == b[j] {
				dp[at(i, j)] = dp[at(i+1, j+1)] + 1
			} else {
				x, y := dp[at(i+1, j)], dp[at(i, j+1)]
				if x > y {
					dp[at(i, j)] = x
				} else {
					dp[at(i, j)] = y
				}
			}
		}
	}
	out := []Change{}
	var buf strings.Builder
	count := 0
	added, removed := false, false
	flush := func() {
		if count != 0 {
			out = append(out, Change{Added: added, Removed: removed, Count: count, Value: buf.String()})
			buf.Reset()
			count = 0
		}
	}
	emit := func(s string, x, y bool) {
		if x != added || y != removed {
			flush()
			added = x
			removed = y
		}
		buf.WriteString(s)
		count++
	}
	for i, j := 0, 0; i < n || j < m; {
		if i < n && j < m && a[i] == b[j] {
			emit(a[i], false, false)
			i++
			j++
		} else if i < n && (j == m || dp[at(i+1, j)] >= dp[at(i, j+1)]) {
			emit(a[i], false, true)
			i++
		} else {
			emit(b[j], true, false)
			j++
		}
	}
	flush()
	// jsdiff renders deletion groups before addition groups within a replacement.
	for i := 1; i < len(out); i++ {
		if out[i-1].Added && out[i].Removed {
			out[i-1], out[i] = out[i], out[i-1]
		}
	}
	return out, nil
}

// DiffChars computes a minimal edit by Unicode code points.
func DiffChars(before, after string) ([]Change, error) { return calculate(chars(before), chars(after)) }

// DiffLines computes a minimal edit by newline-terminated records.
func DiffLines(before, after string) ([]Change, error) { return calculate(lines(before), lines(after)) }
