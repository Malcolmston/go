import mm from 'micromatch';
export function evaluate(i){let opts={dot:i.Dot,nocase:i.NoCase,basename:i.MatchBase};return i.Op==='match'?mm(i.Values,i.Patterns,opts):i.Op==='not'?mm.not(i.Values,i.Patterns,opts):i.Op==='some'?mm.some(i.Values,i.Patterns,opts):mm.every(i.Values,i.Patterns,opts)}
