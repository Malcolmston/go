"use strict";

// Run the real pinned upstream against the same inputs as the Go CLI.
// Do not use hand-authored expected answers. Compare final documents,
// operation metadata, validated error names/index, and exact Compare patches.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const upstream = require("fast-json-patch");
const upstreamVersion = require("fast-json-patch/package.json").version;

const root = path.resolve(__dirname, "..");
const cases = [];
const add = (id, group, mode, document, options = {}) => {
  cases.push({ id, group, mode, document, ...options });
};
const apply = (id, group, document, operations, options = {}) =>
  add(id, group, "apply", document, {operations, ...options});
const op = (id, group, document, operation, options = {}) =>
  add(id, group, "operation", document, {operations:[operation], ...options});
const compare = (id, document, after, options = {}) =>
  add(id, "compare", "compare", document, {after, ...options});
const validate = (id, document, operations, options = {}) =>
  add(id, "validate", "validate", document, {operations, ...options});
const pointer = (id, document, pointer) =>
  add(id, "pointer", "pointer", document, {pointer});

op("add-object", "object", {a: 1}, {op:"add",path:"/b",value:2});
op("add-overwrites", "object", {a: 1}, {op:"add",path:"/a",value:2});
op("add-null", "object", {}, {op:"add",path:"/a",value:null});
op("remove-null", "object", {a:null}, {op:"remove",path:"/a"});
op("remove-object", "object", {a:{x:1},b:2}, {op:"remove",path:"/a"});
op("replace-object", "object", {a:{x:1}}, {op:"replace",path:"/a",value:{x:2}});
op("replace-null", "object", {a:1}, {op:"replace",path:"/a",value:null});
op("test-same-object", "object", {a:{x:1,y:[2,3]}}, {op:"test",path:"/a",value:{y:[2,3],x:1}});
op("test-null", "object", {a:null}, {op:"test",path:"/a",value:null});
op("copy-object", "object", {a:{x:1}}, {op:"copy",from:"/a",path:"/b"});
op("copy-overwrites", "object", {a:1,b:2}, {op:"copy",from:"/a",path:"/b"});
op("move-object", "object", {a:1}, {op:"move",from:"/a",path:"/b"});
op("move-overwrites", "object", {a:1,b:2}, {op:"move",from:"/a",path:"/b"});
op("move-same", "object", {a:1,b:2}, {op:"move",from:"/a",path:"/a"});
op("object-empty-key", "object", {"":1}, {op:"replace",path:"/",value:"changed"});
op("object-dash-key", "object", {"-":1}, {op:"replace",path:"/-",value:2});
op("add-array", "array", [1,2], {op:"add",path:"/0",value:0});
op("append-array", "array", [1,2], {op:"add",path:"/-",value:3});
op("add-array-at-end", "array", [1,2], {op:"add",path:"/2",value:3});
op("remove-array", "array", [1,2,3], {op:"remove",path:"/1"});
op("replace-array", "array", [1,2], {op:"replace",path:"/1",value:3});
op("move-array-forward", "array", [1,2,3], {op:"move",from:"/0",path:"/2"});
op("move-array-back", "array", [1,2,3], {op:"move",from:"/2",path:"/0"});
op("move-array-append", "array", [1,2,3], {op:"move",from:"/0",path:"/-"});
op("copy-array", "array", [1,2,3], {op:"copy",from:"/2",path:"/0"});
op("nested-array-append", "array", {rows:[{cells:[1]}]}, {op:"add",path:"/rows/0/cells/-",value:2});
op("nested-array-remove", "array", {rows:[{cells:[1,2]}]}, {op:"remove",path:"/rows/0/cells/0"});
op("root-add", "root", {a:1}, {op:"add",path:"",value:[1,2]});
op("root-replace", "root", {a:1}, {op:"replace",path:"",value:"new"});
op("root-remove", "root", {a:1}, {op:"remove",path:""});
op("root-test", "root", {a:1}, {op:"test",path:"",value:{a:1}});
op("root-copy", "root", {a:1}, {op:"copy",from:"/a",path:""});
op("copy-root-child", "root", {a:1}, {op:"copy",from:"",path:"/b"});
op("root-move", "root", {a:1}, {op:"move",from:"/a",path:""});
op("escaped-slash", "pointer", {"a/b":1}, {op:"replace",path:"/a~1b",value:2});
op("escaped-tilde", "pointer", {"a~b":1}, {op:"replace",path:"/a~0b",value:2});
op("combined-escape", "pointer", {"~1":1}, {op:"replace",path:"/~01",value:2});
pointer("pointer-root", {a:1}, "");
pointer("pointer-escaped", {"a/b":{"~1":3}}, "/a~1b/~01");
pointer("pointer-index", {a:[1,2]}, "/a/1");
pointer("pointer-empty", {"":8}, "/");
pointer("pointer-unicode", {"你": {"😀":42}}, "/你/😀");
apply("empty-patch", "sequence", {a:1}, []);
apply("apply-sequence", "sequence", {a:[1,2],b:3}, [
  {op:"add",path:"/a/0",value:0},
  {op:"move",from:"/a/2",path:"/c"},
  {op:"test",path:"/b",value:3},
  {op:"replace",path:"/a/1",value:7},
  {op:"remove",path:"/b"}
]);
apply("copy-isolation", "sequence", {a:{x:1}}, [
  {op:"copy",from:"/a",path:"/b"},
  {op:"replace",path:"/b/x",value:2}
]);
apply("mutate-object", "sequence", {a:1}, [{op:"replace",path:"/a",value:2}], {mutate:true});
apply("mutate-nested-array", "sequence", {a:[1,2]}, [{op:"add",path:"/a/-",value:3}], {mutate:true});
apply("root-change-followed-by-add", "sequence", {a:1}, [
  {op:"replace",path:"",value:{x:[1]}},
  {op:"add",path:"/x/-",value:2}
]);

