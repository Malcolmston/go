
import * as css from 'css-tree';
function declarations(children){return children.toArray().map(d=>{if(d.type!=='Declaration')throw Error('unsupported');return {property:d.property,value:css.generate(d.value),important:!!d.important}})}
export function upstream(c){const decl=c.fn==='declarations'||c.fn==='generate-declarations';const tree=css.parse(c.input,{context:decl?'declarationList':'stylesheet',onParseError:e=>{throw e}});if(c.fn.startsWith('generate'))return css.generate(tree);if(decl)return declarations(tree.children);return tree.children.toArray().map(r=>{if(r.type!=='Rule')throw Error('unsupported');return {selector:css.generate(r.prelude),declarations:declarations(r.block.children)}})}
