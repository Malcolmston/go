// Package turf implements scoped spherical measurements and planar GeoJSON point-in-polygon.
package turf

import (
	"errors"
	"fmt"
	"math"
)

// EarthRadius is the mean spherical Earth radius in meters used by Turf.js.
const EarthRadius = 6371008.8

// Position is a GeoJSON longitude/latitude coordinate (optional altitude ignored by measurements).
type Position []float64
type LinearRing []Position
type PolygonCoordinates []LinearRing
type MultiPolygonCoordinates []PolygonCoordinates

type PointGeometry struct {
	Type        string   `json:"type"`
	Coordinates Position `json:"coordinates"`
}
type PolygonGeometry struct {
	Type        string             `json:"type"`
	Coordinates PolygonCoordinates `json:"coordinates"`
}
type MultiPolygonGeometry struct {
	Type        string                  `json:"type"`
	Coordinates MultiPolygonCoordinates `json:"coordinates"`
}
type Feature[G any] struct {
	Type       string         `json:"type"`
	Properties map[string]any `json:"properties"`
	Geometry   G              `json:"geometry"`
}

func finite(x float64) bool { return !math.IsNaN(x) && !math.IsInf(x, 0) }
func verifyPosition(p Position) error {
	if len(p) != 2 && len(p) != 3 {
		return errors.New("turf: expected two or three coordinate dimensions")
	}
	for _, v := range p {
		if !finite(v) {
			return errors.New("turf: nonfinite coordinate")
		}
	}
	if p[0] < -180 || p[0] > 180 || p[1] < -90 || p[1] > 90 {
		return errors.New("turf: coordinates outside longitude/latitude bounds")
	}
	return nil
}
func copyPos(p Position) Position { return append(Position{}, p...) }
func copyProperties(p map[string]any) map[string]any {
	m := make(map[string]any, len(p))
	for k, v := range p {
		m[k] = v
	}
	return m
}

// NewPoint builds a GeoJSON Point feature from a valid position.
func NewPoint(p Position, props map[string]any) (Feature[PointGeometry], error) {
	if err := verifyPosition(p); err != nil {
		return Feature[PointGeometry]{}, err
	}
	return Feature[PointGeometry]{Type: "Feature", Properties: copyProperties(props), Geometry: PointGeometry{Type: "Point", Coordinates: copyPos(p)}}, nil
}
func verifyPolygon(poly PolygonCoordinates) error {
	if len(poly) == 0 {
		return errors.New("turf: polygon requires an outer ring")
	}
	for _, ring := range poly {
		if len(ring) < 4 {
			return errors.New("turf: each ring requires four positions")
		}
		for _, p := range ring {
			if err := verifyPosition(p); err != nil {
				return err
			}
		}
		a, b := ring[0], ring[len(ring)-1]
		if len(a) != len(b) {
			return errors.New("turf: ring endpoints differ")
		}
		for i, v := range a {
			if b[i] != v {
				return errors.New("turf: ring is not closed")
			}
		}
	}
	return nil
}
func copyPolygon(poly PolygonCoordinates) PolygonCoordinates {
	result := make(PolygonCoordinates, len(poly))
	for i, ring := range poly {
		result[i] = make(LinearRing, len(ring))
		for j, p := range ring {
			result[i][j] = copyPos(p)
		}
	}
	return result
}

// NewPolygon builds a GeoJSON Polygon feature; exterior ring comes first, followed by holes.
func NewPolygon(poly PolygonCoordinates, props map[string]any) (Feature[PolygonGeometry], error) {
	if err := verifyPolygon(poly); err != nil {
		return Feature[PolygonGeometry]{}, err
	}
	return Feature[PolygonGeometry]{Type: "Feature", Properties: copyProperties(props), Geometry: PolygonGeometry{Type: "Polygon", Coordinates: copyPolygon(poly)}}, nil
}

// NewMultiPolygon builds a GeoJSON MultiPolygon feature.
func NewMultiPolygon(multi MultiPolygonCoordinates, props map[string]any) (Feature[MultiPolygonGeometry], error) {
	if len(multi) == 0 {
		return Feature[MultiPolygonGeometry]{}, errors.New("turf: expected polygons")
	}
	result := make(MultiPolygonCoordinates, len(multi))
	for i, p := range multi {
		if err := verifyPolygon(p); err != nil {
			return Feature[MultiPolygonGeometry]{}, err
		}
		result[i] = copyPolygon(p)
	}
	return Feature[MultiPolygonGeometry]{Type: "Feature", Properties: copyProperties(props), Geometry: MultiPolygonGeometry{Type: "MultiPolygon", Coordinates: result}}, nil
}