apply("unknown-op", "errors", {}, [{op:"other",path:""}]);
apply("missing-path", "errors", {}, [{op:"add",value:1}]);
apply("bad-path", "errors", {}, [{op:"add",path:"a",value:1}]);
apply("missing-add-value", "errors", {}, [{op:"add",path:"/x"}]);
apply("missing-replace-value", "errors", {x:1}, [{op:"replace",path:"/x"}]);
apply("missing-test-value", "errors", {x:1}, [{op:"test",path:"/x"}]);
apply("missing-from", "errors", {x:1}, [{op:"copy",path:"/y"}]);
apply("from-not-found", "errors", {x:1}, [{op:"copy",path:"/y",from:"/z"}]);
apply("missing-object", "errors", {x:1}, [{op:"remove",path:"/y"}]);
apply("replace-missing", "errors", {x:1}, [{op:"replace",path:"/y",value:2}]);
apply("test-missing", "errors", {x:1}, [{op:"test",path:"/y",value:2}]);
apply("test-different-type", "errors", {x:1}, [{op:"test",path:"/x",value:"1"}]);
apply("test-array-order", "errors", {x:[1,2]}, [{op:"test",path:"/x",value:[2,1]}]);
apply("add-missing-parent", "errors", {}, [{op:"add",path:"/x/y",value:1}]);
apply("array-index-bounds", "errors", [1], [{op:"add",path:"/3",value:2}]);
apply("array-index-invalid", "errors", [1], [{op:"add",path:"/bad",value:2}]);
apply("remove-array-missing", "errors", [1], [{op:"remove",path:"/2"}]);
apply("failure-index", "errors", {x:1}, [
  {op:"replace",path:"/x",value:2},
  {op:"test",path:"/x",value:3}
]);
validate("validate-good", {a:1}, [{op:"replace",path:"/a",value:2}]);
validate("validate-null", {a:1}, [{op:"test",path:"/a",value:1}]);
validate("validate-bad", {a:1}, [{op:"test",path:"/a",value:2}]);
validate("validate-missing", {}, [{op:"remove",path:"/a"}]);
validate("validate-structure", null, [{op:"remove",path:"/a"}], {withoutDocument:true});
validate("validate-structure-invalid", null, [{op:"add",path:"/a"}], {withoutDocument:true});

