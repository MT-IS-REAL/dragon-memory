// Only the installer package supplies executable code. Inspections do not change project files.
import fs from 'node:fs'
import {join,relative,isAbsolute,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {DatabaseSync} from 'node:sqlite'
import {snapshot} from './app/work.mjs'
import {requireThat as check} from './app/evidence.mjs'
import {source,version,entry,uid,sha,stat,read,text,programHashes,same,plan,replace,
 machine,digest,databaseHash,stagePrograms,manifest,unlock,setup} from './installer.mjs'

const maxBoard=256*1024*1024
const ownerMessage='维护进程仍在运行，或进程号已被复用。请等它结束后再用 Check.cmd 检查。'
const optional=(path,max)=>stat(path)?text(path,max):null
function ticketFor(raw){
 if(/^[a-f0-9]{16}$/.test(raw))return {reason:'旧版维护锁没有进程信息，无法确定更新是否已结束。'}
 let ticket
 try{ticket=JSON.parse(raw)}catch{}
 check(ticket?.format==='dragon-memory/lock-v2'&&typeof ticket.id==='string'&&/^[a-f0-9]{16}$/.test(ticket.id)&&
  Number.isSafeInteger(ticket.pid)&&ticket.pid>0&&ticket.pid<=2147483647,
  '维护锁不完整或无法识别。请先等待维护进程结束，保留原目录和锁文件。')
 if(ticket.host!==machine())return {reason:'无法确认原计算机的维护进程。'}
 try{process.kill(ticket.pid,0)}
 catch(e){
  if(e.code==='ESRCH')return ticket
  throw Error('无法确认维护进程状态，未接管。请保留原目录。')
 }
 throw Error(ownerMessage)
}
function inspect(root,held){
 const dir=join(root,'.dragon-memory'),lock=join(dir,'.setup-lock')
 check(stat(dir)?.isDirectory(),'项目记录目录不适用。')
 const raw=text(lock,16384),ticket=ticketFor(raw)
 check(text(join(dir,'.gitignore')).trim()==='*','请先核对本地数据的忽略规则。')
 const meta=join(dir,'install.json')
 check(stat(meta)?.isFile(),'维护尚未留下完整安装标记。保留项目说明与记录目录，先核对备份。')
 const old=text(meta),state=JSON.parse(old)
 check(state?.format==='dragon-memory/v1'&&typeof state.active==='boolean','安装标记无法识别，保留现场。')
 const hash=databaseHash(dir,held)
 let next
 try{next=snapshot(dir)}
 catch{throw Error('工作库无法通过只读检查。请保留维护锁和原文件，先核对备份。')}
 const common={dir,lock,raw,hash,from:dir,ticket}
 let result
 try{
  check(!ticket.reason,ticket.reason)
  check(state.active&&ticket.change&&['update','install'].includes(ticket.op),'这次维护不属于可续做的更新。')
  check(ticket.version===version,'请使用上次更新时的同版解压包。')
  const plan={...common,...resumePlan(root,common,state,meta,old,next)}
  if(stat(backupPath(plan)))verifyCopy(plan)
  result=plan
 }catch(e){
  result={...common,reason:e.message}
 }
 check(text(lock)===raw&&databaseHash(dir,held)===hash,'检查期间维护状态或工作库改变，请稍后再试。')
 return result
}
function resumePlan(root,{dir,ticket,hash},state,meta,old,next){
 const t=ticket.change
 check(Array.isArray(t.rules)&&t.rules.length===2&&Array.isArray(t.board)&&t.board.length===2,'更新记录不完整。')
 const app=join(dir,'app'),previous=join(dir,'.previous-'+ticket.id)
 const target=programHashes(join(source,'app'))
 check(hash===t.db,'工作库已变化，不在原项目写入。')
 check(same(target,t.app),'程序包已变化。')
 check([t.from,t.to].includes(sha(old)),'安装标记与中断记录不一致。')
 const current=stat(app)?programHashes(app):null
 const ready=same(current,target)
 if(!ready){
  if(current)check(same(current,t.oldApp)&&!stat(previous),'程序文件发生变化。')
  else check(same(programHashes(previous),t.oldApp),'找不到完整的上一版程序。')
 }
 const instructions=optional(join(root,'AGENTS.md'))
 check(t.rules.includes(digest(instructions)),'项目说明在维护期间被编辑。')
 const already=digest(instructions)===t.rules[1]
 const p=plan(root,already?{...state,entry:sha(entry)}:state,true)
 const updated=manifest(true,target,p)
 check(p.before===instructions&&digest(p.after)===t.rules[1]&&sha(updated)===t.to,'项目说明或安装标记无法准确还原。')
 if(!already)next=snapshot(dir,false,p.after)
 check(sha(next)===t.board[1],'看板依据已变化。')
 const page=join(dir,'board.html'),before=optional(page,maxBoard)
 check(t.board.includes(digest(before)),'看板文件已被修改。')
 const stage=!ready?'程序切换':before!==next?'重建看板':!already?'更新项目说明':old!==updated?'写入安装标记':'最终核验'
 return {app,current,target,ready,previous,p,meta,old,updated,page,before,next,stage}
}
// Keep a single complete pre-repair snapshot for this interrupted operation, even after retries.
const backupPath=s=>join(s.dir,'.recovery-'+s.ticket.id)
function saveCopy(s,held){
 const {dir,raw,hash,p,old,before}=s,final=backupPath(s)
 if(!stat(final)){
  const tmp=join(dir,'.saving-'+uid())
  fs.mkdirSync(tmp,{mode:0o700})
  for(const [file,body] of [['maintenance.json',raw],['AGENTS.md.bak',p.before],['install.json.bak',old],['board.html.bak',before]]){
   if(body!==null)fs.writeFileSync(join(tmp,file),body,{flag:'wx',flush:true,mode:0o600})
  }
  const copy=fs.openSync(join(tmp,'work.sqlite'),'wx',0o600)
  try{
   check(databaseHash(dir,held,copy)===hash,'工作库已变化，未开始修复。')
   fs.fsyncSync(copy)
  }finally{fs.closeSync(copy)}
  check(databaseHash(tmp)===hash,'副本校验失败，未开始修复。')
  fs.renameSync(tmp,final)
 }
 verifyCopy(s)
 return final
}
function verifyCopy(s){
 const final=backupPath(s),t=s.ticket.change
 check(stat(final)?.isDirectory()&&text(join(final,'maintenance.json'))===s.raw&&databaseHash(final)===s.hash&&
  [t.from,t.to].includes(sha(text(join(final,'install.json.bak'))))&&
  t.rules.includes(digest(optional(join(final,'AGENTS.md.bak'))))&&
  t.board.includes(digest(optional(join(final,'board.html.bak'),maxBoard))),
  '恢复前副本不完整或已经变化，停止写入。')
}
function resume(root,observed){
 // A reserved SQLite lock serializes concurrent recoveries. An exit releases it, even on a crash.
 check(databaseHash(observed.dir)===observed.hash,'工作库已发生变化，未开始恢复。')
 const uri=pathToFileURL(join(observed.dir,'work.sqlite'))
 uri.searchParams.set('mode','rw') // Do not create an empty file if the database disappears.
 const held=fs.openSync(join(observed.dir,'work.sqlite'),'r')
 let db,saved
 try{
  db=new DatabaseSync(uri.href,{timeout:0})
  try{db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE')}
  catch{throw Error('另一进程正在使用工作库。请等它结束后再检查。')}
  check(stat(observed.lock)&&text(observed.lock)===observed.raw,'维护状态已变化，请重新检查。')
  const s=inspect(root,held)
  check(!s.reason&&s.raw===observed.raw,'恢复条件已变化，请重新检查。')
  saved=saveCopy(s,held)
  const {dir,app,current,previous,ready,target,p,meta,old,updated,page,before,next,hash,lock,raw}=s
  const stage=join(dir,'.repair-'+uid())
  if(!ready)stagePrograms(stage,target)
  check(text(lock)===raw&&databaseHash(dir,held)===hash&&text(meta)===old&&
   optional(p.path)===p.before&&optional(page,maxBoard)===before&&same(stat(app)?programHashes(app):null,current),
   '文件已变化。未替换组件，请重新检查。')
  if(!ready){
   if(current){
    check(!stat(previous),'上版程序目录已被占用。')
    fs.renameSync(app,previous)
   }
   check(!stat(app),'程序目录已变化，未覆盖。')
   fs.renameSync(stage,app)
  }
  replace(page,before,next,maxBoard)
  replace(p.path,p.before,p.after)
  replace(meta,old,updated)
  check(same(programHashes(app),target)&&text(meta)===updated&&text(p.path)===p.after&&
   text(page,maxBoard)===snapshot(dir)&&databaseHash(dir,held)===hash,'恢复后校验失败，保留维护锁与副本。')
  unlock(lock,raw)
 }finally{
  try{db?.close()}finally{fs.closeSync(held)}
 }
 console.log('已完成中断的更新。工作库内容未变，原项目可以继续使用。')
 console.log('恢复前的本地副本保存在以下目录，包含明文记录。请按项目备份妥善保管。')
 console.log(saved)
}
function separate(root,target,s){
 const rel=relative(root,target)
 check((isAbsolute(rel)||rel.startsWith('..'+sep))&&fs.readdirSync(target).length===0,
  '请选择原项目外单独的空文件夹。原项目未改动。')
 check(text(s.lock)===s.raw&&databaseHash(s.dir)===s.hash,'维护状态或记录发生变化，请重新检查。')
 setup('install',target,s)
 setup('check',target)
 console.log('独立副本已通过检查，原项目及维护锁未更改。仅恢复记录与工具，不含项目源码、原说明和引用文档。')
}
export function handleLock(op,root,choose,copyOnly){
 const s=inspect(root)
 const action=s.reason?'请确认原维护已结束，再用 Recover.cmd 恢复到项目外的空文件夹。':'可用 Recover.cmd 在原项目续完更新，恢复前会保存本地副本。'
 const reason=s.reason||'维护进程已退出。下一步为'+s.stage+'。'
 const report='维护检查 · '+reason+'工作库可读取。\n'+action
 if(op==='check')throw Error(report+'请勿手动删除锁。')
 if(!s.reason&&!copyOnly)return resume(root,s)
 console.log(report)
 const dest=choose()
 if(dest)return separate(root,dest,s)
 if(dest===undefined)throw Error('请双击 Recover.cmd 重新选择项目和空文件夹，或在项目路径后另传一个空目录。')
}
