// A small actual React server encoder oracle, pinned alongside the decoder.
// Run with --conditions=react-server and NODE_ENV=production.
import React from 'react';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
assert.equal(React.version, '19.2.9');
for (const name of ['react-dom', 'react-server-dom-webpack']) {
  assert.equal(require(name + '/package.json').version, '19.2.9', name + ' version');
}

import { renderToPipeableStream, registerClientReference } from 'react-server-dom-webpack/server.node';

const Button = registerClientReference(() => {}, './src/Button.js', 'Button');
const manifest = {
  './src/Button.js#Button': {
    id: './src/Button.js', chunks: ['static/button.js'], name: 'Button',
  },
};
let tree;
switch (process.argv[2]) {
  case 'model':
    tree = React.createElement('div', {
      key: '$literal', children: null, Big: 12345678901234567890n,
      C: Button, D: Button, escaped: '$undefined',
      data: { map: null, list: null }, namedBool: true, namedFloat: -0,
    });
    break;
  case 'slots':
    tree = React.createElement(Button, {
      label: 'Slot', slot: React.createElement('em', null, 'slot'),
      slots: [React.createElement('i', { key: 'a' }, 'one'), null],
    }, 'child');
    break;
  case 'slot-null':
    tree = React.createElement(Button, {
      label: 'Slot', slot: React.createElement('em', null, 'slot'), children: null,
    });
    break;
  default:
    throw new Error('Unknown fixture');
}
renderToPipeableStream(tree, manifest, { onError: err => { console.error(err); process.exitCode = 1; } }).pipe(process.stdout);