compare("compare-equal", {a:[1,2]}, {a:[1,2]});
compare("compare-add", {a:1}, {a:1,b:2});
compare("compare-remove", {a:1,b:2}, {a:1});
compare("compare-replace", {a:1}, {a:2});
compare("compare-nested", {a:{x:1,y:2},b:2}, {a:{x:3,z:4},b:3});
compare("compare-array-shorter", {a:[1,2,3]}, {a:[1,7]});
compare("compare-array-longer", {a:[1,2]}, {a:[1,2,3,4]});
compare("compare-array-replace", [1,2], [3,4]);
compare("compare-type-change", {a:[1]}, {a:{x:1}});
compare("compare-escaped", {"a/b":{"~":1}}, {"a/b":{"~":2}});
compare("compare-guards", {a:[1,2,3],b:5}, {a:[1,7],c:4}, {invertible:true});
compare("compare-key-order-deviation", {c:1,a:1,b:2}, {a:2,z:3}, {
  invertible:true,
  deviation:"Go sorts object keys for deterministic map traversal; JS preserves object insertion order."
});
op("strict-escape-deviation","pointer",{"a~2":1},{op:"replace",path:"/a~2",value:2},{
  deviation:"The Go pointer parser rejects malformed ~ escapes per RFC 6901."
});
op("strict-array-index","array",[1,2,3],{op:"replace",path:"/01",value:9});

// A deterministic generated matrix exercises structural variation across
// arrays and nested objects without recording expected values.
for (let i=0; i<20; i++) {
  const size = i % 5 + 1;
  const list = Array.from({length:size}, (_,j)=>({key:j,text:`x${i}-${j}`}));
  apply(`generated-edits-${i}`, "generated", {list,count:size}, [
    {op:"test",path:"/count",value:size},
    {op:"add",path:"/list/0",value:{key:-1,text:"start"}},
    {op:"replace",path:`/list/${size}/text`,value:`changed-${i}`},
    {op:"copy",from:"/list/0",path:"/saved"},
    {op:"move",from:"/saved",path:"/list/-"},
    {op:"remove",path:"/list/0"},
  ]);
  compare(`generated-compare-${i}`, {a:list,b:{x:i}}, {
    a:list.slice(0,-1).concat({key:i,text:"end"}),
    b:{y:i},
    c:i
  }, {invertible:i%2===0});
  apply(`generated-error-${i}`, "generated", {list}, [
    {op:"add",path:"/list/-",value:i},
    {op:"remove",path:`/list/${size+2}`},
  ], {deviation:"For this unresolved array path, upstream reports index 0 despite the failing second operation; Go returns actual index 1."});
}

const clone = value => JSON.parse(JSON.stringify(value));
function meta(r) {
  return Object.fromEntries(["removed","test","index"]
    .filter(k => Object.prototype.hasOwnProperty.call(r,k) && r[k] !== undefined)
    .map(k => [k,r[k]]));
}
function failure(error) {
  return {ok:false,name:error.name,index:Number.isInteger(error.index)?error.index:-1};
}
function jsRun(c) {
  const d=clone(c.document);
  const operations = c.operations ? clone(c.operations) : undefined;
  try {
    if (c.mode === "apply") {
      const result=upstream.applyPatch(d,operations,true,!!c.mutate);
      return {ok:true,document:result.newDocument,metadata:Array.from(result,meta),input:d};
    }
    if (c.mode === "operation") {
      const result=upstream.applyOperation(d,operations[0],true,!!c.mutate);
      return {ok:true,document:result.newDocument,metadata:meta(result),input:d};
    }
    if (c.mode === "compare") {
      const patch=upstream.compare(d,clone(c.after),!!c.invertible);
      const document=upstream.applyPatch(d,clone(patch),true,false).newDocument;
      return {ok:true,patch,document};
    }
    if (c.mode === "validate") {
      const error=c.withoutDocument?upstream.validate(operations):upstream.validate(operations,d);
      return error?failure(error):{ok:true};
    }
    if (c.mode === "pointer") {
      return {ok:true,value:upstream.getValueByPointer(d,c.pointer)};
    }
    throw new Error("unknown case");
  } catch(error) {
    return failure(error);
  }
}
const normalize = value => {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === "object") return Object.fromEntries(
    Object.keys(value).sort().map(k => [k,normalize(value[k])])
  );
  return value;
};
const comparable=value=>JSON.stringify(normalize(value));

