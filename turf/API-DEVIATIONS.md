# API deviations — @turf/turf 7.5.1

- The Go measurement APIs take typed coordinate slices instead of accepting all upstream coordinate, Geometry and Feature variants. Feature constructors support Point, Polygon and MultiPolygon with shallow-copied property maps and copied coordinate data; metadata options such as bbox and id are not included.
- Coordinates must have two or three finite values, longitude within [-180, 180] and latitude within [-90, 90]. This stricter domain validation is measured as one explicit deviation: Turf accepts the out-of-range test coordinate, Go rejects it.
- Distance and Bearing use spherical geometry, not an ellipsoidal geodesic model. Bearing inherits mathematical ambiguities at antipodal or degenerate points.
- Point-in-polygon uses planar longitude/latitude ray crossing. It checks closed rings and handles holes; it does not validate ring topology, winding, self-intersections, overlapping polygons, antimeridian splitting or bounds beyond the coordinate checks. Boundary decisions use float64 arithmetic and no robust exact predicate. These APIs are intended for ordinary simple polygons, not arbitrary complex GIS/topological analysis.
- Other Turf measurement, geostatistics, raster, transformation and topology APIs are unimplemented. No full-package compatibility or accuracy guarantee is claimed.
