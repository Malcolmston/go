// Decodes a Flight payload produced by the Go encoder using React's own client,
// then renders the result to static HTML.
//
// This is the test that matters: it does not check the payload against a
// description of the format, it hands the bytes to the real decoder and asks
// whether React can render them.
//
// Usage: node decode.mjs <payload-file>
import { createFromNodeStream } from 'react-server-dom-webpack/client.node';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
assert.equal(React.version, '19.2.9');
for (const name of ['react-dom', 'react-server-dom-webpack']) {
  assert.equal(require(name + '/package.json').version, '19.2.9', name + ' version');
}

import fs from 'node:fs';
import { Readable } from 'node:stream';

// A stand-in for the bundler runtime. A real app has webpack, Turbopack or Vite
// supply these; the round-trip only needs one module id to resolve to one real
// component, so that a client reference sent from Go can be shown to load and
// render with the props it was given.
const modules = {
  'client-button': {
    Button: ({ label, count, children, slot, slots }) =>
      React.createElement('button', { 'data-count': count }, label, children, slot, slots),
  },
};
globalThis.__webpack_require__ = (id) => modules[id];
globalThis.__webpack_chunk_load__ = () => Promise.resolve();

const serverConsumerManifest = {
  moduleMap: {
    './src/Button.js': { Button: { id: 'client-button', chunks: [], name: 'Button' } },
  },
  moduleLoading: { prefix: '' },
};

const stream = Readable.from([fs.readFileSync(process.argv[2])]);
const element = await createFromNodeStream(stream, serverConsumerManifest);
if (process.argv[3] === 'inspect-model') {
  const p = element.props;
  process.stdout.write(JSON.stringify({
    key: element.key,
    nullChildren: Object.hasOwn(p, 'children') && p.children === null,
    big: typeof p.Big === 'bigint' ? p.Big.toString() : null,
    component: typeof p.C,
    sameReference: p.C === p.D,
    escaped: p.escaped,
    data: p.data,
    namedBool: p.namedBool,
    negZero: Object.is(p.namedFloat, -0),
  }));
} else {
  process.stdout.write(renderToStaticMarkup(element));
}
