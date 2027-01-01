package cronparser

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

type field struct {
	allowed  []bool
	wildcard bool
}
type Expression struct{ seconds, minutes, hours, days, months, weekdays field }

func namedNumber(s string, names map[string]int) (int, error) {
	if n, ok := names[strings.ToUpper(s)]; ok {
		return n, nil
	}
	return strconv.Atoi(s)
}
func parseField(input string, min, max int, names map[string]int) (field, error) {
	f := field{allowed: make([]bool, max+1), wildcard: input == "*" || input == "?"}
	for _, part := range strings.Split(input, ",") {
		a := strings.Split(part, "/")
		if len(a) > 2 || a[0] == "" {
			return field{}, fmt.Errorf("invalid field %q", input)
		}
		n := 1
		if len(a) == 2 {
			var e error
			n, e = strconv.Atoi(a[1])
			if e != nil || n <= 0 || n > max-min+1 {
				return field{}, fmt.Errorf("invalid step %q", part)
			}
		}
		from, to := min, max
		if a[0] != "*" && a[0] != "?" {
			parts := strings.Split(a[0], "-")
			if len(parts) > 2 {
				return field{}, fmt.Errorf("invalid range")
			}
			var e error
			from, e = namedNumber(parts[0], names)
			if e != nil {
				return field{}, e
			}
			if len(parts) == 2 {
				to, e = namedNumber(parts[1], names)
				if e != nil {
					return field{}, e
				}
			} else if len(a) == 1 {
				to = from
			}
		}
		if max == 7 && to == 0 && from > 0 {
			to = 7
		}
		if from < min || to > max || to < from {
			return field{}, fmt.Errorf("field out of range %q", part)
		}
		for i := from; i <= to; i += n {
			f.allowed[i] = true
		}
	}
	return f, nil
}
func Parse(expr string) (Expression, error) {
	fields := strings.Fields(expr)
	if len(fields) == 5 {
		fields = append([]string{"0"}, fields...)
	}
	if len(fields) != 6 {
		return Expression{}, fmt.Errorf("expected five or six fields")
	}
	months := map[string]int{"JAN": 1, "FEB": 2, "MAR": 3, "APR": 4, "MAY": 5, "JUN": 6, "JUL": 7, "AUG": 8, "SEP": 9, "OCT": 10, "NOV": 11, "DEC": 12}
	days := map[string]int{"SUN": 0, "MON": 1, "TUE": 2, "WED": 3, "THU": 4, "FRI": 5, "SAT": 6}
	bounds := [][2]int{{0, 59}, {0, 59}, {0, 23}, {1, 31}, {1, 12}, {0, 7}}
	names := []map[string]int{nil, nil, nil, nil, months, days}
	f := make([]field, 6)
	for i, x := range fields {
		v, e := parseField(x, bounds[i][0], bounds[i][1], names[i])
		if e != nil {
			return Expression{}, fmt.Errorf("field %d: %w", i+1, e)
		}
		f[i] = v
	}
	if f[5].allowed[7] {
		f[5].allowed[0] = true
	}
	return Expression{f[0], f[1], f[2], f[3], f[4], f[5]}, nil
}
func (e Expression) matchDay(t time.Time) bool {
	d, w := e.days.allowed[t.Day()], e.weekdays.allowed[int(t.Weekday())]
	if e.days.wildcard {
		return w
	}
	if e.weekdays.wildcard {
		return d
	}
	return d || w
}
func (e Expression) Matches(t time.Time) bool {
	if len(e.seconds.allowed) != 60 {
		return false
	}
	t = t.UTC()
	return e.months.allowed[int(t.Month())] && e.matchDay(t) && e.hours.allowed[t.Hour()] && e.minutes.allowed[t.Minute()] && e.seconds.allowed[t.Second()]
}
func (e Expression) Next(after time.Time) (time.Time, error)  { return e.find(after, true) }
func (e Expression) Prev(before time.Time) (time.Time, error) { return e.find(before, false) }
func (e Expression) find(start time.Time, forward bool) (time.Time, error) {
	if len(e.seconds.allowed) != 60 {
		return time.Time{}, fmt.Errorf("invalid expression")
	}
	start = start.UTC()
	minute := start.Truncate(time.Minute)
	direction := time.Minute
	if !forward {
		direction = -direction
	}
	// Search at most eight years; step whole days/hours when their fields cannot match.
	for i := 0; i < 366*8*24*60; i++ {
		if !e.months.allowed[int(minute.Month())] || !e.matchDay(minute) {
			if forward {
				minute = time.Date(minute.Year(), minute.Month(), minute.Day()+1, 0, 0, 0, 0, time.UTC)
			} else {
				minute = time.Date(minute.Year(), minute.Month(), minute.Day()-1, 23, 59, 0, 0, time.UTC)
			}
			// Extra counter accounts for skipped minutes to preserve the bound.
			if minute.Sub(start) > 8*366*24*time.Hour || start.Sub(minute) > 8*366*24*time.Hour {
				break
			}
			continue
		}
		if e.hours.allowed[minute.Hour()] && e.minutes.allowed[minute.Minute()] {
			for j := 0; j < 60; j++ {
				second := j
				if !forward {
					second = 59 - j
				}
				if e.seconds.allowed[second] {
					t := minute.Add(time.Duration(second) * time.Second)
					if forward && t.After(start) || !forward && t.Before(start) {
						return t, nil
					}
				}
			}
		}
		minute = minute.Add(direction)
		if minute.Sub(start) > 8*366*24*time.Hour || start.Sub(minute) > 8*366*24*time.Hour {
			break
		}
	}
	return time.Time{}, fmt.Errorf("no matching timestamp within search horizon")
}
