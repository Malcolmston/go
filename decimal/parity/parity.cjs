"use strict";
const Decimal=require("decimal.js");
const {run}=require("./harness.cjs");
run({
  library:"decimal",upstream:"decimal.js",
  upstreamRun(c){
    const p=c.input;
    const D=Decimal.clone({precision:p.precision??20,rounding:p.rounding??Decimal.ROUND_HALF_UP});
    try{
      const a=new D(p.a);
      if(c.fn==="new"||c.fn==="string")return a.toString();
      if(["neg","abs"].includes(c.fn))return a[c.upstreamFn]().toString();
      if(["isZero","isNegative"].includes(c.fn))return a[c.upstreamFn]();
      if(c.fn==="toFixed")return a.toFixed(p.places);
      if(c.fn==="toDecimalPlaces")return a.toDecimalPlaces(p.places).toString();
      if(c.fn==="toSignificantDigits")return a.toSignificantDigits(p.digits).toString();
      const b=new D(p.b);
      const value=a[c.upstreamFn](b);
      return typeof value==="boolean"||typeof value==="number"?value:value.toString();
    }catch(error){return {error:"invalid"}}
  },
  deviation(c,a,b,same){return c.id==="division-by-zero"&&same(a,{error:"non-finite"})&&b==="Infinity";}
}).catch(error=>{console.error(error);process.exitCode=1});
