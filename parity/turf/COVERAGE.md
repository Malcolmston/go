# turf — measured parity coverage

- **Upstream oracle:** @turf/turf@7.5.1
- **Go port:** github.com/malcolmston/go/turf
- **Reproduce:** install pinned oracle dependencies per the [README](../../turf/README.md), then run `GOWORK=off python parity/run.py`.

This is a bounded tested subset only. See [documented deviations and limitations](../../turf/API-DEVIATIONS.md).

| Upstream symbol | Go symbol | Status | Cases |
| --- | --- | --- | --- |
| `turf.distance` | `Distance` | differs | `distance-1`, `distance-2`, `distance-3`, `distance-4`, `distance-5`, `distance-6`, `distance-7`, `distance-8`, `distance-9`, `distance-10`, `distance-11`, `distance-12`, `distance-13`, `distance-14`, `distance-15`, `distance-bad-unit`, `distance-range` |
| `turf.bearing` | `Bearing` | match | `bearing-1-0`, `bearing-1-1`, `bearing-2-0`, `bearing-2-1`, `bearing-3-0`, `bearing-3-1`, `bearing-4-0`, `bearing-4-1`, `bearing-5-0`, `bearing-5-1`, `bearing-6-0`, `bearing-6-1`, `bearing-7-0`, `bearing-7-1`, `bearing-8-0`, `bearing-8-1`, `bearing-9-0`, `bearing-9-1` |
| `turf.booleanPointInPolygon` | `BooleanPointInPolygon` | match | `polygon-in-1-0`, `polygon-in-1-1`, `polygon-in-2-0`, `polygon-in-2-1`, `polygon-in-3-0`, `polygon-in-3-1`, `polygon-in-4-0`, `polygon-in-4-1`, `polygon-in-5-0`, `polygon-in-5-1`, `polygon-in-6-0`, `polygon-in-6-1`, `polygon-in-7-0`, `polygon-in-7-1`, `polygon-in-8-0`, `polygon-in-8-1`, `polygon-in-9-0`, `polygon-in-9-1`, `polygon-in-10-0`, `polygon-in-10-1`, `polygon-in-11-0`, `polygon-in-11-1`, `polygon-in-12-0`, `polygon-in-12-1`, `polygon-in-13-0`, `polygon-in-13-1`, `polygon-short-ring` |
| `turf.booleanPointInPolygon` | `BooleanPointInMultiPolygon` | match | `multi-in-1-0`, `multi-in-1-1`, `multi-in-2-0`, `multi-in-2-1`, `multi-in-3-0`, `multi-in-3-1`, `multi-in-4-0`, `multi-in-4-1`, `multi-in-5-0`, `multi-in-5-1` |
| `turf.point` | `NewPoint` | match | `feature-point`, `feature-point-altitude`, `feature-point-invalid` |
| `turf.polygon` | `NewPolygon` | match | `feature-polygon`, `feature-unclosed` |
| `turf.multiPolygon` | `NewMultiPolygon` | match | `feature-multipolygon` |
