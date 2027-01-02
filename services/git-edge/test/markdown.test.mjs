import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderMarkdown,previewLimit} from '../markdown.mjs'
import {sourceLines} from '../source-preview.mjs'

const context={name:'express',ref:'refs/heads/main',path:'README.md',directories:new Set(['src'])}

test('README previews render headings, code, lists, tables, badges and repository links',()=>{
 const text=[
  '# Express','',
  '[![Go Test](https://img.test/badge.svg)](https://git.goported.com/ci)',
  '**Fast** and `small`.', '',
  '## Install','','```sh','go get goported.com/express','```','',
  '[License](LICENSE) [Source](src/) [Install](#install)','','- First','- Second','',
  '| Name | Value |','| --- | --- |','| A | `B` |','',
  '> Example',''
 ].join('\n')
 const html=renderMarkdown(text,context)
 assert.match(html,/<h2 id="readme-express">Express<\/h2>/)
 assert.match(html,/<h3 id="readme-install">Install<\/h3>/)
 assert.match(html,/<strong>Fast<\/strong> and <code>small<\/code>/)
 assert.match(html,/<pre><code>go get goported.com\/express<\/code><\/pre>/)
 assert.match(html,/<ul><li>First<\/li><li>Second<\/li><\/ul>/)
 assert.match(html,/<table><thead><tr><th scope="col">Name<\/th>/)
 assert.match(html,/class="readme-badge" href="https:\/\/git.goported.com\/ci"/)
 assert.match(html,/href="\/repo\/express\?ref=refs%2Fheads%2Fmain&amp;path=LICENSE&amp;view=file"/)
 assert.match(html,/href="\/repo\/express\?ref=refs%2Fheads%2Fmain&amp;path=src"/)
 assert.match(html,/href="#readme-install"/)
 assert.doesNotMatch(html,/<img\b|<script\b|https:\/\/img.test/)
})

test('README never emits executable HTML, unsafe link schemes or remote images',()=>{
 const payload=[
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(2)>',
  '[click](javascript:alert%281%29) [data](data:text/html,abc) [relative](//bad.test)',
  '![External picture](https://bad.test/image.png)',
  '[untrusted](https://user:pass@bad.test/path)',
  '[local](../safe.md)',
  '<iframe src="https://bad.test"></iframe>'
 ].join('\n')
 const html=renderMarkdown(payload,{...context,path:'docs/guide.md'})
 assert.doesNotMatch(html,/<(?:script|iframe|img)\b|href="(?:javascript:|data:|\/\/|https:\/\/user:)/)
 assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
 assert.match(html,/&lt;img src=x onerror=alert\(2\)&gt;/)
 assert.match(html,/Image: External picture/)
 assert.match(html,/path=safe.md/)
 assert.doesNotMatch(renderMarkdown('x'.repeat(previewLimit)+'outside',context),/outside/)
})
test('source preview pins selectable line numbers and escapes highlighted Go text',()=>{
 const html=sourceLines('package main\n// <script>\nvar x = "<b>"\nvar y = `raw\n<bad>`\n/* comment\nend */\nreturn 42','app.go')
 assert.match(html,/id="L1" href="#L1"/)
 assert.match(html,/class="syn-keyword">package<\/span>/)
 assert.match(html,/class="syn-comment">\/\/ &lt;script&gt;<\/span>/)
 assert.match(html,/class="syn-string">&quot;&lt;b&gt;&quot;<\/span>/)
 assert.match(html,/class="syn-string">&lt;bad&gt;`<\/span>/)
 assert.match(html,/class="syn-number">42<\/span>/)
 assert.doesNotMatch(html,/<script>|<bad>|<b>/)
 assert.match(sourceLines('\n'.repeat(10001),'file.txt'),/first 10,000 lines/)
})
