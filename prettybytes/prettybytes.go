// Package prettybytes formats finite byte quantities using compact SI or IEC units.
package prettybytes

import (
	"fmt"
	"math"
	"strconv"
)

// Options controls the unit family and formatting. Bits selects bit labels; values are already in bits.
type Options struct{ Binary, Bits, Signed bool }

// Format formats a finite quantity using three significant digits. It returns an error for non-finite values.
func Format(value float64, opt Options) (string, error) {
	if math.IsInf(value, 0) || math.IsNaN(value) {
		return "", fmt.Errorf("non-finite quantity")
	}
	neg := value < 0
	n := math.Abs(value)
	prefix := ""
	if neg {
		prefix = "-"
	} else if opt.Signed {
		if n == 0 {
			prefix = " "
		} else {
			prefix = "+"
		}
	}
	base := 1000.0
	units := []string{"B", "kB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB", "RB", "QB"}
	if opt.Binary {
		base = 1024
		units = []string{"B", "KiB", "MiB", "GiB", "TiB", "PiB", "EiB", "ZiB", "YiB", "RiB", "QiB"}
	}
	if opt.Bits {
		units = []string{"b", "kbit", "Mbit", "Gbit", "Tbit", "Pbit", "Ebit", "Zbit", "Ybit", "Rbit", "Qbit"}
		if opt.Binary {
			units = []string{"b", "kibit", "Mibit", "Gibit", "Tibit", "Pibit", "Eibit", "Zibit", "Yibit", "Ribit", "Qibit"}
		}
	}
	i := 0
	for n >= base && i < len(units)-1 {
		n /= base
		i++
	}
	if n > 0 {
		x, err := strconv.ParseFloat(strconv.FormatFloat(n, 'g', 3, 64), 64)
		if err == nil {
			n = x
		}
	}
	if n >= base && i < len(units)-1 {
		n /= base
		i++
	}
	return prefix + strconv.FormatFloat(n, 'f', -1, 64) + " " + units[i], nil
}
