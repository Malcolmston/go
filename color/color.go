// Package color implements finite RGB/HSL color operations.
package color

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// Color represents sRGB channels in [0,255] and alpha in [0,1].
type Color struct{ R, G, B, A float64 }

func clamp(n, a, b float64) float64 {
	if n < a {
		return a
	}
	if n > b {
		return b
	}
	return n
}
func valid(n float64) bool { return !math.IsNaN(n) && !math.IsInf(n, 0) }
func RGB(r, g, b, a float64) (Color, error) {
	if !valid(r) || !valid(g) || !valid(b) || !valid(a) {
		return Color{}, fmt.Errorf("non-finite color")
	}
	return Color{clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255), clamp(a, 0, 1)}, nil
}

// New parses short or long hexadecimal colors, optionally including alpha, and basic named colors.
func New(s string) (Color, error) {
	s = strings.ToLower(strings.TrimSpace(s))
	if x, ok := map[string]string{"red": "#ff0000", "green": "#008000", "blue": "#0000ff", "black": "#000000", "white": "#ffffff", "yellow": "#ffff00", "cyan": "#00ffff", "magenta": "#ff00ff", "gray": "#808080", "grey": "#808080", "orange": "#ffa500"}[s]; ok {
		s = x
	}
	s = strings.TrimPrefix(s, "#")
	if len(s) == 3 || len(s) == 4 {
		t := ""
		for _, c := range s {
			t += string(c) + string(c)
		}
		s = t
	}
	if len(s) != 6 && len(s) != 8 {
		return Color{}, fmt.Errorf("invalid hex color")
	}
	n, e := strconv.ParseUint(s, 16, 32)
	if e != nil {
		return Color{}, fmt.Errorf("invalid hex color")
	}
	alpha := 1.0
	if len(s) == 8 {
		alpha = float64(n&255) / 255
		n >>= 8
	}
	return Color{float64(n >> 16 & 255), float64(n >> 8 & 255), float64(n & 255), alpha}, nil
}
func (c Color) RGB() []float64                 { return []float64{c.R, c.G, c.B} }
func (c Color) Alpha(a float64) (Color, error) { return RGB(c.R, c.G, c.B, a) }
func (c Color) Hex() string {
	return strings.ToUpper(fmt.Sprintf("#%02x%02x%02x", int(math.Floor(clamp(c.R, 0, 255)+.5)), int(math.Floor(clamp(c.G, 0, 255)+.5)), int(math.Floor(clamp(c.B, 0, 255)+.5))))
}
func (c Color) HSL() []float64 {
	r, g, b := c.R/255, c.G/255, c.B/255
	hi := math.Max(r, math.Max(g, b))
	lo := math.Min(r, math.Min(g, b))
	d := hi - lo
	l := (hi + lo) / 2
	h, s := 0.0, 0.0
	if d != 0 {
		s = d / (1 - math.Abs(2*l-1))
		if hi == r {
			h = math.Mod((g-b)/d, 6)
		} else if hi == g {
			h = (b-r)/d + 2
		} else {
			h = (r-g)/d + 4
		}
		h *= 60
		if h < 0 {
			h += 360
		}
	} else {
	}
	return []float64{h, s * 100, l * 100}
}
func HSL(h, s, l, a float64) (Color, error) { return hslRGB(h, clamp(s, 0, 100), l, a) }
func hslRGB(h, s, l, a float64) (Color, error) {
	if !valid(h) || !valid(s) || !valid(l) || !valid(a) {
		return Color{}, fmt.Errorf("non-finite color")
	}
	h = math.Mod(h, 360)
	if h < 0 {
		h += 360
	}
	s = s / 100
	l = clamp(l/100, 0, 1)
	c := (1 - math.Abs(2*l-1)) * s
	x := c * (1 - math.Abs(math.Mod(h/60, 2)-1))
	m := l - c/2
	r, g, b := 0.0, 0.0, 0.0
	switch {
	case h < 60:
		r, g = c, x
	case h < 120:
		r, g = x, c
	case h < 180:
		g, b = c, x
	case h < 240:
		g, b = x, c
	case h < 300:
		r, b = x, c
	default:
		r, b = c, x
	}
	return RGB((r+m)*255, (g+m)*255, (b+m)*255, a)
}
func (c Color) Luminance() float64 {
	f := func(v float64) float64 {
		v /= 255
		if v <= .03928 {
			return v / 12.92
		}
		return math.Pow((v+.055)/1.055, 2.4)
	}
	return .2126*f(c.R) + .7152*f(c.G) + .0722*f(c.B)
}
func Contrast(a, b Color) float64 {
	x, y := a.Luminance(), b.Luminance()
	if x < y {
		x, y = y, x
	}
	return (x + .05) / (y + .05)
}

func (c Color) Negate() Color { return Color{255 - c.R, 255 - c.G, 255 - c.B, c.A} }
func (c Color) Lighten(f float64) (Color, error) {
	h := c.HSL()
	return HSL(h[0], h[1], h[2]*(1+f), c.A)
}
func (c Color) Darken(f float64) (Color, error) {
	h := c.HSL()
	return HSL(h[0], h[1], h[2]*(1-f), c.A)
}
func (c Color) Saturate(f float64) (Color, error) {
	h := c.HSL()
	return hslRGB(h[0], h[1]*(1+f), h[2], c.A)
}
func (c Color) Desaturate(f float64) (Color, error) {
	h := c.HSL()
	return HSL(h[0], h[1]*(1-f), h[2], c.A)
}
func (c Color) Rotate(degrees float64) (Color, error) {
	h := c.HSL()
	return HSL(h[0]+degrees, h[1], h[2], c.A)
}

// Mix implements Sass-style alpha-weighted mixing with a ratio for the other color.
func (c Color) Mix(other Color, weight float64) (Color, error) {
	if !valid(weight) || weight < 0 || weight > 1 {
		return Color{}, fmt.Errorf("weight out of range")
	}
	w := 2*weight - 1
	a := other.A - c.A
	z := w
	if w*a != -1 {
		z = (w + a) / (1 + w*a)
	}
	t := (z + 1) / 2
	return RGB(t*other.R+(1-t)*c.R, t*other.G+(1-t)*c.G, t*other.B+(1-t)*c.B, other.A*weight+c.A*(1-weight))
}
