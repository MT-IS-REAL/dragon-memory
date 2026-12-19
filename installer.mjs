// This installer never evaluates code from the destination project.
import fs from 'node:fs'
import {basename,join} from 'node:path'
import {randomBytes,createHash} from 'node:crypto'
import {hostname} from 'node:os'
import {initializeWork,snapshot} from './app/work.mjs'
import {requireThat as check} from './app/evidence.mjs'

const source=import.meta.dirname
const version=JSON.parse(fs.readFileSync(join(source,'package.json'),'utf8')).version
const programs=['work.mjs','tasks.mjs','evidence.mjs','board.html','guide.md']
const start='<!-- dragon-memory:begin v1 -->',end='<!-- dragon-memory:end v1 -->'
const entry=fs.readFileSync(join(source,'entry.md'),'utf8').replace(/\r\n/g,'\n').trimEnd()
const uid=()=>randomBytes(8).toString('hex')
const sha=value=>createHash('sha256').update(value).digest('hex')
const stat=path=>fs.lstatSync(path,{throwIfNoEntry:false})
function read(path,limit=1048576){
 const st=stat(path)
 check(st?.isFile()&&st.nlink===1&&st.size<=limit,'文件缺失、过大或为链接，停止操作。请检查 '+basename(path))
 return fs.readFileSync(path)
}
function text(path,limit){
 const bytes=read(path,limit),s=bytes.toString('utf8')
 check(!s.includes('\0')&&bytes.equals(Buffer.from(s)),'请将 '+basename(path)+' 保存为 UTF-8。')
 return s
}
function programHashes(dir){
 check(stat(dir)?.isDirectory()&&fs.readdirSync(dir).length===programs.length,'程序目录包含未知文件或组件缺失。')
 return Object.fromEntries(programs.map(f=>[f,sha(read(join(dir,f)))]))
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
function splitInstruction(before,state){
 const i=before.indexOf(start),j=before.indexOf(end)
 if(!state?.active){
  check(i<0&&j<0&&!/dragon-workspace-v1|(?:^|[\/\s])\.?dragon-memory\/(?:app\/)?(?:work|remember)\.mjs/im.test(before),'已有项目记忆入口，未追加重复规则。')
  return {pre:before,post:''}
 }
 check(i>=0&&j>i&&i===before.lastIndexOf(start)&&j===before.lastIndexOf(end),'项目交接说明缺失或重复，未覆盖。')
 const block=before.slice(i,j+end.length)
 check(sha(block.replace(/\r\n/g,'\n'))===state.entry,'受管说明已被编辑，请先保留自己的修改并核对。')
 const post=before.slice(j+end.length).replace(/^\r?\n/,'')
 let pre=before.slice(0,i)
 if(!post&&state.separator&&pre.endsWith(state.separator)&&sha(pre.slice(0,-state.separator.length))===state.original)
  pre=pre.slice(0,-state.separator.length)
 return {pre,post}
}
// Keep non-managed text and original line endings byte-for-byte.
function plan(root,was,active){
 const path=join(root,'AGENTS.md'),existed=!!stat(path)
 const before=existed?text(path):''
 const {pre,post}=splitInstruction(before,was)
 const nl=before.includes('\r\n')?'\r\n':'\n'
 const separator=pre&&!pre.endsWith('\n')?nl:''
 const created=was?.active?was.created:!existed
 const after=active?pre+separator+entry.replaceAll('\n',nl)+nl+post:pre+post
 check(!active||!stat(join(root,'AGENTS.override.md')),'项目含 AGENTS.override.md，请先决定使用哪个入口。')
 check(!active||Buffer.byteLength(after)<=32768,'项目说明过大，无法可靠追加入口。')
 return {path,before:existed?before:null,after:!active&&created&&!after?null:after,
  meta:{created,separator,original:sha(pre),entry:sha(entry)}}
}
function replace(path,old,next,limit){
 const live=stat(path)?text(path,limit):null
 check(old===live,'文件已变化，请重新检查 '+basename(path))
 if(old===next)return
 if(next===null){fs.unlinkSync(path);return}
 const options={flag:'wx',flush:true,mode:stat(path)?.mode??0o600}
 if(old===null){fs.writeFileSync(path,next,options);return}
 const temp=path+'.'+uid()+'.tmp'
 fs.writeFileSync(temp,next,options)
 try{
  check(text(path,limit)===old,'替换前文件有变化。')
  fs.renameSync(temp,path)
 }finally{if(stat(temp))fs.unlinkSync(temp)}
}
function removePrograms(path,hashes){
 check(same(programHashes(path),hashes),'临时文件有变化，已保留。')
 for(const name of programs)fs.unlinkSync(join(path,name))
 fs.rmdirSync(path)
}

const machine=()=>sha(hostname())
const digest=value=>value===null?null:sha(value)
// During recovery keep the original read handle open until the SQLite transaction ends.
// Closing a separate handle to the same file can cancel process-wide POSIX locks.
function databaseHash(dir,held,copyTo){
 const file=join(dir,'work.sqlite')
 const info=stat(file)
 check(info?.isFile()&&info.nlink===1&&info.size>0,'工作库缺失或不是单一普通文件，停止恢复。')
 check(!['-wal','-shm','-journal'].some(s=>stat(file+s)),'工作库仍有事务文件。停止写入并保留完整目录，暂不恢复。')
 const h=createHash('sha256'),buf=Buffer.alloc(65536),fd=held??fs.openSync(file,'r')
 try{
  if(held!==undefined){
   const opened=fs.fstatSync(fd,{bigint:true}),live=fs.lstatSync(file,{bigint:true})
   check(opened.ino===live.ino&&opened.dev===live.dev&&opened.nlink===1n,'工作库文件已被替换，未继续恢复。')
  }
  let offset=0
  for(;;){
   const n=fs.readSync(fd,buf,0,buf.length,offset)
   if(!n)break
   const part=buf.subarray(0,n)
   h.update(part)
   if(copyTo!==undefined)fs.writeFileSync(copyTo,part)
   offset+=n
  }
 }finally{if(held===undefined)fs.closeSync(fd)}
 return h.digest('hex')
}
function copyDatabase(seed,dir,plannedAgents){
 const target=join(dir,'work.sqlite')
 check(databaseHash(seed.from)===seed.hash,'工作库已变化，请重新检查。')
 fs.copyFileSync(join(seed.from,'work.sqlite'),target,fs.constants.COPYFILE_EXCL)
 check(databaseHash(dir)===seed.hash&&databaseHash(seed.from)===seed.hash&&text(seed.lock)===seed.raw,'复制期间记录发生变化，请保留副本并重新检查。')
 fs.writeFileSync(join(dir,'board.html'),snapshot(dir,false,plannedAgents),{flag:'wx',flush:true})
}
function stagePrograms(stage,hashes){
 fs.mkdirSync(stage)
 for(const file of programs)fs.copyFileSync(join(source,'app',file),join(stage,file),fs.constants.COPYFILE_EXCL)
 check(same(programHashes(stage),hashes),'复制校验失败。')
}
function manifest(active,hashes,p){
 return JSON.stringify({format:'dragon-memory/v1',version,active,files:active?hashes:{},...p.meta},null,2)+'\n'
}
function unlock(lock,expected){
 check(text(lock)===expected,'维护记录已变化，未清除其他进程的维护锁。')
 fs.unlinkSync(lock)
}

function setup(op,root,seed){
 const dir=join(root,'.dragon-memory'),app=join(dir,'app')
 const meta=join(dir,'install.json'),board=join(dir,'board.html')
 const fresh=!stat(dir)
 check(!seed||fresh&&op==='install'&&!fs.readdirSync(root).length,'副本需要独立的空文件夹。')
 check(!fresh||op==='install','这里没有安装 Dragon Memory。请核对所选项目，首次使用请双击 Install.cmd。')
 check(fresh||stat(dir).isDirectory()&&stat(meta)?.isFile(),'检测到同名目录，未接管。')
 check(!stat(join(dir,'.setup-lock')),'正在维护或上次维护中断，先核对 .setup-lock 与安装目录。')
 let old=fresh?null:text(meta)
 const prev=old?JSON.parse(old):null
 check(fresh||prev?.format==='dragon-memory/v1'&&typeof prev.active==='boolean','目录标记不匹配。')
 check(!prev||text(join(dir,'.gitignore')).trim()==='*','请先核对本地数据的忽略规则。')
 if(prev?.active)check(same(programHashes(app),prev.files),'程序已被修改，未覆盖。请备份并核对。')
 else check(!stat(app),'发现未登记的程序文件。')
 if(prev&&!prev.active&&op==='uninstall'){console.log('已停用，记录仍保留。');return}
 check(op==='install'||prev?.active,'当前已停用。请双击 Install.cmd，选择原项目恢复使用。')
 const hashes=programHashes(join(source,'app'))
 const active=op!=='uninstall'
 const p=plan(root,prev,active)
 const inspect=op==='check'||(op==='install'&&prev?.active)
 if(inspect)check(prev.version===version&&same(hashes,prev.files)&&prev.entry===sha(entry),'版本不同。请用匹配的安装包检查，或双击新版的 Update.cmd 更新原项目。')
 const id=uid(),state=manifest(active,hashes,p)
 const ticket={format:'dragon-memory/lock-v2',id,pid:process.pid,host:machine(),op,version}
 let missingBoard=false,priorBoard=null
 if(!fresh&&active){
  const present=stat(board)
  // Check the live project as-is. A new board must reflect the instructions after setup.
  const expected=snapshot(dir,false,inspect&&present?undefined:p.after)
  if(present){
   const b=read(board,256*1024*1024).toString('utf8')
   check(b.replace(/\r\n/g,'\n').startsWith('<!doctype html>\n<!-- dragon-memory-board-v1 -->'),'存在其他来源的看板文件。')
   priorBoard=sha(b)
   if(inspect)check(b===expected,'看板与当前记录不一致。先备份需要保留的内容，再用同版 Update.cmd 重建看板。')
  }else{
   check(op!=='check','看板缺失，工作库可读取。请用同版 Install.cmd 选择原项目，重建看板。')
   missingBoard=true
  }
  if(prev.active&&(op==='update'||missingBoard&&op==='install')){
   ticket.change={from:sha(old),to:sha(state),oldApp:prev.files,app:hashes,
    rules:[digest(p.before),digest(p.after)],board:[priorBoard,sha(expected)],db:databaseHash(dir)}
  }
 }
 if(inspect&&!missingBoard){
  console.log('Dragon Memory '+version+' 已启用，入口和程序完整。数据库和看板一致。')
  console.log(board)
  return
 }
 if(fresh)fs.mkdirSync(dir,{mode:0o700})
 const lock=join(dir,'.setup-lock'),raw=JSON.stringify(ticket)
 fs.writeFileSync(lock,raw,{flag:'wx',flush:true})
 const backup=join(dir,'.previous-'+id),stage=join(dir,'.stage-'+id)
 let release=false,moved=false,placed=false,edited=false,saved=false,replacedBoard
 try{
  check((stat(meta)?text(meta):null)===old,'已有其他安装进程更新了项目。')
  if(ticket.change){
   check(databaseHash(dir)===ticket.change.db&&digest(stat(board)?read(board,256*1024*1024):null)===priorBoard,'准备期间工作库或看板发生变化，请重试。')
  }
  if(fresh){
   fs.writeFileSync(join(dir,'.gitignore'),"*\n",{flag:'wx'})
   if(seed)copyDatabase(seed,dir,p.after)
   else initializeWork(dir)
   // A denied AGENTS.md edit leaves a resumable, inactive empty installation.
   old=JSON.stringify({format:'dragon-memory/v1',version,active:false,files:{}})+'\n'
   replace(meta,null,old)
  }
  if(active)stagePrograms(stage,hashes)
  if(prev?.active){
   check(same(programHashes(app),prev.files),'程序在操作期间有变化。')
   fs.renameSync(app,backup);moved=true
  }
  if(active){fs.renameSync(stage,app);placed=true}
  if(!fresh&&active){
   const b=stat(board)?read(board,256*1024*1024).toString('utf8'):null
   const next=snapshot(dir,false,p.after)
   if(ticket.change)check(digest(b)===priorBoard&&sha(next)===ticket.change.board[1],'更新时记录或看板发生变化，请重试。')
   if(b!==next){
    const temp=board+'.'+uid()+'.tmp'
    fs.writeFileSync(temp,next,{flag:'wx',flush:true})
    try{
     check((stat(board)?read(board,256*1024*1024).toString('utf8'):null)===b,'看板已更新，请稍后重试。')
     fs.renameSync(temp,board)
     replacedBoard={before:b,after:next}
    }finally{if(stat(temp))fs.unlinkSync(temp)}
   }
  }
  replace(p.path,p.before,p.after);edited=true
  replace(meta,old,state);saved=true
  if(moved)removePrograms(backup,prev.files)
  release=true
  if(seed)return
  if(active){
   const result=fresh?'安装完成':op==='update'?'更新完成':prev.active?'已重建看板':'已恢复使用'
   console.log('Dragon Memory '+version+' '+result+'。')
   if(fresh)console.log('在这个项目开新会话。做完一件事后，告诉助手“记下进展、验证结果和下一步”。')
   else console.log('已有记录保留在原项目。')
  }else console.log('已卸载程序与接续说明。记录目录已保留，重新安装可恢复。')
  if(stat(board)?.isFile())console.log('离线看板\n'+board)
 }catch(e){
  if(!saved){
   if(placed)fs.renameSync(app,stage)
   if(moved)fs.renameSync(backup,app)
   if(edited)replace(p.path,p.after,p.before)
   if(replacedBoard)replace(board,replacedBoard.after,replacedBoard.before,256*1024*1024)
   if(placed)removePrograms(stage,hashes)
  }
  release=!saved
  throw e
 }finally{if(release)unlock(lock,raw)}
}

export {source,version,entry,uid,sha,stat,read,text,programHashes,same,plan,replace,machine,digest,databaseHash,stagePrograms,manifest,unlock,setup}
