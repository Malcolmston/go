# Upstream coverage

Pinned reference: networkx==3.4.2. The Python oracle executes the actual
NetworkX dependency and produces structured observations.

| Upstream surface | Go surface | Compared |
|---|---|---|
| Graph / DiGraph, add_nodes_from, add_edges_from | NewGraph, NewDiGraph, AddNode, AddEdge, AddNodesFrom, AddEdgesFrom | Insertion order, deduplication, simple and directed edges, self-loops |
| nodes, edges | Nodes, Edges | Ordered snapshots |
| number_of_nodes, number_of_edges | NumberOfNodes, NumberOfEdges | Counts |
| has_node, has_edge | HasNode, HasEdge | Membership and edge orientation |
| neighbors, degree | Neighbors, Degree | Neighbor order, self-loop degree, directed degree |
| remove_node, remove_edge | RemoveNode, RemoveEdge | Remaining edges and exception classes |
| shortest_path, shortest_path_length | ShortestPath, ShortestPathLength | Unweighted path, distance and failures |
| single_source_shortest_path_length, has_path | SingleSourceShortestPathLength, HasPath | Reachability and distances |
| connected_components, number_connected_components, is_connected | ConnectedComponents, NumberConnectedComponents, IsConnected | Sorted component contents and failures |

All 49 corpus observations matched the live reference. Errors are compared by
NetworkX exception class, not text. See API-DEVIATIONS.md for unimplemented APIs.
