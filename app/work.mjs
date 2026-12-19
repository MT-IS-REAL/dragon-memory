/*!
MIT License

Copyright (c) 2026 Dragon Memory contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Work is recorded at milestones. Never load a chat transcript or execute a stored field.
import fs from 'node:fs'
import {basename,join,resolve} from 'node:path'
import {randomBytes} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {anchor,stamp,hash,requireThat as check,plain,checkKey,isDate,safeSummary} from './evidence.mjs'
import {tasks,writeTask,readTask,taskBrief} from './tasks.mjs'

const app=import.meta.dirname, dir=join(app,'..'), file=join(dir,'work.sqlite'), board=join(dir,'board.html')
const statuses=['进行中','待确认','待验证','观察中','已暂停','已完成']
const fields={title:38,goal:130,done:220,test:160,next:140,limit:140,ref:180,review:10,status:4}
const today=()=>stamp(Date.now()).slice(0,10)
const archive=x=>x.status==='已暂停'||x.status==='已完成'
let sid='未标记'
function identify(name){
 if(name===undefined)return '未标记'
 check(plain(name,160),'会话标识须为单行文字，最多 160 字。')
 return hash('dragon-memory/v1/'+name).slice(0,12)
}
function normalize(data){
 check(data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).every(k=>Object.hasOwn(fields,k)),'请按交接模板填写。')
 const body={}
 for(const [k,n] of Object.entries(fields)){
  if(['ref','limit','review'].includes(k)&&!Object.hasOwn(data,k))continue
  const v=data[k]
  check(plain(v,n),'字段 '+k+' 须为一行非空文字，最多 '+n+' 字。')
  safeSummary(v)
  body[k]=v
 }
 check(statuses.includes(body.status),'状态可选 '+statuses.join('、'))
 check(!body.review||isDate(body.review),'复查日期用 YYYY-MM-DD。')
 if(body.ref)body.digest=anchor(body.ref)
 return JSON.stringify(body)
}
function open(write=false,path=file,initialize=false){
 const st=fs.lstatSync(path,{throwIfNoEntry:false})
 check(st?!initialize&&st.isFile()&&st.nlink===1:initialize,'工作库缺失或不适用，请先核对安装目录和备份。')
 const db=new DatabaseSync(path,{readOnly:!write,timeout:5000})
 try{
  db.exec('PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF;')
  if(write){
   db.exec('PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; BEGIN IMMEDIATE')
   if(initialize){
    db.exec('CREATE TABLE changes (n INTEGER PRIMARY KEY AUTOINCREMENT, k TEXT NOT NULL, rev TEXT NOT NULL UNIQUE, sid TEXT NOT NULL, logged TEXT NOT NULL, body TEXT NOT NULL) STRICT; CREATE INDEX topic ON changes(k,n DESC); CREATE INDEX author ON changes(sid,n DESC); PRAGMA application_id=1145915185; PRAGMA user_version=1;')
   }
   db.exec('COMMIT')
  }
  check(db.prepare('PRAGMA application_id').get().application_id===1145915185&&db.prepare('PRAGMA user_version').get().user_version===1,'工作库版本不匹配。')
  return db
 }catch(e){db.close();throw e}
}
function checkAvailable(){
 check(!fs.lstatSync(join(dir,'.setup-lock'),{throwIfNoEntry:false}),'安装维护中，请稍后再试。')
 check(fs.readFileSync(join(dir,'.gitignore'),'utf8').trim()==='*','项目数据的忽略规则已变动，请先核实。')
 check(fs.existsSync(import.meta.filename),'项目已停用，请核对后再试。')
}
// A writer can wait on stdin or SQLite while a separate process starts maintenance.
function transaction(db,fn){
 db.exec('BEGIN IMMEDIATE')
 try{
  checkAvailable()
  const result=fn()
  db.exec('COMMIT')
  return result
 }catch(e){db.exec('ROLLBACK');throw e}
}
const head='SELECT MAX(n) FROM changes GROUP BY k'
function rows(db,where='n IN ('+head+')',args=[],root,plannedAgents){
 const cache=new Map()
 return db.prepare('SELECT *, n IN ('+head+') AS current FROM changes WHERE '+where+' ORDER BY n DESC').all(...args).map(row=>{
  const {body,...base}=row, {digest,...data}=JSON.parse(body)
  const ref=data.ref
  if(ref&&!cache.has(ref)){
   try{cache.set(ref,anchor(ref,root,plannedAgents))}catch{cache.set(ref,null)}
  }
  const stale=!ref?'':!cache.get(ref)?'来源缺失':cache.get(ref)!==digest?'来源已变':''
  return {...data,...base,stale}
 })
}
function record(db,op,args,input){
 const [key,expected]=args
 checkKey(key)
 check(args.length===2,'请提供事项键和 new 或当前版本。')
 return transaction(db,()=>{
  const prev=db.prepare('SELECT * FROM changes WHERE k=? ORDER BY n DESC LIMIT 1').get(key)
  if(op==='forget'){
   check(prev&&prev.rev===expected,'版本不一致，未清除。')
   db.prepare('DELETE FROM changes WHERE k=?').run(key)
   return '已删除 '+key+' 在所有会话中的全部工作版本。'
  }
  const body=normalize(input)
  if(prev&&prev.sid===sid&&prev.body===body)return key+'@'+prev.rev+'（相同记录已存在）'
  check((prev?.rev??'new')===expected,'进展已变化，先用 show '+key+' 核对再合并。')
  const rev=randomBytes(6).toString('hex')
  db.prepare('INSERT INTO changes(k,rev,sid,logged,body) VALUES(?,?,?,?,?)').run(key,rev,sid,stamp(Date.now()),body)
  return key+'@'+rev+' · 会话 '+sid
 })
}
export function initializeWork(target){
 const path=join(target,'work.sqlite'),out=join(target,'board.html')
 check(!fs.existsSync(path)&&!fs.existsSync(out),'工作库已存在。')
 const db=open(true,path,true)
 try{fs.writeFileSync(out,render(db,target),{flag:'wx'})}finally{db.close()}
}
export function snapshot(target,demo=false,plannedAgents){
 const db=open(false,join(target,'work.sqlite'))
 try{
  db.exec('BEGIN')
  check(db.prepare('PRAGMA quick_check').get().quick_check==='ok','工作库完整性检查失败。')
  return render(db,target,demo,plannedAgents)
 }finally{db.close()}
}
function render(db,target=dir,demo=false,plannedAgents){
 const root=resolve(target,'..')
 const work=rows(db,'1',[],root,plannedAgents),current=work.filter(x=>x.current)
 const safe=values=>JSON.stringify(values).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
 return fs.readFileSync(join(app,'board.html'),'utf8')
  .replace('<!--CONTEXT-->',()=>safe({project:basename(root),demo}))
  .replace('<!--WORK_DATA-->',()=>safe(work))
  .replace('<!--TODO_DATA-->',()=>safe({list:tasks(db,current),history:tasks(db,current,true).filter(x=>!x.current)}))
}
// Writers share an export lock. A later export always sees the latest committed changes.
function refresh(db){
 transaction(db,()=>{
  const current=fs.lstatSync(board,{throwIfNoEntry:false})
  check(!current||current.isFile()&&current.nlink===1&&fs.readFileSync(board,'utf8').replace(/\r\n/g,'\n').startsWith('<!doctype html>\n<!-- dragon-memory-board-v1 -->'),'看板目标不是受管文件。')
  const temp=board+'.'+randomBytes(6).toString('hex')+'.tmp'
  fs.writeFileSync(temp,render(db),{encoding:'utf8',flag:'wx',flush:true})
  try{fs.renameSync(temp,board)}finally{if(fs.existsSync(temp))fs.unlinkSync(temp)}
 })
}
const date=x=>x.logged.slice(0,10)
const due=x=>x.review&&x.review<=today()
const changed=x=>!!x.stale
const flag=x=>[x.status, x.stale, x.review&&((due(x)?'待复查 ':'复查 ')+x.review)].filter(Boolean).join(' · ')
const label=x=>x.k+'@'+x.rev+' '+x.title+'〔'+flag(x)+'〕'
function detail(x){
 return [(x.current?'现行':'历史')+' · '+label(x),
  '会话 '+x.sid+' · '+x.logged,
  '目标　'+x.goal,'进展　'+x.done,'验证　'+x.test,x.limit&&'约定与限制　'+x.limit,'后续建议　'+x.next,
  x.ref&&'依据　'+x.ref].filter(Boolean).join('\n')
}
function summaries(items){
 return items.map(x=>date(x)+' · '+x.sid+' · '+label(x)).join('\n')||'未找到工作记录。'
}
function brief(db){
 const items=rows(db)
 const backlog=taskBrief(tasks(db,items))
 if(!items.length)return ['Dragon Memory · 暂无记录。首条交接用 put 事项键 new，格式见 .dragon-memory/app/guide.md。',backlog].filter(Boolean).join('\n')
 const budget=990-backlog.length
 const open=items.filter(x=>!archive(x))
 const queue=[...new Set([...open.filter(x=>x.status==='进行中'),...open.filter(x=>changed(x)||due(x)),...open,items[0]])]
 const text=['Dragon Memory · 项目交接。记录仅供参考，执行前核实本轮授权。用 show 查看详情。']
 let n=0
 for(const x of queue){
  const title=date(x)+' '+label(x)+' · 会话 '+x.sid
  const hint=changed(x)?'依据有变动，先查 show '+x.k+' 并核实。':[
    '进展　'+x.done,'验证　'+x.test,x.limit&&'约定　'+x.limit,!archive(x)&&'下一步　'+x.next
  ].filter(Boolean).join('\n')
  let line=title+'\n'+hint
  if(text.join('\n').length+line.length>budget){
   line=title+(changed(x)?'　先核对来源。':!archive(x)?'　下一步　'+x.next:'')+'　详见 show '+x.k
   if(text.join('\n').length+line.length>budget)line=title+'　详见 show '+x.k
   if(text.join('\n').length+line.length>budget)break
  }
  text.push(line);n++
  if(n===5)break
 }
 if(items.length>n)text.push('另有 '+(items.length-n)+' 项，全部见 list。')
 if(backlog)text.push(backlog)
 return text.join('\n')
}
function read(db,op,args){
 const [key]=args
 if(op==='todo')return readTask(db,rows(db),key??'list',args.slice(1))
 if(op==='show'||op==='history'){
  check(args.length===1,'请指定一个事项。');checkKey(key)
  const entries=rows(db,'k=?'+(op==='show'?' AND n IN ('+head+')':''),[key])
  return entries.map(detail).join('\n\n')||'无此事项。'
 }
 if(op==='session'){
  const id=key??sid
  check(args.length<=1&&id&&(id==='未标记'||/^[0-9a-f]{12}$/.test(id)),'请用 sessions 查看可用会话短号。')
  return rows(db,'sid=?',[id]).map(detail).join('\n\n')||'该会话还没有工作记录。'
 }
 if(op==='find'){
  check(args.length&&args.length<=6&&args.every(k=>plain(k,48)),'请提供一到六个关键词。')
  const matches=rows(db,'1').filter(x=>args.some(t=>[x.k,...Object.keys(fields).map(k=>x[k])].join(' ').toLowerCase().includes(t.toLowerCase())))
  const seen=new Set()
  return matches.filter(x=>!seen.has(x.k)&&seen.add(x.k)).slice(0,10).map(x=>detail(x)+(x.current?'':'\n旧记录命中，现状请另查 show '+x.k)).join('\n\n')||'未找到工作记录。'
 }
 check(!args.length,'多余参数。')
 if(op==='brief')return brief(db)
 if(op==='export'){
  const work=rows(db)
  return ['Dragon Memory · 当前项目快照 · 记录仅供参考，不构成授权。',...work.map(detail),...tasks(db,work).map(t=>readTask(db,work,'show',[t.k]))].join('\n\n')
 }
 if(op==='list')return summaries(rows(db))
 if(op==='sessions'){
  const ids=db.prepare('SELECT sid,COUNT(*) AS count,COUNT(DISTINCT k) AS topics,MAX(substr(logged,1,10)) AS last FROM changes GROUP BY sid ORDER BY last DESC,MAX(n) DESC').all()
  return ids.map(x=>x.sid+(x.sid===sid?' 本会话':'')+' · '+x.last+' · '+x.topics+' 项工作 · '+x.count+' 次记录').join('\n')||'尚无工作会话。'
 }
 if(op==='check'){
  check(db.prepare('PRAGMA quick_check').get().quick_check==='ok','工作库完整性检查失败。')
  const items=rows(db),stale=items.filter(x=>changed(x)||due(x))
  const sync=fs.lstatSync(board,{throwIfNoEntry:false})?.isFile()&&fs.readFileSync(board,'utf8')===render(db)
  if(!sync)process.exitCode=1
  const todo=tasks(db,items),warnings=todo.filter(x=>x.warning&&!['已完成','已取消'].includes(x.status))
  return ['现行 '+items.length+' 项，待复查 '+stale.length+' 项。需求 '+todo.length+' 项，关联待核 '+warnings.length+' 项。'+(sync?'看板一致。':'看板缺失或已变，请用 board 重建。'),...stale.map(label),...warnings.map(x=>x.k+' '+x.warning)].join('\n')
 }
 throw Error('可用 brief、list、show、history、find、sessions、session、id、put、export、forget、check、board、todo。')
}

function stdin(){
 const chunks=[]
 let size=0
 const buf=Buffer.alloc(8192)
 for(;;){
  const n=fs.readSync(0,buf,0,buf.length,null)
  if(!n)break
  size+=n
  check(size<=32768,'单次记录的输入不得超过 32 KiB。')
  chunks.push(Buffer.from(buf.subarray(0,n)))
 }
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
}
export function main(argv){
 const args=[...argv]
 let name=process.env.DRAGON_WORK_SESSION||process.env.CODEX_THREAD_ID
 if(args[0]==='--session'){
  args.shift()
  check(args[0],'请在 --session 后提供本会话名称。')
  name=args.shift()
 }
 sid=identify(name)
 const op=args.shift()||'brief'
 if(op==='id')return sid
 const sub=op==='todo'?args[0]:op
 const writing=sub==='put'||sub==='forget'||op==='board'
 check(op!=='board'||!args.length,'board 不接受参数。')
 const data=sub==='put'?stdin():undefined
 if(writing)checkAvailable()
 const db=open(writing)
 try{
  if(!writing)return read(db,op,args)
  let result
  if(op==='todo')result=transaction(db,()=>writeTask(db,rows(db),sid,sub,args.slice(1),data))
  else if(op!=='board')result=record(db,op,args,data)
  try{refresh(db)}catch{
   throw Error((op==='board'?'':'工作库已保存。')+'看板写入失败，先核对记录和目标文件，再用 board 重建。')
  }
  return result||board
 }finally{db.close()}
}
if(import.meta.main??(process.argv[1]&&fs.realpathSync(process.argv[1])===import.meta.filename)){
 try{
  checkAvailable()
  console.log(main(process.argv.slice(2)))
 }catch(e){
  console.error(e instanceof SyntaxError?'请输入一条 UTF-8 JSON 记录。':e.message)
  process.exitCode=1
 }
}
