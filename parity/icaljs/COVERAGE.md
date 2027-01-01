# Measured ical.js surface

Pinned upstream: `ical.js@2.2.1`. Cases run the actual installed npm package and the Go implementation on the same inputs.

| Upstream surface | Go surface |
|---|---|
| `Component.getAllSubcomponents/Property.getValues` | `Component.Events` |
| `Component.getFirstPropertyValue` | `Component.Property/Text` |

Parse folded content lines, parameters and nested components; inspect properties and text lists; extract VEVENT identity, summary, description, location, start/end values, categories and TZID.

See [API deviations](../../icaljs/API-DEVIATIONS.md). Full symbol coverage is not claimed.
