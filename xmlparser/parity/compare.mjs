import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { XMLParser, XMLBuilder, XMLValidator } from 'fast-xml-parser';

const upstreamPackage = JSON.parse(readFileSync(new URL('./node_modules/fast-xml-parser/package.json', import.meta.url)));
assert.equal(upstreamPackage.version, '5.12.2');
const root = fileURLToPath(new URL('..', import.meta.url));
const cases = [];
const parse = (name, xml, options = {}) => cases.push({ group: 'parse', name, op: 'parse', xml, options });
const build = (name, value, options = {}) => cases.push({ group: 'build', name, op: 'build', value, options });
const validate = (name, xml) => cases.push({ group: 'validate', name, op: 'validate', xml });

parse('leaf string', '<name>Alice</name>');
parse('integer', '<n>42</n>');
parse('negative floating-point', '<n>-3.25</n>');
parse('exponent', '<n>1e4</n>');
parse('leading zero', '<n>0012</n>');
parse('hexadecimal', '<n>-0xA</n>');
parse('booleans', '<r><a>true</a><b>false</b></r>');
parse('case sensitive boolean', '<n>True</n>');
parse('empty element', '<r/>');
parse('repeated siblings', '<r><x>1</x><x>a</x><x/></r>');
parse('nested elements', '<r><p><x>1</x><y>2</y></p><q>3</q></r>');
parse('ignored attributes', '<r id="1">ok</r>');
parse('included attributes', '<r id="1">ok</r>', {ignoreAttributes:false});
parse('parse attributes', '<r id="2" visible="true"/>', {ignoreAttributes:false,parseAttributeValue:true});
parse('attribute group', '<r a="1" b="2"><x>ok</x></r>', {ignoreAttributes:false,attributesGroupName:"attrs"});
parse('custom attribute prefix', '<r a="1"/>', {ignoreAttributes:false,attributeNamePrefix:"attr_"});
parse('custom text node', '<r a="1">ok</r>', {ignoreAttributes:false,textNodeName:"text"});
parse('always text node', '<r a="1"><x/><y>2</y></r>', {ignoreAttributes:false,alwaysCreateTextNode:true});
parse('trimmed text', '<r>  value  </r>');
parse('untrimmed text', '<r>  42  </r>', {trimValues:false});
parse('untrimmed attributes', '<r a=" v "/>', {trimValues:false,ignoreAttributes:false});
parse('unparsed scalar', '<r>42</r>', {parseTagValue:false});
parse('mixed content', '<r> before <b>bold</b> after </r>');
parse('mixed numeric content', '<r>1<x/>2</r>');
parse('standard entities', '<r>1 &lt; 2 &amp; 3 &gt; 2 &quot;x&quot; &apos;y&apos;</r>');
parse('CDATA text', '<r><![CDATA[<x> & y]]></r>');
parse('CDATA scalar', '<r><![CDATA[42]]></r>');
parse('comments ignored', '<r>before<!-- comment -->after</r>');
parse('declaration', '<?xml version="1.0"?><r/>');
parse('declaration attributes', '<?xml version="1.0" encoding="utf-8"?><r/>',{ignoreAttributes:false});
parse('declaration ignored', '<?xml version="1.0"?><r/>',{ignoreDeclaration:true});
parse('processing instruction ignored','<?notice hello?><r/>',{ignorePiTags:true});
parse('processing instruction represented','<?notice hello?><r/>');
parse('namespace prefixes retained','<r xmlns:x="urn:x" x:attr="v"><x:a>ok</x:a></r>',{ignoreAttributes:false});
parse('namespace prefix removed','<r xmlns:x="urn:x" x:attr="v"><x:a>ok</x:a></r>',{ignoreAttributes:false,removeNSPrefix:true});
parse('ordered sibling sequence','<r><x>1</x><y>2</y><x>3</x></r>',{preserveOrder:true});
parse('ordered mixed content','<r a="1">before<b/>after</r>',{preserveOrder:true,ignoreAttributes:false});
parse('ordered declaration','<?xml version="1.0"?><r/>',{preserveOrder:true,ignoreAttributes:false});
parse('ordered empty','<r/>',{preserveOrder:true});
parse('ordered CDATA and text','<r>1<![CDATA[2]]>3</r>',{preserveOrder:true});
parse('UTF-8 text','<r>Olá — 日本語</r>');
parse('mismatched parse failure','<r><a></r>');
parse('unclosed parse failure','<r><a>text</a>');
parse('duplicate attribute parse failure','<r x="1" x="2"/>');

build('leaf element',{r:'Alice'});
build('boolean and number',{r:{a:true,b:4}});
build('null and empty',{r:{a:null,b:'',c:{}}});
build('empty suppression',{r:{a:null,b:'',c:{}}},{suppressEmptyNode:true});
build('repeated elements',{r:{a:[1,2,3],b:'end'}});
build('escape text',{r:'<&>"\''});
build('attribute values',{r:{'@_id':'"<&>\'','#text':'ok'}},{ignoreAttributes:false});
build('grouped attrs with raw names',{r:{attrs:{id:3},x:'yes'}},{ignoreAttributes:false,attributesGroupName:'attrs'});
build('custom text name',{r:{'@_id':'1',text:'hello'}},{ignoreAttributes:false,textNodeName:'text'});
build('format nested',{r:{a:{c:1},b:2}},{format:true});
build('format array',{r:{a:[1,2]}},{format:true});
build('custom indentation',{r:{a:1,b:2}},{format:true,indentBy:'\t'});
build('ordered mixed',[{r:[{'#text':'one'},{x:[{'#text':2}]},{'#text':'three'}],':@':{'@_id':1}}],{preserveOrder:true,ignoreAttributes:false});
build('ordered empty',[{r:[]}],{preserveOrder:true,suppressEmptyNode:true});
build('ordered siblings',[{r:[{a:[{'#text':1}]},{b:[{'#text':2}]},{a:[{'#text':3}]}]}],{preserveOrder:true});
build('declaration',{'?xml':{'@_version':'1.0','@_encoding':'utf-8'},r:'ok'}, {ignoreAttributes:false});

