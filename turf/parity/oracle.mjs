import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import readline from 'node:readline';
import {distance,bearing,point,polygon,multiPolygon,booleanPointInPolygon} from '@turf/turf';
assert.equal(JSON.parse(readFileSync(new URL('./node_modules/@turf/turf/package.json',import.meta.url))).version,'7.5.1');
function call(c) {
  const p=c.input;
  switch(c.fn){
    case 'distance':return distance(p.from,p.to,{units:p.units || undefined});
    case 'bearing':return bearing(p.from,p.to,{final:p.final});
    case 'point':return point(p.point,p.properties);
    case 'polygon':return polygon(p.polygon,p.properties);
    case 'multipolygon':return multiPolygon(p.multi,p.properties);
    case 'inpolygon':return booleanPointInPolygon(p.point,polygon(p.polygon),{ignoreBoundary:p.ignoreBoundary});
    case 'inmulti':return booleanPointInPolygon(p.point,multiPolygon(p.multi),{ignoreBoundary:p.ignoreBoundary});
    default:throw Error(c.fn);
  }
}
for await (const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})){
   const c=JSON.parse(line);
   try{console.log(JSON.stringify({id:c.id,ok:true,value:call(c)}));}
   catch(e){console.log(JSON.stringify({id:c.id,ok:false,error:e.message}));}
}
