# Deliberate API scope and deviations

UTC-only; no DST, timezone zones, predefined aliases, last-day/L, nth-weekday/#, hashed schedules or JS iterator wrapper. Search has an eight-year horizon and rejects wrapped ranges. Step bounds are limited to the numeric field span. Go time.Time used directly.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
