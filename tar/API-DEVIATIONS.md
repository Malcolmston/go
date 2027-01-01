# Scoped initial release

Bounded to 64 MiB and 10,000 entries. No filesystem extraction, streaming, symlinks, devices, special file types, metadata fidelity, ownership, timestamps, encryption or split volumes. Directory entries are explicit; parent directories are not synthesized. The oracle compares normalized names, directory status and content bytes in both directions, not exact archive byte layout.
