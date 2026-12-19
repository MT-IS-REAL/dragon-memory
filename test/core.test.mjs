import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {fixture,sandbox,rev,work,dist} from './fixture.mjs'

function temp(t,name){
 const {root,dispose}=sandbox(name)
 t.after(dispose)
 return fixture(root)
}
const read=f=>fs.readFileSync(f,'utf8')
const write=(p,s)=>fs.writeFileSync(p,s,'utf8')
test('empty project, existing UTF-8 text, update, uninstall and restore',t=>{
 const {setup,cli,board,root,data}=temp(t)
 const file=join(root,'AGENTS.md'),original='\ufeff# 规范\r\n保留原来的最后一行'
 write(file,original)
 setup('install');setup('install')
 assert.match(cli('brief'),/暂无记录/)
 assert.match(cli('check'),/看板一致/)
 assert.equal(read(file).split('<!-- dragon-memory:begin v1 -->').length,2)
 assert.ok(read(file).startsWith(original))
 assert.equal(read(join(data,'.gitignore')).trim(),'*')
 cli('put pictures new',work)
 const ready=board()
 setup('update');setup('check')
 assert.equal(ready,board())
 setup('uninstall');setup('uninstall')
 assert.equal(read(file),original)
 assert.ok(!fs.existsSync(join(data,'app')))
 assert.equal(board(),ready)
 setup('install')
 assert.match(cli('brief'),/已修复路径拆分/)
 setup('check')
})
test('two independent sessions, project isolation, version conflicts and export',t=>{
 const a=temp(t),b=temp(t)
 a.setup('install');b.setup('install')
 const version=rev(a.cli('put export new',work))
 assert.equal(rev(a.cli('put export new',work)),version)
 assert.doesNotMatch(b.cli('brief'),/原图导出/)
 const first=a.cli('id'),second=a.cli('id',null,'fixture-B')
 assert.notEqual(first,second)
 const brief=a.cli('brief',null,'fixture-B')
 for(const s of [work.done,work.test,work.limit,work.next,first,version])assert.ok(brief.includes(s),s)
 a.cli('put export '+version,{...work,done:'复测完成',status:'已完成'},'fixture-B')
 a.cli('put export '+version,work,'fixture-A',/进展已变化/)
 assert.match(a.cli('history export'),/复测完成[\s\S]*已修复路径拆分/)
 assert.match(a.cli('find 路径拆分'),/旧记录命中/)
 assert.match(a.cli('session '+first),/原图导出/)
 assert.match(a.cli('sessions'),new RegExp(second))
 assert.doesNotMatch(a.cli('export'),/已修复路径拆分/)
 assert.match(a.cli('export'),/复测完成/)
 assert.doesNotMatch(a.board(),/fixture-|CODEX_THREAD_ID/)
 assert.match(a.cli('check'),/看板一致/)
})
test('first use and recovery distinguish an empty project, a missing board and a stale snapshot',t=>{
 const {root,data,board,setup,cli}=temp(t)
 const page=join(data,'board.html'),db=join(data,'work.sqlite'),file=join(root,'AGENTS.md')
 const welcome=setup('install')
 assert.match(welcome,/安装完成.*\s.*记下进展/)
 assert.doesNotMatch(welcome,/继续这个项目/)
 const empty=board(),rules=read(file)
 cli('put first new',work)
 const expected=board(),bytes=fs.readFileSync(db)
 fs.renameSync(page,page+'.copy')
 setup('check',/看板缺失.*Install.cmd/)
 assert.equal(fs.existsSync(page),false)
 assert.match(setup('install'),/已重建看板/)
 assert.equal(board(),expected)
 assert.equal(read(file),rules)
 assert.deepEqual(fs.readFileSync(db),bytes)
 write(page,empty)
 setup('install',/不一致.*Update.cmd/)
 assert.equal(board(),empty)
 setup('update')
 assert.equal(board(),expected)
 setup('check')
 assert.deepEqual(fs.readFileSync(db),bytes)
 assert.match(setup('uninstall'),/记录目录已保留/)
 assert.match(setup('install'),/已恢复使用/)
 assert.equal(board(),expected)
 assert.deepEqual(fs.readFileSync(db),bytes)
})
test('concurrent writes accept one winner and preserve both independent topics',async t=>{
 const {setup,cli,parallel}=temp(t)
 setup('install')
 const v=rev(cli('put build new',work))
 const pair=await Promise.all(['one','two'].map(s=>parallel('put build '+v,{...work,done:'尝试 '+s},s)))
 assert.deepEqual(pair.map(r=>r.code).sort(),[0,1])
 assert.match(pair.find(r=>r.code===1).out,/进展已变化/)
 const separate=await Promise.all(['one','two'].map(s=>parallel('put '+s+' new',{...work,title:s},s)))
 assert.ok(separate.every(r=>r.code===0))
 assert.match(cli('check'),/现行 3 项.*看板一致/)
})
test('maintenance starting during stdin or a write lock blocks a late handoff or task',t=>{
 // Insert the maintenance marker at a deterministic boundary in the installed CLI.
 for(const boundary of ['input','transaction']){
  const {root,data,setup,board}=temp(t)
  setup('install')
  const path=join(data,'work.sqlite'),bytes=fs.readFileSync(path),before=board()
  const preload=`
   import fs from 'node:fs'
   import {DatabaseSync} from 'node:sqlite'
   const read=fs.readSync,exec=DatabaseSync.prototype.exec
   const mark=()=>fs.writeFileSync('.dragon-memory/.setup-lock','fixture',{flag:'wx'})
   fs.readSync=function(fd,...args){
    const n=read.call(this,fd,...args)
    if('${boundary}'==='input'&&fd===0&&!n)mark()
    return n
   }
   DatabaseSync.prototype.exec=function(sql){
    const result=exec.call(this,sql)
    if('${boundary}'==='transaction'&&sql==='BEGIN IMMEDIATE')mark()
    return result
   }
  `
  const todo=boundary==='transaction'
  const r=spawnSync(process.execPath,['--no-warnings','--import','data:text/javascript,'+encodeURIComponent(preload),
   join(data,'app','work.mjs'),...(todo?['todo']:[]),'put','late','new'],{cwd:root,encoding:'utf8',
   input:JSON.stringify(todo?{title:'试验',source:'用户提出',why:'只做复现'}:work),windowsHide:true,timeout:15000})
  assert.equal(r.status,1,r.stdout+r.stderr)
  assert.match(r.stderr,/安装维护中/)
  assert.deepEqual(fs.readFileSync(path),bytes)
  assert.equal(board(),before)
 }
})
test('an unrelated completion does not hide an undated wait or make it actionable',t=>{
 const {setup,cli,board}=temp(t)
 setup('install')
 cli('put export new',{...work,status:'已暂停'})
 cli('todo put export-check new',{title:'分批验证导出',work:'export',source:'用户提出',
  status:'等待中',why:'在下一轮复测图片',wait:'用户确认样片已选好',accept:'原图数量不变',next:'检查图片列表'})
 cli('put credits new',{...work,title:'更正署名',status:'已完成',done:'页脚已修订'},'fixture-B')
 const before=board()
 const brief=cli('brief',null,'fixture-C'),next=cli('todo next',null,'fixture-C')
 assert.match(brief,/export-check 等待中.*分批验证导出/)
 assert.match(next,/暂无可直接推进/)
 assert.match(next,/export-check.*用户确认样片已选好/)
 assert.match(cli('todo show export-check'),/等待中/)
 assert.equal(board(),before)
})
test('manual session label, compact brief, boundaries and rejected sensitive fields',t=>{
 const {setup,cli,board}=temp(t)
 setup('install')
 assert.equal(cli('id',null,null),'未标记')
 assert.notEqual(cli('--session project-a id',null,null),cli('--session project-b id',null,null))
 const longest={...work,done:'进'.repeat(220),next:'后'.repeat(140),test:'验'.repeat(160),limit:'约'.repeat(140),title:'字'.repeat(38)}
 cli('put ab new',longest,null)
 cli('put abc new',{...longest,done:'进'.repeat(221)},null,/220/)
 cli('put x new',work,null,/2 至 40/)
 cli('put abc new',{...work,review:'2025-02-29'},null,/日期/)
 cli('put abc new',{...work,done:'token='+'dummy'},null,/凭据/)
 cli('put abc new',{...work,done:'C:\\path\\mock'},null,/路径/)
 cli('put abc new',{...work,done:'</script><span>'},null,/单行|一行/)
 cli('put abc new','{',null,/JSON/)
 cli('put abc new','x'.repeat(32769),null,/32 KiB/)
 const longkey='a'.repeat(40)
 cli('put '+longkey+' new',{...longest,review:'2028-02-29'},null)
 const brief=cli('brief')
 assert.ok(brief.length<=1024)
 assert.match(brief,/下一步/)
 assert.doesNotMatch(board(),/dummy|<span><\/script>/)
})
test('source digest detects changes, deleted headings and outside references',t=>{
 const {setup,cli,root}=temp(t)
 setup('install')
 const doc=join(root,'验收.md')
 write(doc,'# 结果\n通过\n# 其它\n未测试')
 const body={...work,ref:'验收.md#结果'}
 cli('put source new',body)
 cli('put other new',{...work,ref:'../验收.md'},null,/相对路径/)
 write(doc,'# 结果\n通过\n# 其它\n已测')
 assert.doesNotMatch(cli('brief'),/先核对|先查 show/)
 write(doc,'# 结果\n需要复测')
 assert.match(cli('brief'),/来源已变/)
 assert.doesNotMatch(cli('brief'),/复测含中文的路径/)
 cli('check',null,null,/待复查 1 项/)
 cli('board')
 assert.match(cli('check'),/待复查 1 项/)
 fs.unlinkSync(doc)
 assert.match(cli('show source'),/来源缺失/)
})
test('task states, source, proof, recheck, duplicate and deletion',t=>{
 const {setup,cli,board}=temp(t)
 setup('install')
 const w=rev(cli('put build new',work))
 const idea={source:'用户提出',title:'复测导出',why:'保证目录安全',work:'build'}
 let v=rev(cli('todo put verify new',idea))
 cli('todo put another new',idea,null,/同名未结/)
 assert.match(cli('todo next'),/暂无可直接推进/)
 cli('todo put verify '+v,{change:'直接结项',status:'已完成'},null,/进行中|推进/)
 const action={status:'进行中',basis:'用户同意复测',next:'对照原始图片',accept:'日期未变',change:'开始'}
 v=rev(cli('todo put verify '+v,action))
 assert.match(cli('todo next'),/对照原始图片/)
 const done=rev(cli('put build '+w,{...work,status:'已完成',test:'复测通过'}))
 assert.match(cli('todo next'),/关联工作已更新/)
 const complete={change:'核对结果',status:'已完成',proof:w,result:'通过'}
 cli('todo put verify '+v,complete,null,/验收版本/)
 v=rev(cli('todo put verify '+v,{...complete,proof:done}))
 assert.match(cli('todo history verify'),/已完成[\s\S]*进行中[\s\S]*想法/)
 cli('todo forget verify '+v)
 cli('forget build '+done)
 assert.doesNotMatch(board(),/复测导出|保证目录安全|保留中文目录/)
 assert.match(cli('check'),/现行 0 项.*需求 0 项/)
})
test('reject unrelated instructions, collisions and tampering without replacing user data',t=>{
 const {root,setup,data}=temp(t)
 const a=join(root,'AGENTS.md')
 write(a,'使用 dragon-memory/work.mjs 管理项目。')
 setup('install',/已有项目记忆/)
 assert.ok(!fs.existsSync(data))
 write(a,'# 项目\n')
 fs.mkdirSync(data)
 setup('install',/同名目录/)
 fs.rmdirSync(data)
 setup('install')
 const intact=read(a)
 write(a,intact.replace('接续工作','临时编辑'))
 setup('uninstall',/已被编辑/)
 assert.ok(read(a).includes('临时编辑'))
 write(a,intact+'项目附加指引\n')
 const app=join(data,'app','work.mjs'),code=read(app)
 write(app,code+'\n// local edits')
 setup('update',/已被修改/)
 assert.ok(read(app).includes('local edits'))
 write(app,code)
 setup('uninstall')
 assert.equal(read(a),'# 项目\n项目附加指引\n')
})
test('lost database is never created over a snapshot, a failed render keeps the write',t=>{
 const {setup,cli,data,board}=temp(t)
 setup('install')
 const page=join(data,'board.html'),db=join(data,'work.sqlite')
 const initial=board()
 write(page,'other data')
 cli('put build new',work,null,/工作库已保存/)
 assert.equal(board(),'other data')
 assert.match(cli('brief'),/原图导出/)
 write(page,initial);cli('board')
 assert.match(board(),/原图导出/)
 fs.renameSync(db,db+'.old')
 cli('brief',null,null,/工作库缺失/)
 cli('put fresh new',work,null,/工作库缺失/)
 setup('update',/工作库缺失/)
 assert.ok(!fs.existsSync(db))
 setup('uninstall')
 assert.match(board(),/原图导出/)
})
test('special characters in project names, offline demo and packaged app',t=>{
 const {setup,board,cli,root}=temp(t,'图集 $& 龙')
 setup('install')
 cli('put titles new',{...work,title:'R&D $& 标题'})
 assert.doesNotMatch(board(),/<!--CONTEXT-->|<!--TODO_DATA-->|<!--WORK_DATA-->/)
 const doc=source=>JSON.parse(source.match(/<script id="context" type="application\/json">([^<]*)/)[1])
 assert.equal(doc(board()).project,'图集 $& 龙')
 const html=read(join(dist,'Demo.html'))
 assert.equal(doc(html).demo,true)
 assert.doesNotMatch(html,/<script[^>]*\bsrc=|[A-Z]:[\\/]|fixture-A|fixture-B/)
 setup('uninstall')
 assert.ok(!fs.existsSync(join(root,'AGENTS.md')))
})
test('upgrade from a different template retains data and project edits',t=>{
 const release=temp(t,'发布样例'),project=temp(t,'测试项目')
 const stage=join(release.root,'next')
 fs.mkdirSync(stage)
 fs.cpSync(join(dist,'app'),join(stage,'app'),{recursive:true})
 for(const f of ['entry.md','package.json','setup.mjs','installer.mjs','recovery.mjs'])fs.copyFileSync(join(dist,f),join(stage,f))
 const page=join(stage,'app','board.html'),entry=join(stage,'entry.md')
 write(page,read(page).replace('本地快照','新版快照'))
 write(entry,read(entry).replace('## Dragon Memory','## Updated Dragon Memory'))
 const a=join(project.root,'AGENTS.md')
 project.setup('install')
 project.cli('put export new',work)
 write(a,read(a)+'用户追加说明\n')
 const run=op=>{
  const r=spawnSync(process.execPath,['--no-warnings',join(stage,'setup.mjs'),op,project.root],{encoding:'utf8',windowsHide:true,timeout:10000})
  assert.equal(r.status,0,r.stderr)
 }
 run('update');run('check')
 project.setup('check',/版本不同.*Update.cmd/)
 project.setup('install',/版本不同.*Update.cmd/)
 assert.match(read(a),/Updated Dragon Memory/)
 assert.match(project.board(),/新版快照/)
 assert.match(project.cli('brief'),/保留原始文件/)
 run('uninstall')
 assert.equal(read(a),'用户追加说明\n')
})
test('an interrupted setup cannot report a healthy project or write through the lock',t=>{
 const {data,setup,cli}=temp(t)
 setup('install')
 const lock=join(data,'.setup-lock')
 write(lock,'fixture')
 setup('check',/维护/)
 cli('put build new',work,null,/维护中/)
 fs.unlinkSync(lock)
 assert.match(cli('brief'),/暂无记录/)
 write(join(data,'.gitignore'),'')
 cli('put build new',work,null,/忽略规则/)
})
test('Windows launchers support spaced non-ASCII paths and a full round trip',{skip:process.platform!=='win32'},t=>{
 const {root,cli}=temp(t)
 for(const action of ['Install','Check','Update','Recover','Uninstall']){
  const r=spawnSync('cmd.exe',['/d','/s','/c','""'+join(dist,action+'.cmd')+'" "'+root+'""'],{windowsVerbatimArguments:true,windowsHide:true,timeout:14000,encoding:'utf8',cwd:dist})
  assert.equal(r.status,0,r.stdout+r.stderr)
  if(action==='Install')assert.match(cli('brief'),/暂无记录/)
 }
 assert.ok(!fs.existsSync(join(root,'AGENTS.md')))
})
test('Windows launchers without a runtime explain the next step and leave the project alone',{skip:process.platform!=='win32'},t=>{
 const {root}=temp(t)
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!['PATH','USERPROFILE'].includes(k.toUpperCase())))
 env.PATH=join(process.env.SystemRoot,'System32')
 env.USERPROFILE=root
 for(const action of ['Install','Check','Update','Recover','Uninstall']){
  const r=spawnSync(process.env.ComSpec,['/d','/s','/c','""'+join(dist,action+'.cmd')+'" "'+root+'""'],
   {env,windowsVerbatimArguments:true,windowsHide:true,timeout:14000,encoding:'utf8',cwd:root})
  assert.equal(r.status,1)
  assert.equal(r.stderr,'')
  assert.equal(r.stdout.trim(),read(join(dist,'Node.txt')).trim())
  assert.match(r.stdout,/Node\.js 24[\s\S]+01-开始使用\.html/)
  assert.deepEqual(fs.readdirSync(root),[])
 }
})
test('Windows picker boundary with simulated choice, cancellation and failure',{skip:process.platform!=='win32'},t=>{
 const {root,data,setup}=temp(t)
 // Stub only the return from the native dialog. No UI or shell is launched.
 const enter=(action,choice,status=0)=>{
  const stub=`
   import cp from 'node:child_process'
   import {syncBuiltinESMExports} from 'node:module'
   cp.spawnSync=(cmd,args)=>{
    if(cmd!=='powershell.exe'||!args.at(-1).includes('FolderBrowserDialog'))throw Error('unexpected picker')
    return ${JSON.stringify({status,stdout:choice})}
   }
   syncBuiltinESMExports()
   process.argv=[process.execPath,'setup.mjs',${JSON.stringify(action)},'']
   await import(${JSON.stringify(pathToFileURL(join(dist,'setup.mjs')).href)})
  `
  const r=spawnSync(process.execPath,['--no-warnings','--input-type=module','-e',stub],{cwd:root,encoding:'utf8',windowsHide:true,timeout:10000})
  assert.equal(r.status,status,r.stdout+r.stderr)
  return r.stdout+r.stderr
 }
 assert.match(enter('install',''),/已取消/)
 assert.match(enter('install','',1),/拖到/)
 assert.deepEqual(fs.readdirSync(root),[])
 assert.match(enter('install',root),/安装完成/)
 assert.match(enter('check',root),/看板一致/)
 const before=read(join(data,'install.json'))
 for(const action of ['check','update','recover','uninstall'])assert.match(enter(action,''),/已取消/)
 assert.equal(read(join(data,'install.json')),before)
 assert.match(enter('update',root),/更新完成/)
 assert.match(enter('uninstall',root),/已卸载/)
 setup('install');setup('check')
})
