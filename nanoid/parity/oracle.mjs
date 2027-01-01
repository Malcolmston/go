import {nanoid,customAlphabet} from 'nanoid';
export function evaluate(i){let a=i.Default?'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-':i.Alphabet;let s=i.Default?nanoid(i.Size):customAlphabet(a,i.Size)();return {length:s.length,allowed:[...s].every(c=>a.includes(c))}}
