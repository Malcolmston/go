// Actual React 19.2.9 class error boundary via react-test-renderer.
// Set NODE_PATH to an install of those pinned packages.
const assert = require('node:assert/strict');
const React = require('react');
const TestRenderer = require('react-test-renderer');
assert.equal(React.version, '19.2.9');
assert.equal(require('react-test-renderer/package.json').version, '19.2.9');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const reports = [];
class Boundary extends React.Component {
  state = {error: null};
  static getDerivedStateFromError(error) { return {error}; }
  componentDidCatch(error) { reports.push(error.message); }
  render() {
    if (this.state.error) return React.createElement('p', null, this.state.error.message);
    return this.props.children;
  }
}
function Broken({message}) {
  if (message) throw new Error(message);
  return React.createElement('p', null, 'healthy');
}
const steps = [
  ['a', ''], ['a', 'first'], ['a', ''], ['a', 'different'],
  ['b', ''], ['b', 'second'], ['c', 'third'],
];
(async () => {
  let root;
  const trace = [];
  // React retries thrown renders internally; deliberately compare committed
  // fallback output and componentDidCatch notifications, not render counts.
  for (const [key, message] of steps) {
    const node = React.createElement(Boundary, {key}, React.createElement(Broken, {message}));
    await TestRenderer.act(async () => {
      if (root) root.update(node);
      else root = TestRenderer.create(node);
    });
    trace.push({text: root.toJSON().children.join(''), reports: [...reports]});
  }
  await TestRenderer.act(async () => { root.unmount(); });
  process.stdout.write(JSON.stringify(trace));
})().catch(error => { console.error(error); process.exitCode = 1; });
