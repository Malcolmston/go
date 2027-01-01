"use strict";
const {Document,Paragraph,TextRun,Packer}=require("docx");
const {unzipSync,strFromU8}=require("fflate");
const {DOMParser}=require("@xmldom/xmldom");
const {run}=require("./harness.cjs");
const W="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const DC="http://purl.org/dc/elements/1.1/";
const REL="http://schemas.openxmlformats.org/package/2006/relationships";
const CT="http://schemas.openxmlformats.org/package/2006/content-types";
const children=(n,local)=>Array.from(n?.childNodes??[]).filter(x=>x.nodeType===1&&x.namespaceURI===W&&x.localName===local);
const child=(n,local)=>children(n,local)[0];
const attr=(n,a)=>n?.getAttributeNS(W,a)||"";
const val=n=>attr(n,"val");
const bool=n=>!!n&&!["0","false","off"].includes(val(n).toLowerCase());
const num=(n,a)=>Number(attr(n,a)||"0");
function parsePackage(bytes,input){
  const files=unzipSync(new Uint8Array(bytes));
  function parse(name){
    if(!files[name])throw Error("missing "+name);
    const tree=new DOMParser().parseFromString(strFromU8(files[name]),"application/xml");
    if(tree.documentElement.localName==="parsererror")throw Error("XML parse failure "+name);
    return tree;
  }
  const doc=parse("word/document.xml"), styles=parse("word/styles.xml");
  const rels=parse("_rels/.rels"), docRels=parse("word/_rels/document.xml.rels"), content=parse("[Content_Types].xml");
  const types=Array.from(content.getElementsByTagNameNS(CT,"Override")).map(x=>x.getAttribute("PartName"));
  if(!types.includes("/word/document.xml")||!types.includes("/word/styles.xml"))throw Error("missing content type");
  const relations=tree=>Array.from(tree.getElementsByTagNameNS(REL,"Relationship")).map(x=>x.getAttribute("Type"));
  if(!relations(rels).some(t=>t.endsWith("/officeDocument"))||!relations(docRels).some(t=>t.endsWith("/styles")))throw Error("missing document relationship");
  const body=child(doc.documentElement,"body");
  if(!body)throw Error("missing editable body");
  const knownStyles=new Set(Array.from(styles.getElementsByTagNameNS(W,"style")).map(x=>attr(x,"styleId")));
  const paragraphs=children(body,"p").map(p=>{
    const pp=child(p,"pPr"), heading=val(child(pp,"pStyle"));
    if(heading&&!knownStyles.has(heading))throw Error("undefined heading "+heading);
    const runs=children(p,"r").map(r=>{
      const pr=child(r,"rPr");
      return {
        segments:Array.from(r.childNodes).filter(x=>x.nodeType===1&&x.namespaceURI===W&&["t","br"].includes(x.localName)).map(x=>x.localName==="br"?{break:true}:{text:x.textContent}),
        bold:bool(child(pr,"b")),
        italic:bool(child(pr,"i")),
        underline:!!child(pr,"u")&&val(child(pr,"u"))!=="none",
        color:val(child(pr,"color")).toUpperCase(),
        font:attr(child(pr,"rFonts"),"ascii"),
        size:Number(val(child(pr,"sz"))||0),
        break:children(r,"br").length
      };
    });
    return {heading,alignment:val(child(pp,"jc")),spacingAfter:num(child(pp,"spacing"),"after"),pageBreakBefore:bool(child(pp,"pageBreakBefore")),runs};
  });
  const meta=parse("docProps/core.xml");
  const metadata={};
  for(const name of ["title","creator","description"]){
    if(input[name]!==undefined)metadata[name]=meta.getElementsByTagNameNS(DC,name).item(0)?.textContent??"";
  }
  const sect=child(body,"sectPr"), size=child(sect,"pgSz"), margins=child(sect,"pgMar");
  if(!sect)throw Error("missing section properties");
  return {paragraphs,metadata,section:{width:num(size,"w"),height:num(size,"h"),orientation:attr(size,"orient"),margins:Object.fromEntries(["top","right","bottom","left","header","footer","gutter"].map(k=>[k,num(margins,k)]))}};
}
function paragraph(p){
  const options={};
  if(p.text!==undefined)options.text=p.text;
  if(p.runs)options.children=p.runs.map(r=>{
    const opts={text:r.text??""};
    for(const k of ["bold","font","size","color","break"])if(r[k]!==undefined)opts[k]=r[k];
    if(r.italic!==undefined)opts.italics=r.italic;
    if(r.underline)opts.underline={type:"single"};
    return new TextRun(opts);
  });
  if(p.heading)options.heading=p.heading;
  if(p.alignment)options.alignment=p.alignment;
  if(p.spacingAfter!==undefined)options.spacing={after:p.spacingAfter};
  if(p.pageBreakBefore!==undefined)options.pageBreakBefore=p.pageBreakBefore;
  return new Paragraph(options);
}
run({
  library:"docx",upstream:"docx",
  async upstreamRun(c){
    const input=c.input;
    let bytes;
    try{
      const options={sections:[{children:input.paragraphs.map(paragraph)}]};
      for(const k of ["title","creator","description"])if(input[k]!==undefined)options[k]=input[k];
      bytes=await Packer.toBuffer(new Document(options));
    }catch(error){return {error:"invalid"}}
    return parsePackage(bytes,input);
  },
  goNormalize(c,actual){
    if(actual.error)return actual;
    try{return parsePackage(Buffer.from(actual.package,"base64"),c.input)}
    catch(error){return {error:"invalid-package",detail:error.message};}
  }
}).catch(error=>{console.error(error);process.exitCode=1});
