# Measured coverage

Oracle: humanize-duration@3.36.1. Scope:

- `Humanize(milliseconds float64, Options) (string,error)`: English durations, descending unit choices, optional rounding, largest-unit count, and custom delimiter.

Cases: 55. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
