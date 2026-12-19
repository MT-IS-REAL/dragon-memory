// Project-local backlog. A row records intent, never permission to execute.
import {randomBytes} from 'node:crypto'
import {stamp,plain,checkKey,requireThat as check,isDate,safeSummary} from './evidence.mjs'

const states=['进行中','待办','待确认','等待中','想法','已搁置','已完成','已取消']
const priorities=['高','中','低']
const origins=['用户提出','助手建议','协作者建议','项目复查']
const fields={title:44,why:140,source:12,priority:1,status:5,accept:180,next:150,wait:120,review:10,work:40,basis:130,result:150,proof:12}
const ready=x=>['待办','进行中'].includes(x.status)
const pending=x=>['待确认','等待中','已搁置'].includes(x.status)
const closed=x=>['已完成','已取消'].includes(x.status)
const day=()=>stamp(Date.now()).slice(0,10)
const due=x=>x.review&&x.review<=day()&&!closed(x)
const undatedWait=x=>x.status==='等待中'&&!x.review
const normalized=t=>t.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu,'')
const hasTable=db=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='todos'").get()
const latest='SELECT max(n) FROM todos GROUP BY k'
function parse(row){
 const {body,...rest}=row
 return {...JSON.parse(body),...rest}
}
function compare(a,b){
 const rank=x=>x.status==='进行中'?0:ready(x)?1:x.status==='待确认'?2:x.status==='等待中'&&due(x)?3:states.indexOf(x.status)+2
 return rank(a)-rank(b)||priorities.indexOf(a.priority)-priorities.indexOf(b.priority)
  ||(a.review||'9999').localeCompare(b.review||'9999')||b.n-a.n
}
export function tasks(db,work,history=false){
 if(!hasTable(db))return []
 const query='SELECT *, n IN ('+latest+') AS current FROM todos '+(history?'':'WHERE n IN ('+latest+') ')+'ORDER BY n DESC'
 const map=new Map(work.map(x=>[x.k,x]))
 const items=db.prepare(query).all().map(row=>{
  const x=parse(row),w=map.get(x.work)
  const warning=!x.work?'':!w?'关联工作缺失':w.stale?w.stale:
   x.linkRev!==w.rev?'关联工作已更新':''
  return {...x,warning}
 })
 return history?items:items.sort(compare)
}
function validate(data,old,work){
 const {change,...patch}=data
 check(Object.keys(patch).every(k=>Object.hasOwn(fields,k)),'待办字段不匹配，请按说明填写。')
 const x=old?JSON.parse(old.body):{status:'想法',priority:'中'}
 const prior=x.status
 if(old){
  check(plain(change,120),'更改时请提供 change 说明缘由。')
  safeSummary(change)
  check(!patch.source||patch.source===x.source,'保留原始来源，后续决定另记入 basis。')
 }else check(change===undefined,'新建时无需 change。')
 if(patch.status&&patch.status!==prior){
  for(const k of ['wait','review','result','proof'])delete x[k]
  if(!['待办','进行中','已完成'].includes(patch.status))delete x.basis
 }
 for(const [k,v] of Object.entries(patch)){
  if(v===null&&['work','review','accept','next','basis'].includes(k)){delete x[k];continue}
  check(plain(v,fields[k]),'请核对 '+k+'，须为单行文字，最多 '+fields[k]+' 字。')
  safeSummary(v)
  x[k]=v
 }
 for(const k of ['title','source','why'])check(x[k],'缺少 '+k+'。')
 check(normalized(x.title),'标题不可为空。')
 check(states.includes(x.status)&&priorities.includes(x.priority)&&origins.includes(x.source),'请核对状态、优先级和来源。')
 check(!x.review||isDate(x.review)&&!closed(x),'仅未结项可设复查日 YYYY-MM-DD。')
 check(pending(x)===!!x.wait,'待确认、等待中、已搁置须写 wait，其余状态不带 wait。')
 if(ready(x)||x.status==='已完成'){
  check(x.basis&&x.accept&&x.next,'推进或完成前须写明决定依据 basis、验收标准 accept 和下一步 next。')
  if(ready(x)&&!ready({status:prior}))check(patch.basis,'重新推进时请核对当前决定依据。')
 }
 if(x.status==='等待中')check(x.next&&x.accept,'等待中须说明后续步骤与验收标准。')
 if(x.status==='已完成'){
  check(old&&['进行中','已完成'].includes(prior)&&x.work&&x.proof&&x.result,'先登记进行中，再附工作键、已验收版本 proof 和结果 result。')
 }else check(!x.proof&&!x.result,'仅已完成使用验收版本和结果。')
 if(x.work){
  checkKey(x.work)
  const w=work.find(w=>w.k===x.work)
  check(w,'关联事项不存在，请先查看 work.mjs list。')
  if(x.status==='已完成')check(w.rev===x.proof&&w.status==='已完成'&&!w.stale,'验收版本落后、来源变化或关联工作未完成。')
  if(ready(x))check(!w.stale,'请先核对关联工作的依据。')
  x.linkRev=w.rev
 }else delete x.linkRev
 const body=JSON.stringify(x)
 check(!old||body!==old.body,'内容没有变化。')
 return {x,body,change:change||'初次登记'}
}
// Called inside the same immediate transaction as the revision check.
export function writeTask(db,work,sid,op,args,data){
 const [key,expected]=args
 check(args.length===2&&['put','forget'].includes(op),'请提供事项键和 new 或当前版本。')
 checkKey(key)
 check(sid,'没有会话标识。')
 db.exec('CREATE TABLE IF NOT EXISTS todos (n INTEGER PRIMARY KEY AUTOINCREMENT,k TEXT NOT NULL,rev TEXT UNIQUE NOT NULL,sid TEXT NOT NULL,logged TEXT NOT NULL,reason TEXT NOT NULL,body TEXT NOT NULL) STRICT; CREATE INDEX IF NOT EXISTS by_todo ON todos(k,n DESC);')
 const old=db.prepare('SELECT * FROM todos WHERE k=? ORDER BY n DESC LIMIT 1').get(key)
 check((old?.rev??'new')===expected,'版本不一致，请用 todo show '+key+' 重读后再更新。')
 if(op==='forget'){
  check(old,'没有此待办。')
  db.prepare('DELETE FROM todos WHERE k=?').run(key)
  return '已清除待办 '+key+' 的全部版本。'
 }
 check(data&&typeof data==='object'&&!Array.isArray(data),'待办输入须为 JSON 对象。')
 const {x,body,change}=validate(data,old,work)
 const duplicate=tasks(db,work).find(y=>y.k!==key&&!closed(y)&&normalized(y.title)===normalized(x.title))
 check(!duplicate||closed(x),'有同名未结事项，请先查 todo show '+duplicate?.k)
 const rev=randomBytes(6).toString('hex')
 db.prepare('INSERT INTO todos(k,rev,sid,logged,reason,body) VALUES(?,?,?,?,?,?)').run(key,rev,sid,stamp(Date.now()),change,body)
 return key+'@'+rev+' · '+x.status+' · '+x.title
}
function label(x){
 return x.k+'@'+x.rev+' '+x.title+'〔'+[x.status,x.priority+'优先',x.source,x.review&&((due(x)?'待复查 ':'复查 ')+x.review),x.warning].filter(Boolean).join(' · ')+'〕'
}
function detail(x){
 return [(x.current?'现行':'历史')+' · '+label(x),'原因　'+x.why,x.basis&&'决定依据　'+x.basis,x.wait&&'等待　'+x.wait,x.accept&&'验收　'+x.accept,
  !closed(x)&&x.next&&'下一步　'+x.next,x.result&&'结果　'+x.result,x.work&&'关联工作　'+x.work+'@'+x.linkRev,
  '变更　'+x.reason+' · '+x.logged+' · 会话 '+x.sid].filter(Boolean).join('\n')
}
export function taskBrief(all){
 if(!all.length)return ''
 const open=all.filter(x=>!closed(x))
 const focus=open.filter(x=>ready(x)||x.status==='待确认'||due(x)&&x.status==='等待中')
 // Keep blocked work discoverable when the latest handoff is about another task.
 focus.push(...open.filter(undatedWait))
 if(!focus.length)focus.push(...open.filter(x=>x.status==='想法').slice(0,2))
 const counts=states.map(status=>[status,open.filter(x=>x.status===status).length]).filter(([,n])=>n)
 const summary='需求与待办 · '+(counts.map(([s,n])=>s+' '+n).join('，')||'全部已结')+'。用 todo list 查询，记录不授权执行。'
 let out=summary
 for(const x of focus.slice(0,3)){
  const line=x.k+' '+(x.status==='想法'?x.source+'，未排期':x.status)+' · '+x.title+(x.warning?'（先复核）':'')
  if(out.length+1+line.length>205)break
  out+='\n'+line
 }
 return out
}
export function readTask(db,work,op,args){
 const [key]=args
 if(op==='history'||op==='show'){
  checkKey(key);check(args.length===1,'仅需一个键名。')
  return tasks(db,work,op==='history').filter(x=>x.k===key).map(detail).join('\n\n')||'无此待办。'
 }
 const all=tasks(db,work)
 if(op==='find'){
  check(args.length>0&&args.every(s=>plain(s,48)),'请提供关键词。')
  const hits=all.filter(x=>args.some(t=>[x.k,x.title,x.why,x.next,x.wait,x.work,x.accept,x.result].join(' ').toLowerCase().includes(t.toLowerCase())))
  return hits.map(label).join('\n')||'无匹配待办。'
 }
 if(op==='list'){
  check(!args.length||args.length===1&&states.includes(key),'可按状态筛选，'+states.join('、'))
  return all.filter(x=>!key||x.status===key).map(label).join('\n')||'无匹配待办。'
 }
 if(op==='next'&&!args.length){
  const focus=all.filter(x=>ready(x)&&!x.warning)
  const waits=all.filter(x=>!closed(x)&&(x.status==='待确认'||x.warning||due(x)&&x.status==='等待中'))
  const blocked=all.filter(x=>undatedWait(x)&&!x.warning)
  const upcoming=all.filter(x=>x.status==='等待中'&&x.review&&!due(x)&&!x.warning).sort((a,b)=>a.review.localeCompare(b.review))[0]
  return [focus.length?'按状态和优先级排列，着手前核实当前授权。':'暂无可直接推进的待办。',...focus.slice(0,5).map(detail),
   waits.length?'需确认或复核，未自动转为待办。':'',...waits.map(label),
   blocked.length?'仍在等待，先核实条件是否满足。':'',
   ...blocked.slice(0,3).map(t=>label(t)+'　等待条件　'+t.wait),
   blocked.length>3?'更多等待事项见 todo list 等待中。':'',
   upcoming&&'下次复查　'+label(upcoming),
   all.some(x=>x.status==='想法')?'另有未排期想法，用 todo list 想法 查看。':''].filter(Boolean).join('\n')
 }
 throw Error('todo 支持 list、next、find、show、history、put、forget。')
}
