// Run with NODE_PATH pointing at node_modules containing React 19,
// ReactDOM of the same version, and jsdom. Outputs a comparable event trace.
const React = require("react");
const { JSDOM } = require("jsdom");
const { createRoot } = require("react-dom/client");
const { act, createElement: h } = React;
const dom = new JSDOM("<div id='root'></div>");
global.window = dom.window;
global.document = dom.window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = createRoot(document.querySelector("#root"));
const trace = [];
let installed;
function Example({ room, theme }) {
  React.useLayoutEffect(() => { trace.push("layout:" + onMessage("ready")); }, [theme]);
  const onMessage = React.useEffectEvent((message) => room + ":" + theme + ":" + message);
  React.useEffect(() => {
    trace.push("subscribe:" + room);
    installed = onMessage;
    return () => { trace.push("unsubscribe:" + room); };
  }, [room]);
  return null;
}
act(() => root.render(h(Example, { room: "a", theme: "light" })));
trace.push(installed("one"));
act(() => root.render(h(Example, { room: "a", theme: "dark" })));
trace.push(installed("two"));
act(() => root.render(h(Example, { room: "b", theme: "dark" })));
trace.push(installed("three"));
act(() => root.unmount());

const phases = [];
const root2 = createRoot(document.querySelector("#root"));
function usePhases(who, id) {
  React.useEffect(() => { phases.push(who + ":passive:" + id); return () => { phases.push(who + ":passive-cleanup:" + id); }; }, [id]);
  React.useLayoutEffect(() => { phases.push(who + ":layout:" + id); return () => { phases.push(who + ":layout-cleanup:" + id); }; }, [id]);
  React.useInsertionEffect(() => { phases.push(who + ":insertion:" + id); return () => { phases.push(who + ":insertion-cleanup:" + id); }; }, [id]);
}
function Child({ id }) { usePhases("child", id); return null; }
function Parent({ id }) { usePhases("parent", id); return h(Child, { id }); }
act(() => root2.render(h(Parent, { id: "1" })));
act(() => root2.render(h(Parent, { id: "2" })));
console.log(JSON.stringify({ version: React.version, trace, phases }));
act(() => root2.unmount());
