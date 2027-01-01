# Measured coverage

Oracle: fflate@0.8.4. Scope:

- Raw DEFLATE, zlib and gzip synchronous byte-array encoding/decoding (levels 0–9), plus auto wrapper detection.
- Deflate/Inflate, Zlib/Unzlib, Gzip/Gunzip, Compress/Decompress.

Cases: 191. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
