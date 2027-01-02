import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {darkTokens,lightTokens} from './portal-tokens.mjs';
import {portalTokens,portalHeader,portalCrumb,portalServiceCss} from './portal-theme.mjs';

test('Next.js and Workers use the same canonical dark and light palette',async()=>{
  const css=await readFile(new URL('../../app/site.css',import.meta.url),'utf8');
  const tokens=css.match(/:root\s*\{([^}]+)\}\s*:root\[data-theme="light"\]\s*\{([^}]+)\}/);
  assert.equal(tokens[1],darkTokens);assert.equal(tokens[2],lightTokens);
  assert.ok(portalServiceCss.startsWith(portalTokens));
  assert.match(portalTokens,/--bg:#101820/);
  assert.match(portalTokens,/--bg:#f8fafb/);
});
test('shared navigation has one current item and escaped title',()=>{
  const header=portalHeader('admin');
  assert.equal((header.match(/aria-current="page"/g)||[]).length,1);
  assert.match(header,/href="https:\/\/api.goported.com\/dashboard" aria-current="page"/);
  assert.match(header,/href="https:\/\/repository.goported.com\/"/);
  assert.match(portalCrumb('git','<script>'),/&lt;script&gt;/);
  assert.doesNotMatch(portalCrumb('git','<script>'),/<script>/);
});
