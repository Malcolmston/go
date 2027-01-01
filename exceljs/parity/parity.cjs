"use strict";
const Excel=require("exceljs");
const {run}=require("./harness.cjs");
function simplify(cell){
  const value=cell.value;
  if(value&&typeof value==="object"&&typeof value.formula==="string"){
    const v={formula:value.formula};
    if(cell.result!==undefined&&cell.result!==null)v.result=cell.result;
    return v;
  }
  return value;
}
function model(w){
  return w.worksheets.map(s=>{
    const cells=[];
    s.eachRow(row=>row.eachCell(cell=>{
      if(cell.value!==null&&cell.value!==undefined)cells.push({address:cell.address,value:simplify(cell)});
    }));
    return {name:s.name,cells};
  });
}
async function load(bytes){
  const w=new Excel.Workbook();
  await w.xlsx.load(Buffer.from(bytes,"base64"));
  return model(w);
}
run({
  library:"exceljs",upstream:"exceljs",
  async prepare(c){
    if(c.fn==="address")return c;
    try{
      const w=new Excel.Workbook();
      for(const sheet of c.input.sheets){
        const s=w.addWorksheet(sheet.name);
        for(const cell of sheet.cells)s.getCell(cell.address).value=cell.value;
        for(const row of sheet.rows)s.addRow(row);
      }
      const data=await w.xlsx.writeBuffer();
      return {...c,input:{...c.input,upstreamXLSX:Buffer.from(data).toString("base64")}};
    }catch(error){return {...c,input:{...c.input,upstreamXLSX:""},upstreamError:true};}
  },
  async upstreamRun(c,prepared){
    if(c.fn==="address") {
      try {return new Excel.Workbook().addWorksheet("Data").getCell(c.input.row,c.input.column).address;}
      catch {return {error:"invalid"};}
    }
    if(prepared.upstreamError)return {error:"invalid"};
    const expected=await load(prepared.input.upstreamXLSX);
    return {readUpstream:expected,readSelf:expected,upstreamReadsGo:expected};
  },
  async goNormalize(c,actual){
    if(c.fn==="address"||actual.error)return actual;
    try {return {readUpstream:actual.readUpstream,readSelf:actual.readSelf,upstreamReadsGo:await load(actual.output)}}
    catch(error){return {error:"upstream-read-go",detail:error.message}}
  }
}).catch(error=>{console.error(error);process.exitCode=1});
