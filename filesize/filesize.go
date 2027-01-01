// Package filesize formats finite file sizes using SI or IEC units.
package filesize

import (
	"fmt"
	"math"
	"strconv"
)

// Options controls file-size conversion. Round is decimal places; a nil pointer uses two.
type Options struct {
	Base2, IEC, Bits bool
	Round            *int
	Spacer           *string
}

// Format converts bytes to a compact human-readable quantity.
func Format(value float64, opt Options) (string, error) {
	if math.IsInf(value, 0) || math.IsNaN(value) {
		return "", fmt.Errorf("non-finite size")
	}
	precision := 2
	if opt.Round != nil {
		precision = *opt.Round
	}
	if precision < 0 || precision > 12 {
		return "", fmt.Errorf("invalid precision")
	}
	spacer := " "
	if opt.Spacer != nil {
		spacer = *opt.Spacer
	}
	neg := value < 0
	n := math.Abs(value)
	if opt.Bits {
		n *= 8
	}
	if math.IsInf(n, 0) {
		return "", fmt.Errorf("size overflow")
	}
	base := 1000.0
	if opt.Base2 {
		base = 1024
	}
	units := []string{"B", "kB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB", "RB", "QB"}
	if opt.Base2 && opt.IEC {
		units = []string{"B", "KiB", "MiB", "GiB", "TiB", "PiB", "EiB", "ZiB", "YiB", "RiB", "QiB"}
	}
	if opt.Bits {
		units = []string{"bit", "kbit", "Mbit", "Gbit", "Tbit", "Pbit", "Ebit", "Zbit", "Ybit", "Rbit", "Qbit"}
		if opt.Base2 && opt.IEC {
			units = []string{"bit", "Kibit", "Mibit", "Gibit", "Tibit", "Pibit", "Eibit", "Zibit", "Yibit", "Ribit", "Qibit"}
		}
	}
	i := 0
	for n >= base && i < len(units)-1 {
		n /= base
		i++
	}
	p := math.Pow10(precision)
	n = math.Floor(n*p+.5) / p
	if i == 0 {
		n = math.Floor(n + .5)
	}
	if n >= base && i < len(units)-1 {
		n /= base
		i++
		n = math.Floor(n*p+.5) / p
	}
	if neg && n != 0 {
		n = -n
	}
	return strconv.FormatFloat(n, 'f', -1, 64) + spacer + units[i], nil
}
