// No program in the chosen project is loaded or executed.
import {basename,resolve,parse,relative,isAbsolute,sep,join} from 'node:path'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {requireThat as check} from './app/evidence.mjs'
import {source,stat,setup} from './installer.mjs'
import {handleLock} from './recovery.mjs'

function project(path,op){
 if(!path&&process.platform==='win32'){
  const action={install:'安装或恢复',update:'更新',check:'检查',uninstall:'卸载',recover:'检查并恢复',destination:'选择副本位置'}[op]
  const prompt=op==='destination'?'请选择项目外的空文件夹，只保存交接和待办副本。':'请选择你在助手里打开的项目文件夹，别选解压包。'
  const pick=spawnSync('powershell.exe',['-NoProfile','-STA','-Command',
   "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Windows.Forms; $p=New-Object System.Windows.Forms.FolderBrowserDialog; $p.Description='Dragon Memory · "+action+"。"+prompt+"'; $p.ShowNewFolderButton="+(op==='destination'?'$true':'$false')+"; if ($p.ShowDialog() -eq 'OK') { [Console]::Write($p.SelectedPath) }; $p.Dispose()"
  ],{encoding:'utf8',windowsHide:true})
  check(pick.status===0,'未能打开选目录窗口。请把项目文件夹拖到对应的 .cmd 文件上。')
  if(!pick.stdout){console.log('已取消，未更改项目。');return}
  path=pick.stdout
 }
 check(path&&!/^[/\\]{2}/.test(path),'请选择已存在的本地项目目录。')
 const p=resolve(path)
 check(stat(p)?.isDirectory()&&relative(fs.realpathSync(p),p)===''&&p!==parse(p).root,'请选择真实目录，不能是链接、别名或磁盘根目录。')
 const rel=relative(source,p)
 check((isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))&&basename(p)!=='.dragon-memory','请选择要使用插件的项目，不能直接安装在程序包里。')
 return p
}

function run([op,path,destination,...rest]){
 check(['install','update','uninstall','check','recover'].includes(op)&&!rest.length&&
  (destination===undefined||op==='recover'&&path&&destination),
  '用法  node --no-warnings setup.mjs install|update|uninstall|check|recover "项目目录" [空的副本目录]')
 const root=project(path,op)
 if(!root)return
 const dir=join(root,'.dragon-memory')
 if(stat(dir)?.isDirectory()&&stat(join(dir,'.setup-lock'))){
  check(op==='recover'||op==='check','项目处于维护状态。请先用新版 Check.cmd 检查，保留维护锁和所有项目文件。')
  return handleLock(op,root,()=>{
   if(!destination&&path)return
   return project(destination,'destination')??null
  },!!destination)
 }
 if(op==='recover'){
  check(!destination,'没有需要恢复的维护锁，未生成副本。')
  setup('check',root)
  console.log('当前项目无需恢复。')
 }else setup(op,root)
}
try{run(process.argv.slice(2))}
catch(e){
 console.error(e instanceof SyntaxError?'配置无法解析，请先核对安装标记和维护记录。':e.message)
 process.exitCode=1
}
