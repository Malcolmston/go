import F from 'fraction.js';
export const upstream=c=>{const {a,b,n}=c.input;const x=new F(a);switch(c.fn){case'new':return x.toFraction();case'cmp':return x.compare(b);case'equals':return x.equals(b);case'float':return x.valueOf();case'pow':{const y=x.pow(n);if(!y)throw Error();return y.toFraction()}default:return x[c.fn](b).toFraction()}};
