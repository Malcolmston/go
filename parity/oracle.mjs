import * as P from 'fflate';
const enc={raw:P.deflateSync,zlib:P.zlibSync,gzip:P.gzipSync};const dec={raw:P.inflateSync,zlib:P.unzlibSync,gzip:P.gunzipSync};const auto=P.decompressSync;

const b64=v=>Buffer.from(v).toString('base64');
export function prepare(c){if(c.fn!=='decode'&&c.fn!=='auto')return c;const i=c.input;return {...c,input:{...i,compressed:b64(enc[i.mode](Buffer.from(i.data,'base64'),{level:i.level}))}}}
export function upstream(c,prepared){const i=prepared.input,read=Buffer.from(i.compressed||i.data,'base64');if(c.fn==='encode')return b64(dec[i.mode](enc[i.mode](read,{level:i.level})));if(c.fn==='auto')return b64(auto(read));return b64(dec[i.mode](read))}
export function normalize(c,v){if(c.fn==='encode'&&typeof v==='string')return b64(dec[c.input.mode](Buffer.from(v,'base64')));return v}
