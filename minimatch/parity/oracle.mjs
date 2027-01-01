import {minimatch} from 'minimatch';
export function evaluate(i){return minimatch(i.Value,i.Pattern,{dot:i.Dot,nocase:i.NoCase,matchBase:i.MatchBase,nonegate:i.NoNegate,nocomment:i.NoComment,platform:'linux'})}
