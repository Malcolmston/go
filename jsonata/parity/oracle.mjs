import jsonata from "jsonata";
import { readFileSync } from "node:fs";
const pkg=JSON.parse(readFileSync(new URL("node_modules/jsonata/package.json",import.meta.url),"utf8"));
if(pkg.version!=="2.1.0")throw new Error("unexpected JSONata version "+pkg.version);
const cases=JSON.parse(readFileSync(new URL("cases.json",import.meta.url),"utf8"));
const results=[];
for(const c of cases){
  try{
    const value=await jsonata(c.input.expression).evaluate(c.input.data);
    results.push({id:c.id,result:value===undefined?{defined:false}:{defined:true,value}});
  }catch(err){results.push({id:c.id,error:err.code??String(err)})}
}
console.log(JSON.stringify(results,null,2));
