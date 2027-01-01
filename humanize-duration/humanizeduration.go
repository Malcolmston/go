// Package humanizeduration expresses finite millisecond durations in English.
package humanizeduration

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// Options determines the ordered units, limits the number of components, and enables rounding.
type Options struct {
	Units     []string
	Largest   int
	Round     bool
	Delimiter *string
}
type unit struct {
	name string
	ms   float64
}

var defs = map[string]unit{"y": {"year", 31557600000}, "mo": {"month", 2629800000}, "w": {"week", 604800000}, "d": {"day", 86400000}, "h": {"hour", 3600000}, "m": {"minute", 60000}, "s": {"second", 1000}, "ms": {"millisecond", 1}}

// Humanize decomposes the absolute millisecond duration. Units must descend in size.
func Humanize(value float64, opt Options) (string, error) {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return "", fmt.Errorf("non-finite duration")
	}
	if opt.Largest < 0 {
		return "", fmt.Errorf("invalid largest")
	}
	names := opt.Units
	if len(names) == 0 {
		names = []string{"y", "mo", "w", "d", "h", "m", "s"}
	}
	us := make([]unit, len(names))
	for i, key := range names {
		u, ok := defs[key]
		if !ok || i > 0 && u.ms >= us[i-1].ms {
			return "", fmt.Errorf("invalid descending units")
		}
		us[i] = u
	}
	n := math.Abs(value)
	vals := make([]float64, len(us))
	left := n
	used := 0
	final := len(us) - 1
	for i, u := range us {
		q := left / u.ms
		if i < final {
			q = math.Floor(q)
		}
		if q > 0 {
			used++
		}
		if opt.Largest > 0 && used == opt.Largest {
			q = left / u.ms
			final = i
		}
		vals[i] = q
		left -= q * u.ms
		if i == final {
			break
		}
	}
	if opt.Round {
		vals[final] = math.Floor(vals[final] + .5)
		for i := final; i > 0; i-- {
			ratio := us[i-1].ms / us[i].ms
			if vals[i] >= ratio {
				carry := math.Floor(vals[i] / ratio)
				vals[i] -= carry * ratio
				vals[i-1] += carry
			}
		}
	}
	delim := ", "
	if opt.Delimiter != nil {
		delim = *opt.Delimiter
	}
	parts := []string{}
	for i, v := range vals {
		if v == 0 {
			continue
		}
		if opt.Largest > 0 && len(parts) >= opt.Largest {
			break
		}
		name := us[i].name
		if v != 1 {
			name += "s"
		}
		parts = append(parts, strconv.FormatFloat(v, 'f', -1, 64)+" "+name)
	}
	if len(parts) == 0 {
		return "0 " + us[len(us)-1].name + "s", nil
	}
	return strings.Join(parts, delim), nil
}