// A deviation is accepted only for its specifically described difference,
// not for unrelated regressions in the same case.
function knownDeviation(c, actual, expected) {
  if (!c.deviation) return false;
  if (c.id === "compare-key-order-deviation") {
    const sortByKey = patch => patch.slice().sort((a,b)=>a.path.localeCompare(b.path));
    return actual.ok && expected.ok &&
      comparable(actual.document) === comparable(expected.document) &&
      comparable(sortByKey(actual.patch)) === comparable(sortByKey(expected.patch));
  }
  if (c.id === "strict-escape-deviation") {
    return comparable(actual) === comparable({ok:false,name:"OPERATION_PATH_INVALID",index:0}) &&
      expected.ok && comparable(expected.document) === comparable({"a~2":2});
  }
  if (c.id.startsWith("generated-error-")) {
    return comparable(actual) === comparable({ok:false,name:"OPERATION_PATH_UNRESOLVABLE",index:1}) &&
      comparable(expected) === comparable({ok:false,name:"OPERATION_PATH_UNRESOLVABLE",index:0});
  }
  return false;
}

const env={...process.env,GOWORK:"off"};
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),"jsonpatch-parity-"));
try {
  const binary=path.join(temporary,process.platform==="win32"?"compare.exe":"compare");
  const build=spawnSync("go",["build","-buildvcs=false","-o",binary,"./cmd/parity"],{cwd:root,env,encoding:"utf8"});
  if (build.status!==0) throw new Error(build.error?.message || build.stderr || "Go build failed");
  const run=spawnSync(binary,[],{input:JSON.stringify(cases),encoding:"utf8",maxBuffer:8*1024*1024});
  if (run.status!==0) throw new Error(run.error?.message || run.stderr || "Go parity runner failed");
  const goResults=JSON.parse(run.stdout);
  if (goResults.length !== cases.length) throw new Error("Go runner returned incomplete results");

  const report = {
    library:"jsonpatch",upstream:`fast-json-patch@${upstreamVersion}`,upstreamEcosystem:"node",
    upstreamTool:`node ${process.version}`,goModule:"github.com/malcolmston/go/jsonpatch (working tree)",
    cases:cases.length,match:0,mismatch:0,deviations:0,parityPercent:0,
    groups:{},mismatches:[],deviationCases:[]
  };
  cases.forEach((c,i)=>{
    const group=report.groups[c.group]??={cases:0,match:0,mismatch:0,deviations:0};
    group.cases++;
    const actual=goResults[i],expected=jsRun(c);
    if (comparable(actual)===comparable(expected)) {
      group.match++;report.match++;
    } else if (knownDeviation(c,actual,expected)) {
      group.deviations++;report.deviations++;report.deviationCases.push(c.id);
      console.log("DECLARED DEVIATION",c.id,c.deviation);
    } else {
      group.mismatch++;report.mismatch++;report.mismatches.push(c.id);
      console.error("MISMATCH",c.id,"Go",JSON.stringify(actual),"upstream",JSON.stringify(expected));
    }
  });
  report.parityPercent=100*report.match/(report.match+report.mismatch);
  fs.writeFileSync(path.join(__dirname,"cases.json"),JSON.stringify(cases,null,2)+"\n");
  fs.writeFileSync(path.join(__dirname,"parity.json"),JSON.stringify(report,null,2)+"\n");
  console.log(`${report.match}/${report.match+report.mismatch} compared cases matched; ${report.deviations} declared deviations; ${report.parityPercent.toFixed(2)}%`);
  if (report.mismatch) process.exitCode=1;
} finally {
  fs.rmSync(temporary,{recursive:true,force:true});
}
