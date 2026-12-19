// Build a standalone sample using only fictional records in a new temporary project.
import {join} from 'node:path'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {fixture,sandbox,dist,rev} from './fixture.mjs'
import {snapshot} from '../app/work.mjs'

const {root,dispose}=sandbox('拾光相册')
try{
 const {setup,data,cli}=fixture(root)
 setup('install')
 const build={title:'批量导出原图',goal:'从相册一次导出选中照片，保留拍摄日期。',status:'进行中',done:'复现了导出中断，文件名里有空格时只能保存第一张。',test:'单张照片导出成功，批量导出未通过。',limit:'原图只读，导出到新目录。',next:'核对生成文件名的逻辑。'}
 const first=rev(cli('put export-images new',build))
 cli('put preview new',{title:'手机端的照片预览',status:'待确认',goal:'让小屏幕也能快速浏览相册。',done:'完成两种草图。单列能看清细节，双列更容易找到想看的照片。',test:'已检查两种手机宽度，等你选择。',next:'默认用单列大图，还是双列缩略图？'})
 cli('put duplicates new',{title:'重复照片提示',status:'已完成',goal:'导入前识别重复照片。',done:'导入前会列出重复的照片，原图不会被删除。',test:'三组重复照片被正确标记，同名不同照片未被误判。',next:'暂时没有后续工作。'},'fixture-B')
 cli('put export-images '+first,{...build,done:'修复了文件名包含空格时的导出中断，已成功导出 30 张照片。',test:'英文目录和带空格的路径均已通过。中文路径还没有验证。',next:'选一组带中文文件名的照片，检查导出后的拍摄日期。'},'fixture-B')
 cli('todo put verify-export new',{title:'复测中文文件名与拍摄日期',source:'用户提出',why:'避免导出后相册的时间顺序错乱。',basis:'完成原图批量导出。',status:'进行中',work:'export-images',priority:'高',accept:'文件数量和拍摄日期都与原相册一致。',next:'对照导出前后的照片信息。'},'fixture-B')
 cli('todo put gallery new',{title:'选定手机预览布局',source:'用户提出',why:'确定首次打开相册的浏览方式。',work:'preview',status:'待确认',wait:'单列大图或双列缩略图？'})
 cli('todo put favorites new',{title:'按拍摄地点生成旅行相册',source:'助手建议',why:'出行结束后，可以更快整理照片。'})
 // Fixture-only timestamps and identifiers keep the packaged example reproducible.
 const db=new DatabaseSync(join(data,'work.sqlite'))
 try{
  const refs=new Map()
  for(const table of ['changes','todos']){
   const rows=db.prepare('SELECT n,rev,body FROM '+table+' ORDER BY n').all()
   for(const {n,rev,body} of rows){
    const value=JSON.parse(body)
    if(value.linkRev)value.linkRev=refs.get(value.linkRev)
    const r=(table==='changes'?'da':'db')+String(n).padStart(10,'0')
    refs.set(rev,r)
    const date='2026-11-08 '+(table==='changes'?['09:18','09:42','10:07','10:24'][n-1]:['10:30','10:33','10:38'][n-1])+':00'
    db.prepare('UPDATE '+table+' SET rev=?,logged=?,body=? WHERE n=?').run(r,date,JSON.stringify(value),n)
   }
  }
 }finally{db.close()}
 const out=join(dist,'Demo.html')
 const html=snapshot(data,true)
 if(fs.existsSync(out)&&(!fs.lstatSync(out).isFile()||!fs.readFileSync(out,'utf8').includes('"demo":true')))throw Error('目标已被占用。')
 fs.writeFileSync(out,html)
 console.log('Demo.html · 离线示例，2 个会话，3 项工作，3 项需求。')
}finally{dispose()}
