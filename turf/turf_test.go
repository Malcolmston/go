package turf

import (
	"math"
	"testing"
)

var square = PolygonCoordinates{{{0, 0}, {4, 0}, {4, 4}, {0, 4}, {0, 0}}}
var holed = PolygonCoordinates{square[0], {{1, 1}, {3, 1}, {3, 3}, {1, 3}, {1, 1}}}

func TestMeasure(t *testing.T) {
	a, b := Position{0, 0}, Position{1, 0}
	d, err := Distance(a, b, "meters")
	if err != nil || math.Abs(d-EarthRadius*math.Pi/180) > 1e-8 {
		t.Fatal(d, err)
	}
	d, err = Distance(a, b, "degrees")
	if err != nil || math.Abs(d-1) > 1e-12 {
		t.Fatal(d, err)
	}
	br, err := Bearing(a, b, false)
	if err != nil || br != 90 {
		t.Fatal(br, err)
	}
	br, err = Bearing(a, Position{-1, 0}, true)
	if err != nil || br != -90 {
		t.Fatal(br, err)
	}
	if _, err := Distance(a, b, "bogus"); err == nil {
		t.Fatal("bad units")
	}
	if _, err := Distance(Position{0, 91}, b, ""); err == nil {
		t.Fatal("bad latitude")
	}
	if _, err := Bearing(Position{math.NaN(), 0}, b, false); err == nil {
		t.Fatal("bad coordinate")
	}
}
func TestPolygon(t *testing.T) {
	for _, c := range []struct {
		p            Position
		ignore, want bool
	}{
		{Position{0.5, 0.5}, false, true}, {Position{2, 2}, false, false},
		{Position{1, 2}, false, true}, {Position{1, 2}, true, false},
		{Position{0, 0}, false, true}, {Position{0, 1}, true, false},
		{Position{5, 2}, false, false},
	} {
		got, err := BooleanPointInPolygon(c.p, holed, c.ignore)
		if err != nil || got != c.want {
			t.Fatal(c, got, err)
		}
	}
	poly := PolygonCoordinates{{{10, 10}, {12, 10}, {12, 12}, {10, 12}, {10, 10}}}
	got, err := BooleanPointInMultiPolygon(Position{11, 11}, MultiPolygonCoordinates{square, poly}, false)
	if err != nil || !got {
		t.Fatal(got, err)
	}
	if _, err := BooleanPointInPolygon(Position{0, 0}, PolygonCoordinates{{{0, 0}, {1, 1}}}, false); err == nil {
		t.Fatal("invalid ring")
	}
}
func TestFeatures(t *testing.T) {
	p := Position{7, 8}
	m := map[string]any{"name": "test"}
	f, err := NewPoint(p, m)
	if err != nil || f.Type != "Feature" || f.Geometry.Type != "Point" {
		t.Fatal(f, err)
	}
	p[0] = 8
	m["name"] = "changed"
	if f.Geometry.Coordinates[0] != 7 || f.Properties["name"] != "test" {
		t.Fatal("aliased")
	}
	f2, err := NewPolygon(square, nil)
	if err != nil || f2.Geometry.Type != "Polygon" {
		t.Fatal(f2, err)
	}
	f2.Geometry.Coordinates[0][0][0] = 99
	if square[0][0][0] != 0 {
		t.Fatal("aliased coordinates")
	}
	if _, err := NewMultiPolygon(nil, nil); err == nil {
		t.Fatal("expected polygons")
	}
}
