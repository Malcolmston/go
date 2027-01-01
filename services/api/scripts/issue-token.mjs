import { randomBytes, createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
const {values} = parseArgs({options:{
  principal:{type:'string'},
  scopes:{type:'string',default:'submissions:read,submissions:write'},
  days:{type:'string',default:'30'},
  'token-file':{type:'string'},
  'sql-file':{type:'string'}
}});
const allowed = new Set(['submissions:read','submissions:write','submissions:review','submissions:publish','submissions:run']);
const scopes = [...new Set(values.scopes.split(','))];
const days = Number(values.days);
if (!values.principal || !/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/.test(values.principal) || !scopes.length ||
    !scopes.every(x=>allowed.has(x)) || !Number.isInteger(days) || days<1 || days>365 ||
    !values['token-file'] || !values['sql-file'] || values['token-file']===values['sql-file']) {
  console.error('Usage: node scripts/issue-token.mjs --principal ID --scopes submissions:read,submissions:write --days 30 --token-file PRIVATE_PATH --sql-file SQL_PATH');
  process.exit(1);
}
const token='gptd_'+randomBytes(32).toString('base64url');
const hash=createHash('sha256').update(token).digest('hex');
const expiry=new Date(Date.now()+days*86400*1000).toISOString();
const sql = "INSERT INTO api_tokens(token_hash,principal_id,scopes,expires_at) VALUES ('"+
  hash+"','"+values.principal+"','"+JSON.stringify(scopes)+"','"+expiry+"');\n";
writeFileSync(values['token-file'],token+'\n',{mode:0o600,flag:'wx'});
writeFileSync(values['sql-file'],sql,{mode:0o600,flag:'wx'});
console.log('Token saved to private file. SQL contains only the credential hash. Expires '+expiry);
