import fs from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync,spawn} from 'node:child_process'
import assert from 'node:assert/strict'

export const dist=resolve(import.meta.dirname,'..')
export function sandbox(name='项目 甲 & 乙'){
 const scratch=fs.mkdtempDisposableSync(join(fs.realpathSync(tmpdir()),'dm-local-'))
 try{
  const root=join(scratch.path,name)
  fs.mkdirSync(root)
  return {root,dispose:()=>scratch.remove()}
 }catch(e){scratch.remove();throw e}
}
export const work={title:'原图导出',goal:'保留中文目录结构',status:'进行中',done:'已修复路径拆分',test:'带空格的英文目录通过，中文尚未测',limit:'保留原始文件',next:'复测含中文的路径'}
export const rev=s=>s.match(/@([a-f0-9]{12})/)[1]
export function fixture(root){
 const data=join(root,'.dragon-memory'),file=join(data,'app','work.mjs')
 function options(sid,input){
  const env={...process.env}
  delete env.CODEX_THREAD_ID
  delete env.DRAGON_WORK_SESSION
  if(sid)env.CODEX_THREAD_ID=sid
  return {cwd:root,windowsHide:true,encoding:'utf8',timeout:15000,env,
   input:typeof input==='string'?input:input===undefined?'':JSON.stringify(input)}
 }
 function run(args,sid,body,error){
  const r=spawnSync(process.execPath,['--no-warnings',...args],options(sid,body))
  if(r.error)throw r.error
  const message=r.stdout.trim()+'\n'+r.stderr.trim()
  assert.equal(r.status,error?1:0,args.join(' ')+' '+message)
  if(error instanceof RegExp)assert.match(message,error)
  return message.trim()
 }
 const setup=(op,error)=>run([join(dist,'setup.mjs'),op,root],null,undefined,error)
 const cli=(cmd,input,sid='fixture-A',error)=>run([file,...cmd.split(' ')],sid,input,error)
 const parallel=(cmd,body,sid)=>new Promise((resolve,reject)=>{
  const settings=options(sid,body),child=spawn(process.execPath,['--no-warnings',file,...cmd.split(' ')],settings)
  let out=''
  for(const stream of [child.stdout,child.stderr]){stream.setEncoding('utf8');stream.on('data',chunk=>out+=chunk)}
  child.on('error',reject);child.on('close',code=>resolve({code,out}))
  child.stdin.end(settings.input)
 })
 return {root,data,setup,cli,parallel,board:()=>fs.readFileSync(join(data,'board.html'),'utf8')}
}
