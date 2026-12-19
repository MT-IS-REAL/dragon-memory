import fs from 'node:fs'
import {resolve,relative,isAbsolute,sep} from 'node:path'
import {createHash} from 'node:crypto'
const projectRoot=resolve(import.meta.dirname,'../..')
export {stamp,hash,requireThat,plain,checkKey}
export const isDate=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
export function safeSummary(v){
 requireThat(!/(?:^|\s)(?:\/(?:Users|home|private|root|var|tmp|mnt)\/|\\\\)|(?:-----BEGIN .*PRIVATE KEY|Bearer\s+\S+|(?:password|passwd|api[_-]?key|token|密[码钥])\s*[=:：]\s*\S+|sk-[\w-]{15,}|gh[pousr]_[A-Za-z0-9]{20,}|[a-z]:[\\/])/i.test(v),'交接中疑似有凭据或绝对路径，请删去。')
}
const stamp=ms=>new Date(ms).toISOString().slice(0,19).replace('T',' ')
const hash=x=>createHash('sha256').update(x).digest('hex')
function requireThat(ok,msg){if(!ok)throw Error(msg)}
function plain(t,n){
 return typeof t==='string'&&t.trim()===t&&t.length>0&&t.length<=n&&!/[\p{Cc}\p{Cf}<>\u2028\u2029]/u.test(t)
}
const keyOK=k=>typeof k==='string'&&/^[a-z][a-z0-9-]{1,39}$/.test(k)
const checkKey=k=>requireThat(keyOK(k),'键名用 2 至 40 位小写英文字母、数字或短横线，以字母开头。')
export function anchor(ref,root=projectRoot,plannedAgents){
 const [p,heading,...extra]=ref.split('#')
 requireThat(!extra.length&&p.endsWith('.md')&&!p.includes(':')&&!p.includes('\\')&&!p.includes('?')&&!isAbsolute(p)&&
   p.split('/').every(x=>x&&x!=='.'&&x!=='..'&&!x.startsWith('.')),'来源须为项目内的 Markdown 相对路径，可附一个小标题。')
 const f=resolve(root,p)
 // During setup only the root instructions have a planned replacement.
 let source=plannedAgents
 if(source===undefined||relative(resolve(root,'AGENTS.md'),f)!==''){
  const path=relative(fs.realpathSync(root),fs.realpathSync(f))
  requireThat(!isAbsolute(path)&&!path.startsWith('..'+sep)&&path!=='..'&&fs.lstatSync(f).isFile()&&fs.statSync(f).size<2000000,'来源不在项目内或文件不适用。')
  source=fs.readFileSync(f,'utf8')
 }
 const text=source.replace(/\r\n?/g,'\n').replace(/^\uFEFF/,'')
 if(heading===undefined)return hash(text.trim())
 const lines=text.split('\n'),hits=lines.map((s,i)=>/^#{1,6} /.test(s)&&s.replace(/^#+ +/,'').trim()===heading?i:-1).filter(i=>i>=0)
 requireThat(hits.length===1,'未找到唯一的来源小标题。')
 const i=hits[0],depth=lines[i].indexOf(' ')
 let end=i+1
 while(end<lines.length&&(!/^#{1,6} /.test(lines[end])||lines[end].indexOf(' ')>depth))end++
 return hash(lines.slice(i,end).join('\n').trim())
}
