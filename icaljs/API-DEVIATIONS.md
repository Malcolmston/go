# Deliberate API scope and deviations

Read-only RFC5545 subset; no recurrence expansion, timezone definition resolution, duration arithmetic, validation of all RFC constraints, serialization, RFC6868 parameter escaping, jCal conversion, alarms scheduling or vCard. Local date/time preserved as floating string, not converted. TZID retained only as parameter. No upstream code copied.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
