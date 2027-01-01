# Measured coverage

Oracle: pako@3.0.3. Scope:

- Raw DEFLATE, zlib and gzip synchronous byte-array encoding/decoding (levels 0–9), plus auto wrapper detection.
- Deflate/Inflate (zlib/gzip), DeflateRaw/InflateRaw, Gzip/Ungzip.

Cases: 182. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
