import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const expected = new Set([
  'goported.com/react:TestReact19LiveHookOracle',
  'goported.com/react:TestSSRStreamReact19Live',
  'goported.com/react:TestLiveReact19ErrorBoundary',
  'goported.com/react:TestChildrenLiveReact',
  'goported.com/react/rsc:TestRoundTripThroughRealReact',
  'goported.com/react/rsc:TestRoundTripResolvesClientReferences',
  'goported.com/react/rsc:TestRoundTripModelValues',
  'goported.com/react/rsc:TestRoundTripElementValuedProps',
]);
const passed = new Set();
const skipped = [];
for (const line of readFileSync(process.argv[2], 'utf8').trim().split('\n')) {
  if (!line) continue;
  const event = JSON.parse(line);
  const key = `${event.Package ?? ''}:${event.Test ?? ''}`;
  if (event.Action === 'skip') skipped.push(key);
  if (event.Action === 'pass' && expected.has(key)) passed.add(key);
}
assert.deepEqual(skipped, [], 'selected live tests must not skip');
assert.deepEqual([...expected].filter(key => !passed.has(key)), [],
  'every known live oracle must run and pass');
console.log(`Verified ${passed.size} live React oracle suites; no skipped tests.`);
