# Measured coverage

Oracle: tar@8.2.4. Scope:

- Create and Load in-memory archives containing regular file and explicit directory entries.
- Uncompressed TAR creation and listing; validates portable relative names.

Cases: 24. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
