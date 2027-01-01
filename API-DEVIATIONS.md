# Scope and API deviations

Reference: NetworkX 3.4.2, pinned in parity/requirements.txt.

- The Go API uses explicit graph instances and exported Go names. Nodes are
  strings rather than arbitrary Python hashable objects. Edge/node attribute
  dictionaries, parallel edges, graph views, conversions and weighted edges
  are not implemented.
- Graphs are mutable and not synchronized; callers must coordinate concurrent
  mutations. Snapshots are independent copies, not Python dynamic views.
- Only unweighted paths, reachability and undirected component algorithms
  are offered. No weighted shortest paths, connectivity for directed graphs,
  centrality, graph generation, flow or other algorithms are claimed yet.
- Breadth-first search prefers insertion order when multiple paths have equal
  length; NetworkX's bidirectional implementation may choose a different
  shortest path in tied cases. Exact tied-path identity is not a claimed
  compatibility guarantee.
- Components preserve discovery order and contain lexicographically sorted
  labels. The oracle sorts each component's upstream set before comparison.
- Errors return Go error values and expose the upstream exception class.
  The harness compares exception classes, not Python-specific message text.
- 49/49 is a measured initial corpus, not an API coverage percentage. No
  case was excluded from the corpus.

Future work must extend the corpus when new surfaces are implemented.
