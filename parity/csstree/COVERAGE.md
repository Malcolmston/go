# Measured coverage

Oracle: css-tree@3.2.1. Scope:

- Parse and Generate basic CSS qualified rules and declarations, with normalized selectors and values.
- ParseDeclarations and GenerateDeclarations for standalone declaration lists.
- Structured Rule and Declaration types including !important.

Cases: 96. All cases call the real upstream and the compiled Go implementation. Unlisted features are not measured.
