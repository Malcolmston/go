# Measured coverage

Pinned upstream: `glob@15.0.21`. Each fixed case calls the original npm package and the Go implementation. Error cases compare error versus success, not exact wording.

Walk a Go fs.FS or local directory and return sorted paths matching common glob patterns, with dot-file and files-only options.

No symlink following, absolute patterns, traversal outside root, special Windows path handling or streaming. Uses standalone minimatch for the supported glob syntax.

See [API deviations](../../glob/API-DEVIATIONS.md).
