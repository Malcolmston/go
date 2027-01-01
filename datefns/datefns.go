package datefns

import (
	"fmt"
	"math"
	"strings"
	"time"
)

type Date struct{ time.Time }

func Parse(input string) (Date, error) {
	for _, layout := range []string{time.RFC3339Nano, "2006-01-02T15:04:05.999999999", "2006-01-02 15:04:05", "2006-01-02"} {
		if t, e := time.Parse(layout, input); e == nil {
			return Date{t.UTC()}, nil
		}
	}
	return Date{}, fmt.Errorf("invalid ISO date: %q", input)
}
func FromUnixMillis(ms int64) Date { return Date{time.UnixMilli(ms).UTC()} }
func (d Date) ISO() string         { return d.UTC().Format("2006-01-02T15:04:05.000Z") }
func (d Date) UnixMillis() int64   { return d.UnixMilli() }
func (d Date) Add(n int, unit string) (Date, error) {
	t := d.UTC()
	switch unit {
	case "year", "month":
		if unit == "year" {
			if n > 10000 || n < -10000 {
				return Date{}, fmt.Errorf("year interval out of range")
			}
			n *= 12
		}
		if n > 120000 || n < -120000 {
			return Date{}, fmt.Errorf("month interval out of range")
		}
		first := time.Date(t.Year(), t.Month()+time.Month(n), 1, t.Hour(), t.Minute(), t.Second(), t.Nanosecond(), time.UTC)
		last := first.AddDate(0, 1, -1).Day()
		day := t.Day()
		if day > last {
			day = last
		}
		return Date{first.AddDate(0, 0, day-1)}, nil
	case "week", "day":
		if n > 3650000 || n < -3650000 {
			return Date{}, fmt.Errorf("day interval out of range")
		}
		if unit == "week" {
			n *= 7
		}
		return Date{t.AddDate(0, 0, n)}, nil
	case "hour", "minute", "second", "millisecond":
		base := map[string]time.Duration{"hour": time.Hour, "minute": time.Minute, "second": time.Second, "millisecond": time.Millisecond}[unit]
		if float64(n)*float64(base) > float64(math.MaxInt64) || float64(n)*float64(base) < float64(math.MinInt64) {
			return Date{}, fmt.Errorf("duration interval out of range")
		}
		return Date{t.Add(time.Duration(n) * base)}, nil
	}
	return Date{}, fmt.Errorf("unknown unit %q", unit)
}
func (d Date) Subtract(n int, unit string) (Date, error) {
	if n == math.MinInt {
		return Date{}, fmt.Errorf("interval out of range")
	}
	return d.Add(-n, unit)
}
func (d Date) StartOf(unit string) (Date, error) {
	t := d.UTC()
	y, m, day := t.Date()
	h, min, s := t.Clock()
	switch unit {
	case "year":
		m = 1
		day = 1
		h, min, s = 0, 0, 0
	case "month":
		day = 1
		h, min, s = 0, 0, 0
	case "week":
		offset := int(t.Weekday())
		t = t.AddDate(0, 0, -offset)
		y, m, day = t.Date()
		h, min, s = 0, 0, 0
	case "day":
		h, min, s = 0, 0, 0
	case "hour":
		min, s = 0, 0
	case "minute":
		s = 0
	case "second":
	case "millisecond":
		return FromUnixMillis(t.UnixMilli()), nil
	default:
		return Date{}, fmt.Errorf("unknown unit %q", unit)
	}
	return Date{time.Date(y, m, day, h, min, s, 0, time.UTC)}, nil
}
func (d Date) EndOf(unit string) (Date, error) {
	start, e := d.StartOf(unit)
	if e != nil {
		return Date{}, e
	}
	next, e := start.Add(1, unit)
	if e != nil {
		return Date{}, e
	}
	return Date{next.Time.Add(-time.Millisecond)}, nil
}
func (d Date) Diff(other Date, unit string) (float64, error) {
	factor, ok := map[string]float64{"week": 604800000, "day": 86400000, "hour": 3600000, "minute": 60000, "second": 1000, "millisecond": 1}[unit]
	if !ok {
		return 0, fmt.Errorf("unknown diff unit %q", unit)
	}
	result := (float64(d.UnixMilli()) - float64(other.UnixMilli())) / factor
	result = math.Trunc(result)
	if result == 0 {
		result = 0
	}
	return result, nil
}
func (d Date) Format(pattern string) string {
	// Longest supported tokens are scanned from left to right, preserving literal separators.
	tokens := []struct{ token, layout string }{{"yyyy", "2006"}, {"MM", "01"}, {"dd", "02"}, {"HH", "15"}, {"mm", "04"}, {"ss", "05"}, {"SSS", "000"}}
	var b strings.Builder
	for len(pattern) > 0 {
		found := false
		for _, t := range tokens {
			if strings.HasPrefix(pattern, t.token) {
				if t.layout == "000" {
					b.WriteString(fmt.Sprintf("%03d", d.Nanosecond()/1000000))
				} else {
					b.WriteString(d.UTC().Format(t.layout))
				}
				pattern = pattern[len(t.token):]
				found = true
				break
			}
		}
		if !found {
			b.WriteByte(pattern[0])
			pattern = pattern[1:]
		}
	}
	return b.String()
}
func (d Date) Before(other Date) bool { return d.Time.Before(other.Time) }
func (d Date) After(other Date) bool  { return d.Time.After(other.Time) }
func (d Date) Equal(other Date) bool  { return d.Time.Equal(other.Time) }
