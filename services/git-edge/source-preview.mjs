const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const keywords=new Set('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var'.split(' '))
const builtin=new Set('any bool byte comparable complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr true false nil iota append cap clear close complex copy delete imag len make max min new panic print println real recover'.split(' '))
const token=(cls,value)=>'<span class="syn-'+cls+'">'+e(value)+'</span>'
const letter=c=>c!==undefined&&/[\p{L}_]/u.test(c)
const digit=c=>c!==undefined&&/[0-9]/.test(c)
const ident=c=>letter(c)||digit(c)
const numeric=c=>c!==undefined&&/[0-9A-Fa-fxXbBoOpPeEi_.]/.test(c)
export function sourceLines(text,path=''){
 let state=''
 const go=/\.go$/i.test(path)
 const all=String(text).split('\n')
 const lines=all.slice(0,10000).map((line,index)=>{
  let output=''
  if(!go)output=e(line)
  else{
   for(let i=0;i<line.length;){
    let end
    if(state==='comment'||line.startsWith('/*',i)){
     end=line.indexOf('*/',i+(state==='comment'?0:2))
     state=end<0?'comment':''
     end=end<0?line.length:end+2
     output+=token('comment',line.slice(i,end));i=end;continue
    }
    if(state==='raw'||line[i]==='`'){
     end=line.indexOf('`',i+(state==='raw'?0:1))
     state=end<0?'raw':''
     end=end<0?line.length:end+1
     output+=token('string',line.slice(i,end));i=end;continue
    }
    if(line.startsWith('//',i)){output+=token('comment',line.slice(i));break}
    if(line[i]==='"'||line[i]==="'"){
     const quote=line[i];end=i+1
     while(end<line.length){
      if(line[end]==='\\'){end=Math.min(line.length,end+2);continue}
      if(line[end++]===quote)break
     }
     output+=token('string',line.slice(i,end));i=end;continue
    }
    if(letter(line[i])){
     end=i+1;while(ident(line[end]))end++
     const word=line.slice(i,end)
     output+=keywords.has(word)?token('keyword',word):builtin.has(word)?token('type',word):e(word)
     i=end;continue
    }
    if(digit(line[i])){
     end=i+1;while(numeric(line[end]))end++
     output+=token('number',line.slice(i,end));i=end;continue
    }
    output+=e(line[i]);i++
   }
  }
  const n=index+1
  return '<span class="line"><a class="num" id="L'+n+'" href="#L'+n+'" aria-label="Line '+n+'">'+n+'</a>'+output+'</span>'
 })
 return '<pre class="source"><code>'+lines.join('')+'</code></pre>'+(all.length>10000?'<p class="source-limit">Preview shows the first 10,000 lines. Clone the repository for the complete file.</p>':'')
}
