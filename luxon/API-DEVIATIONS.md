# Deliberate API scope and deviations

UTC-only; IANA/local-zone calendars, locale and timezone plugins, relative time, custom parsing, fractional calendar increments, duration types and full formatting token grammar are outside scope. ISO inputs must be valid Go-parsable dates; invalid date normalization differs. Match only listed format tokens. Differences cover fixed-duration units, and do not model calendar month/year intervals. Weeks start Monday; diff returns fractional values.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.
