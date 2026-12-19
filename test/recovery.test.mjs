import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync,spawn} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {fixture,sandbox,work,rev,dist} from './fixture.mjs'

const read=f=>fs.readFileSync(f,'utf8')
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const tree=root=>Object.fromEntries(fs.readdirSync(root,{recursive:true}).sort()
 .filter(f=>fs.lstatSync(join(root,f)).isFile()).map(f=>[f,hash(join(root,f))]))
const original='\ufeff# 本地约定\r\n项目说明保留末行'
function sample(t){
 const {root:base,dispose}=sandbox('项目 & 恢复')
 t.after(dispose)
 const root=join(base,'相册 #1'),prior=join(base,'上一版')
 fs.mkdirSync(root);fs.mkdirSync(prior)
 for(const f of ['setup.mjs','installer.mjs','recovery.mjs','entry.md','package.json','app'])
  fs.cpSync(join(dist,f),join(prior,f),{recursive:true})
 fs.writeFileSync(join(prior,'package.json'),'{"version":"0.0.0-fixture"}')
 fs.appendFileSync(join(prior,'app','board.html'),'\n<!-- old template -->\n')
 const entry=join(prior,'entry.md')
 fs.writeFileSync(entry,read(entry).replace('## Dragon Memory','## Old project'))
 const file=join(root,'AGENTS.md')
 fs.writeFileSync(file,original)
 const r=spawnSync(process.execPath,['--no-warnings',join(prior,'setup.mjs'),'install',root],{encoding:'utf8',windowsHide:true,timeout:30000})
 assert.equal(r.status,0,r.stderr)
 const a=fixture(root)
 const v=rev(a.cli('put album new',work))
 a.cli('put album '+v,{...work,done:'保留第二轮进度',ref:'AGENTS.md'},'fixture-C')
 a.cli('todo put next-step new',{title:'目录复测',source:'用户提出',why:'等用户选择目录',work:'album',status:'等待中',wait:'等样片',next:'核对文件名',accept:'正确导出'})
 const db=join(a.data,'work.sqlite')
 return {...a,file,db,before:hash(db),base,lock:join(a.data,'.setup-lock'),page:join(a.data,'board.html')}
}
// Faults are confined to one child running against a temporary project. There are no test switches in the installer.
const inject=`
 import fs from 'node:fs'
 import {basename} from 'node:path'
 import {pathToFileURL} from 'node:url'
 import {syncBuiltinESMExports} from 'node:module'
 const target=process.argv.pop(),rename=fs.renameSync,unlink=fs.unlinkSync
 function breakpoint(point){
  if(target===point)process.exit(73)
  if(target==='pause-'+point){
   fs.writeFileSync('ready','ok')
   const deadline=Date.now()+45000
   while(!fs.existsSync('release')&&Date.now()<deadline)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20)
  }
 }
 fs.renameSync=(from,to)=>{
  if(basename(to).startsWith('.previous-'))breakpoint('start')
  rename(from,to)
  if(basename(to).startsWith('.previous-'))breakpoint('moved')
  if(basename(to)==='app')breakpoint('placed')
  if(basename(to)==='board.html')breakpoint('board')
  if(basename(to)==='AGENTS.md')breakpoint('instructions')
  if(basename(to)==='install.json')breakpoint('metadata')
 }
 fs.unlinkSync=path=>{
  if(basename(path)==='.setup-lock')breakpoint('clean')
  unlink(path)
  if(basename(path)==='.setup-lock')breakpoint('unlocked')
 }
 syncBuiltinESMExports()
 await import(pathToFileURL(process.argv[1]).href)
`
function args(a,action,point){
 return ['--no-warnings','--input-type=module','-e',inject,join(dist,'setup.mjs'),action,a.root,point]
}
function stop(a,action,point){
 const r=spawnSync(process.execPath,args(a,action,point),{encoding:'utf8',cwd:a.base,windowsHide:true,timeout:30000})
 assert.equal(r.status,73,point+' '+r.stdout+r.stderr)
 assert.equal(hash(a.db),a.before)
}
function recoverInto(a,path,status=0){
 const r=spawnSync(process.execPath,['--no-warnings',join(dist,'setup.mjs'),'recover',a.root,path],{encoding:'utf8',windowsHide:true,timeout:30000})
 assert.equal(r.status,status,r.stdout+r.stderr)
 return r.stdout+r.stderr
}
async function paused(a,action,point,run){
 const ready=join(a.base,'ready'),release=join(a.base,'release')
 const child=spawn(process.execPath,args(a,action,'pause-'+point),{cwd:a.base,windowsHide:true})
 let out=''
 for(const stream of [child.stdout,child.stderr]){stream.setEncoding('utf8');stream.on('data',s=>out+=s)}
 const done=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve)})
 try{
  for(let i=0;i<600&&!fs.existsSync(ready)&&child.exitCode===null;i++)await sleep(30)
  assert.ok(fs.existsSync(ready),out)
  run()
 }finally{
  fs.writeFileSync(release,'ok')
  assert.equal(await done,0,out)
 }
}
function verify(a){
 assert.equal(fs.existsSync(a.lock),false)
 assert.equal(hash(a.db),a.before)
 assert.match(a.setup('check'),/看板一致/)
 assert.match(a.cli('history album'),/保留第二轮进度[\s\S]+已修复路径拆分/)
 assert.match(a.cli('todo show next-step'),/来源已变[\s\S]+等样片/)
 assert.ok(read(a.file).startsWith(original))
 const dirs=fs.readdirSync(a.data).filter(n=>n.startsWith('.recovery-'))
 assert.equal(dirs.length,1)
 assert.equal(hash(join(a.data,dirs[0],'work.sqlite')),a.before)
 const once=tree(a.root)
 assert.match(a.setup('recover'),/无需恢复/)
 assert.deepEqual(tree(a.root),once)
 a.setup('uninstall')
 assert.equal(read(a.file),original)
}
test('an update uses the final root instructions when rendering references',t=>{
 const a=sample(t)
 a.setup('update')
 assert.match(a.setup('check'),/看板一致/)
 assert.match(a.cli('show album'),/来源已变/)
 assert.equal(hash(a.db),a.before)
})
test('reinstall resolves a generated AGENTS.md heading without shadowing a nested file',t=>{
 const {root,dispose}=sandbox()
 t.after(dispose)
 const a=fixture(root),db=join(a.data,'work.sqlite')
 a.setup('install')
 fs.mkdirSync(join(root,'docs'))
 fs.writeFileSync(join(root,'docs','AGENTS.md'),'# 独立说明\n')
 a.cli('put root-doc new',{...work,ref:'AGENTS.md#Dragon Memory 项目交接'})
 a.cli('put nested-doc new',{...work,ref:'docs/AGENTS.md'})
 const before=hash(db)
 a.setup('uninstall')
 assert.equal(fs.existsSync(join(root,'AGENTS.md')),false)
 a.setup('install')
 assert.match(a.setup('check'),/看板一致/)
 assert.doesNotMatch(a.cli('list'),/来源已变|来源缺失/)
 assert.equal(hash(db),before)
})
for(const phase of ['start','moved','placed','board','instructions','metadata','clean']){
 test('recover an actual interrupted update at '+phase,t=>{
  const a=sample(t)
  stop(a,'update',phase)
  const before=tree(a.root)
  a.setup('check',/已退出.*工作库可读取[\s\S]*Recover.cmd/)
  assert.deepEqual(tree(a.root),before)
  assert.match(a.setup('recover'),/已完成中断/)
  verify(a)
 })
}
test('the pre-recovery copy matches a database spanning multiple read buffers',t=>{
 const a=sample(t)
 const db=new DatabaseSync(a.db)
 try{db.exec('PRAGMA page_size=16384; VACUUM')}finally{db.close()}
 assert.ok(fs.statSync(a.db).size>65536)
 a.before=hash(a.db)
 stop(a,'update','moved')
 a.setup('recover')
 verify(a)
})
test('interrupted recovery can resume and a lost success receipt does not duplicate changes',t=>{
 const a=sample(t)
 stop(a,'update','start')
 stop(a,'recover','moved')
 stop(a,'recover','board')
 stop(a,'recover','instructions')
 stop(a,'recover','metadata')
 stop(a,'recover','unlocked')
 verify(a)
})
test('a live updater cannot be taken over',async t=>{
 const a=sample(t)
 await paused(a,'update','moved',()=>{
  const before=tree(a.root)
  a.setup('check',/仍在运行/)
  a.setup('recover',/仍在运行/)
  a.setup('update',/维护状态/)
  assert.deepEqual(tree(a.root),before)
 })
 assert.equal(hash(a.db),a.before)
 a.setup('check')
})
test('two recoveries overlap but only one can replace files',async t=>{
 const a=sample(t)
 stop(a,'update','start')
 await paused(a,'recover','moved',()=>{
  const before=tree(a.root)
  a.setup('recover',/另一进程正在使用工作库/)
  assert.deepEqual(tree(a.root),before)
 })
 verify(a)
})
test('legacy locks offer a separate verified project without importing original files',t=>{
 const a=sample(t)
 fs.writeFileSync(a.lock,'1234567890abcdef')
 const dest=join(a.base,'恢复副本')
 fs.mkdirSync(dest)
 const nested=join(a.root,'nested')
 fs.mkdirSync(nested)
 const before=tree(a.root)
 a.setup('check',/旧版维护锁/)
 a.setup('recover',/空目录/)
 recoverInto(a,nested,1)
 recoverInto(a,a.root,1)
 assert.match(recoverInto(a,dest),/原项目及维护锁未更改/)
 const copy=fixture(dest)
 assert.equal(hash(join(copy.data,'work.sqlite')),a.before)
 assert.match(copy.setup('check'),/看板一致/)
 assert.match(copy.cli('show album'),/来源已变/)
 assert.match(copy.cli('history album'),/保留第二轮进度/)
 assert.match(copy.cli('todo show next-step'),/等样片/)
 assert.doesNotMatch(read(join(dest,'AGENTS.md')),/项目说明保留末行/)
 const copied=tree(dest)
 recoverInto(a,dest,1)
 assert.deepEqual(tree(dest),copied)
 assert.deepEqual(tree(a.root),before)
})
test('edited instructions, changed app, altered board and damaged store cannot be overwritten',t=>{
 const a=sample(t)
 stop(a,'update','instructions')
 for(const file of [a.file,join(a.data,'app','guide.md'),a.page,a.db]){
  const bytes=fs.readFileSync(file)
  if(file===a.db)fs.writeFileSync(file,'broken')
  else fs.appendFileSync(file,'保留手动修改')
  const before=tree(a.root)
  a.setup('recover',/空目录|工作库/)
  assert.deepEqual(tree(a.root),before)
  fs.writeFileSync(file,bytes)
 }
 fs.renameSync(a.db,a.db+'.missing')
 a.setup('recover',/工作库缺失/)
 assert.ok(!fs.existsSync(a.db))
 fs.renameSync(a.db+'.missing',a.db)
 a.setup('recover')
 verify(a)
})
test('a stopped update with a changed machine, release, transaction or backup is never forced',t=>{
 const a=sample(t)
 stop(a,'update','moved')
 const raw=read(a.lock),ticket=JSON.parse(raw)
 for(const overrides of [{host:'other'},{version:'0.0.0-other'}]){
  fs.writeFileSync(a.lock,JSON.stringify({...ticket,...overrides}))
  const before=tree(a.root)
  a.setup('recover',/空目录/)
  assert.deepEqual(tree(a.root),before)
 }
 fs.writeFileSync(a.lock,raw)
 const side=a.db+'-wal'
 fs.writeFileSync(side,'test')
 a.setup('recover',/事务文件/)
 fs.unlinkSync(side)
 stop(a,'recover','placed')
 const backup=join(a.data,'.recovery-'+ticket.id,'work.sqlite')
 assert.equal(hash(backup),a.before)
 const bytes=fs.readFileSync(backup)
 fs.writeFileSync(backup,'changed')
 const before=tree(a.root)
 a.setup('check',/副本不完整.*工作库可读取/)
 a.setup('recover',/空目录/)
 assert.deepEqual(tree(a.root),before)
 fs.writeFileSync(backup,bytes)
 a.setup('recover')
 verify(a)
})
test('Windows recovery destination and cancelled second picker preserve original project',{skip:process.platform!=='win32'},t=>{
 const a=sample(t)
 fs.writeFileSync(a.lock,'abcdef1234567890')
 const before=tree(a.root),dest=join(a.base,'仅记录 & 副本')
 fs.mkdirSync(dest)
 const stub=`
  import cp from 'node:child_process'
  import {syncBuiltinESMExports} from 'node:module'
  let picks=0
  cp.spawnSync=(cmd,args)=>{
   if(cmd!=='powershell.exe'||!args.at(-1).includes('FolderBrowserDialog'))throw Error('unexpected picker')
   if(++picks===2&&!args.at(-1).includes('空文件夹'))throw Error('destination not identified')
   return {status:0,stdout:picks===1?${JSON.stringify(a.root)}:''}
  }
  syncBuiltinESMExports()
  process.argv=[process.execPath,'setup.mjs','recover','']
  await import(${JSON.stringify(pathToFileURL(join(dist,'setup.mjs')).href)})
  if(picks!==2)throw Error('expected two selections')
 `
 const cancel=spawnSync(process.execPath,['--no-warnings','--input-type=module','-e',stub],{cwd:a.base,windowsHide:true,encoding:'utf8',timeout:30000})
 assert.equal(cancel.status,0,cancel.stderr)
 assert.match(cancel.stdout,/已取消/)
 assert.deepEqual(tree(a.root),before)
 const line='""'+join(dist,'Recover.cmd')+'" "'+a.root+'" "'+dest+'""'
 const r=spawnSync(process.env.ComSpec,['/d','/s','/c',line],{windowsVerbatimArguments:true,windowsHide:true,cwd:a.base,encoding:'utf8',timeout:30000})
 assert.equal(r.status,0,r.stdout+r.stderr)
 assert.match(r.stdout,/独立副本已通过检查/)
 assert.equal(hash(join(dest,'.dragon-memory','work.sqlite')),a.before)
 assert.deepEqual(tree(a.root),before)
})
