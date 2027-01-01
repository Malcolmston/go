# Deliberate API scope and deviations

Does not implement upstream visitor/edit/format APIs, JSON-path ranges, fault-tolerant partial trees or detailed diagnostic offsets. Invalid JSON raises an error. Comment replacement preserves byte positions, not JavaScript UTF-16 code-unit positions; use ASCII comments when matching exact offsets.

The report counts only measured calls. Unsupported surface is not silently counted as a pass.

The seven measured stripComments differences preserve exact input-byte positions: the pinned upstream occasionally inserts an additional replacement byte after a preceding token. The report identifies these as deviations rather than matches.
