import json
from pathlib import Path
import networkx as nx

assert nx.__version__ == '3.4.2', f"expected networkx 3.4.2, got {nx.__version__}"
cases = json.loads(Path(__file__).with_name('cases.json').read_text())
results = []
for case in cases:
    data = case['input']
    graph = nx.DiGraph() if data.get('directed') else nx.Graph()
    graph.add_nodes_from(data.get('nodes', []))
    graph.add_edges_from(data.get('edges', []))
    args = data.get('args', [])
    fn = case['fn']
    try:
        if fn == 'nodes': result = list(graph.nodes)
        elif fn == 'edges': result = list(graph.edges)
        elif fn in ('number_of_nodes', 'number_of_edges', 'has_node', 'has_edge', 'degree'):
            result = getattr(graph, fn)(*args)
        elif fn == 'neighbors': result = list(graph.neighbors(*args))
        elif fn == 'remove_node':
            graph.remove_node(*args); result = list(graph.edges)
        elif fn == 'remove_edge':
            graph.remove_edge(*args); result = list(graph.edges)
        elif fn == 'connected_components':
            result = [sorted(c) for c in nx.connected_components(graph)]
        elif fn == 'single_source_shortest_path_length':
            result = dict(nx.single_source_shortest_path_length(graph,*args))
        else: result = getattr(nx, fn)(graph,*args)
        results.append({'id': case['id'], 'result': result})
    except nx.NetworkXException as err:
        results.append({'id': case['id'], 'error': type(err).__name__})
print(json.dumps(results, ensure_ascii=False, indent=2))
