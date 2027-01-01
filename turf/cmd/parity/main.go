package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"github.com/malcolmston/go/turf"
	"os"
)

type request struct {
	ID, Fn string
	Input  json.RawMessage
}
type params struct {
	From, To, Point       turf.Position
	Polygon               turf.PolygonCoordinates
	Multi                 turf.MultiPolygonCoordinates
	Properties            map[string]any
	Units                 string
	Final, IgnoreBoundary bool
}

func use(r request) (any, error) {
	var p params
	if err := json.Unmarshal(r.Input, &p); err != nil {
		return nil, err
	}
	switch r.Fn {
	case "distance":
		return turf.Distance(p.From, p.To, p.Units)
	case "bearing":
		return turf.Bearing(p.From, p.To, p.Final)
	case "point":
		return turf.NewPoint(p.Point, p.Properties)
	case "polygon":
		return turf.NewPolygon(p.Polygon, p.Properties)
	case "multipolygon":
		return turf.NewMultiPolygon(p.Multi, p.Properties)
	case "inpolygon":
		return turf.BooleanPointInPolygon(p.Point, p.Polygon, p.IgnoreBoundary)
	case "inmulti":
		return turf.BooleanPointInMultiPolygon(p.Point, p.Multi, p.IgnoreBoundary)
	default:
		return nil, fmt.Errorf("unknown case function %q", r.Fn)
	}
}
func main() {
	s := bufio.NewScanner(os.Stdin)
	s.Buffer(make([]byte, 4096), 8<<20)
	out := json.NewEncoder(os.Stdout)
	for s.Scan() {
		var r request
		err := json.Unmarshal(s.Bytes(), &r)
		var v any
		if err == nil {
			v, err = use(r)
		}
		if err != nil {
			out.Encode(map[string]any{"id": r.ID, "ok": false, "error": err.Error()})
		} else {
			out.Encode(map[string]any{"id": r.ID, "ok": true, "value": v})
		}
	}
	if err := s.Err(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