validate('well-formed', '<r><a/></r>');
validate('declaration valid', '<?xml version="1.0"?><r/>');
validate('mismatched end tag','<r><x></r>');
validate('unclosed element','<r>');
validate('unexpected close','</r>');
validate('duplicate attribute','<r a="1" a="2"/>');
validate('unterminated attribute','<r a="1/>');
validate('text before root','unwanted<r/>');
validate('empty document','');
validate('quoted entity','<r a="A &amp; B">ok</r>');
validate('multibyte document','<r>你好</r>');

// These differences are explicit, intentionally restricted behavior rather than
// hidden failures. They are compared, recorded separately, and excluded from
// the measured compatibility percentage.
const deviation = (group, name, request, reason) => cases.push({group,name,...request,reason});
deviation('parse', 'numeric character references decoded', {op:'parse',xml:'<r>&#65;&#x42;</r>'},'Go decodes XML numeric character references, unlike the pinned upstream defaults.');
deviation('build', 'prefixed grouped attributes normalized', {op:'build',value:{r:{attrs:{'@_id':3},x:'yes'}},options:{ignoreAttributes:false,attributesGroupName:'attrs'}},'Go strips attribute prefixes inside groups rather than emitting invalid attribute names.');
deviation('parse', 'multiple roots rejected', {op:'parse',xml:'<a/><b/>'},'Go requires a single document element.');
deviation('parse', 'DOCTYPE rejected', {op:'parse',xml:'<!DOCTYPE root><root/>'},'Go rejects all DTDs and directives.');
deviation('parse', 'processing instructions do not retain pseudo-attributes', {op:'parse',xml:'<?notice a="1"?><r/>',options:{ignoreAttributes:false}},'Only declaration attributes are supported.');
deviation('build', 'unordered object uses deterministic sorted keys', {op:'build',value:{r:{z:1,a:2}}},'Go sorts map keys. Use ordered mode to preserve order.');
deviation('build', 'invalid names rejected', {op:'build',value:{r:{'@_x':'1'}}},'Go rejects invalid XML names rather than generating invalid markup.');

function upstream(c) {
  try {
    if (c.op === 'parse') return {ok:true,value:new XMLParser(c.options).parse(c.xml,true)};
    if (c.op === 'build') return {ok:true,value:new XMLBuilder(c.options).build(c.value)};
    if (c.op === 'validate') return {ok:true,value:XMLValidator.validate(c.xml) === true};
    throw new Error('unknown operation');
  } catch (error) {return {ok:false,error:String(error.message)};}
}
function normalized(out) {
  return out.ok ? {ok:true,value:out.value} : {ok:false};
}

const tempdir = mkdtempSync(join(tmpdir(),'xmlparser-parity-'));
const binary = join(tempdir, process.platform === 'win32' ? 'parity.exe' : 'parity');
try {
  const buildResult = spawnSync('go', ['build','-buildvcs=false','-o',binary,'./cmd/parity'], {cwd:root, encoding:'utf8'});
  if (buildResult.error || buildResult.status !== 0) throw new Error(buildResult.stderr || String(buildResult.error));
  const processResult = spawnSync(binary, [], { input:cases.map(c=>JSON.stringify(c)).join('\n')+'\n',cwd:root,encoding:'utf8',maxBuffer:8*1024*1024 });
  if (processResult.error || processResult.status !== 0) throw new Error(processResult.stderr || String(processResult.error));
  const outputs=processResult.stdout.trim().split('\n').map(line=>JSON.parse(line));
  assert.equal(outputs.length,cases.length);
  const summary={library:'xmlparser',upstream:'fast-xml-parser@5.12.2',goModule:'github.com/malcolmston/go/xmlparser',cases:cases.length,match:0,mismatch:0,deviations:0,parityPercent:0,groups:{}};
  const report=[];
  cases.forEach((c,i)=>{
    const original=upstream(c), port=outputs[i];
    let matches;
    try {assert.deepEqual(normalized(port),normalized(original));matches=true;}catch{matches=false;}
    const counts=summary.groups[c.group]??={cases:0,match:0,mismatch:0,deviations:0};
    counts.cases++;
    const status=matches?'match':c.reason?'deviations':'mismatch';
    counts[status]++;summary[status]++;
    report.push({name:c.name,group:c.group,status,reason:c.reason,original,port});
    if(!matches&&!c.reason) console.error('FAIL',c.name,JSON.stringify(original),'!=',JSON.stringify(port));
    if(matches&&c.reason) console.error('Note: declared deviation now matches:',c.name);
  });
  const compared=summary.match+summary.mismatch;
  summary.parityPercent=compared?Math.round(summary.match/compared*10000)/100:0;
  writeFileSync(join(root,'parity.json'),JSON.stringify(summary,null,2)+'\n');
  writeFileSync(join(root,'parity','cases.json'),JSON.stringify(cases,null,2)+'\n');
  writeFileSync(join(root,'parity','results.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(summary,null,2));
  if(summary.mismatch)process.exitCode=1;
} finally {rmSync(tempdir,{recursive:true,force:true});}