var units = map[string]float64{
	"centimeters": EarthRadius * 100, "centimetres": EarthRadius * 100, "cm": EarthRadius * 100,
	"degrees": 180 / math.Pi, "deg": 180 / math.Pi,
	"feet": EarthRadius * 3.28084, "ft": EarthRadius * 3.28084,
	"inches": EarthRadius * 39.37, "in": EarthRadius * 39.37,
	"kilometers": EarthRadius / 1000, "kilometres": EarthRadius / 1000, "km": EarthRadius / 1000,
	"meters": EarthRadius, "metres": EarthRadius, "m": EarthRadius,
	"miles": EarthRadius / 1609.344, "mi": EarthRadius / 1609.344,
	"millimeters": EarthRadius * 1000, "millimetres": EarthRadius * 1000, "mm": EarthRadius * 1000,
	"nauticalmiles": EarthRadius / 1852, "nmi": EarthRadius / 1852,
	"radians": 1, "rad": 1,
	"yards": EarthRadius * 1.0936, "yd": EarthRadius * 1.0936,
}

func radians(d float64) float64 { return d * math.Pi / 180 }
func degrees(r float64) float64 { return r * 180 / math.Pi }

// Distance returns great-circle haversine distance in the requested Turf unit; empty units default to kilometers.
func Distance(from, to Position, unit string) (float64, error) {
	if err := verifyPosition(from); err != nil {
		return 0, err
	}
	if err := verifyPosition(to); err != nil {
		return 0, err
	}
	if unit == "" {
		unit = "kilometers"
	}
	factor, ok := units[unit]
	if !ok {
		return 0, fmt.Errorf("turf: invalid units %q", unit)
	}
	dLat := radians(to[1] - from[1])
	dLon := radians(to[0] - from[0])
	a := math.Sin(dLat/2)*math.Sin(dLat/2) + math.Sin(dLon/2)*math.Sin(dLon/2)*math.Cos(radians(from[1]))*math.Cos(radians(to[1]))
	a = math.Max(0, math.Min(1, a))
	return 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a)) * factor, nil
}
func initialBearing(from, to Position) float64 {
	lon := radians(to[0] - from[0])
	lat1, lat2 := radians(from[1]), radians(to[1])
	y := math.Sin(lon) * math.Cos(lat2)
	x := math.Cos(lat1)*math.Sin(lat2) - math.Sin(lat1)*math.Cos(lat2)*math.Cos(lon)
	return degrees(math.Atan2(y, x))
}

// Bearing returns initial (or final) great-circle compass bearing in degrees.
func Bearing(from, to Position, final bool) (float64, error) {
	if err := verifyPosition(from); err != nil {
		return 0, err
	}
	if err := verifyPosition(to); err != nil {
		return 0, err
	}
	if !final {
		return initialBearing(from, to), nil
	}
	b := math.Mod(initialBearing(to, from)+180+360, 360)
	if b > 180 {
		b -= 360
	}
	return b, nil
}

// ringLocation returns -1 outside, 0 on a boundary, and 1 inside using an even/odd ray crossing.
func ringLocation(p Position, ring LinearRing) int {
	inside := false
	for i := 1; i < len(ring); i++ {
		a, b := ring[i-1], ring[i]
		if p[0] >= math.Min(a[0], b[0]) && p[0] <= math.Max(a[0], b[0]) && p[1] >= math.Min(a[1], b[1]) && p[1] <= math.Max(a[1], b[1]) {
			cross := (b[0]-a[0])*(p[1]-a[1]) - (b[1]-a[1])*(p[0]-a[0])
			if cross == 0 {
				return 0
			}
		}
		if (a[1] > p[1]) != (b[1] > p[1]) {
			crossX := (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1]) + a[0]
			if p[0] < crossX {
				inside = !inside
			}
		}
	}
	if inside {
		return 1
	}
	return -1
}
func polyLocation(p Position, poly PolygonCoordinates) int {
	loc := ringLocation(p, poly[0])
	if loc <= 0 {
		return loc
	}
	for _, hole := range poly[1:] {
		loc := ringLocation(p, hole)
		if loc == 0 {
			return 0
		}
		if loc == 1 {
			return -1
		}
	}
	return 1
}

// BooleanPointInPolygon performs a planar point-in-polygon test, including holes and boundaries.
func BooleanPointInPolygon(p Position, poly PolygonCoordinates, ignoreBoundary bool) (bool, error) {
	if err := verifyPosition(p); err != nil {
		return false, err
	}
	if err := verifyPolygon(poly); err != nil {
		return false, err
	}
	loc := polyLocation(p, poly)
	return loc == 1 || loc == 0 && !ignoreBoundary, nil
}

// BooleanPointInMultiPolygon tests independent polygons, using the same boundary semantics.
func BooleanPointInMultiPolygon(p Position, multi MultiPolygonCoordinates, ignoreBoundary bool) (bool, error) {
	if err := verifyPosition(p); err != nil {
		return false, err
	}
	if len(multi) == 0 {
		return false, errors.New("turf: expected polygons")
	}
	for _, poly := range multi {
		if err := verifyPolygon(poly); err != nil {
			return false, err
		}
	}
	inside := false
	for _, poly := range multi {
		loc := polyLocation(p, poly)
		if loc == 0 {
			return !ignoreBoundary, nil
		}
		if loc == 1 {
			inside = true
		}
	}
	return inside, nil
}
