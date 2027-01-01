# Scoped initial release

Byte-for-byte compressed output is intentionally not asserted because different encoders produce valid distinct streams. The live cases check interoperability in both directions by decoding real upstream streams in Go and decoding real Go streams with upstream. Inputs and decoded outputs are bounded to 64 MiB; no preset dictionaries, streaming APIs, async workers, metadata options, ZIP container functions or gzip header customization.
