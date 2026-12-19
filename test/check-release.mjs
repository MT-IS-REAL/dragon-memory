// Inspect an untouched source tree or extracted release. No dependencies or network.
import fs from 'node:fs'
import {join,resolve,posix} from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

const root=resolve(import.meta.dirname,'..')
const text=name=>fs.readFileSync(join(root,name),'utf8').replaceAll('\r\n','\n')
const actual=[]
function visit(dir=''){
 for(const item of fs.readdirSync(join(root,dir),{withFileTypes:true})){
  if(!dir&&item.name==='.git')continue
  const path=posix.join(dir,item.name)
  assert.ok(!item.isSymbolicLink(),'Release files cannot be links')
  if(item.isDirectory())visit(path)
  else{
   assert.ok(item.isFile(),'Unexpected file type')
   actual.push(path)
  }
 }
}
visit()
const {bundle,sourceOnly}=JSON.parse(text('release-files.json'))
const all=[...bundle,...sourceOnly]
assert.equal(new Set(all.map(name=>name.toLowerCase())).size,all.length,'Duplicate release path')
const mode=process.argv.slice(2)
assert.ok(!mode.length||mode.length===1&&['--source','--bundle'].includes(mode[0]))
const source=mode.length?mode[0]==='--source':sourceOnly.some(name=>actual.includes(name))
const expected=source?all:bundle
assert.ok(actual.length===expected.length&&expected.every(name=>actual.includes(name)),
 'File list mismatch. Use a fresh extraction or check release-files.json for missing or extra files.')
for(const name of actual){
 assert.doesNotMatch(name,/(?:^|\/)(?:\.env(?:\.|$)|\.dragon-memory\/|AGENTS\.md$)|\.(?:sqlite.*|db|pem|key|bak|log|zip|tmp)$/i)
 if(name.endsWith('.png'))continue
 const data=text(name)
 assert.doesNotMatch(data,/\x00|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk-proj-)[\w-]{20,}|[a-z]:[\\/]Users[\\/][^\\/\s]+[\\/]|\/home\/[^/\s]+\//i,'Review '+name)
}
const pkg=JSON.parse(text('package.json'))
assert.equal(pkg.name,'dragon-memory')
assert.match(pkg.version,/^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/)
assert.equal(pkg.license,'MIT')
assert.equal(pkg.private,true,'Direct distribution only')
assert.ok(!pkg.dependencies&&!pkg.optionalDependencies,'Review runtime dependencies')
const license=text('LICENSE').trim()
assert.match(license,/^MIT License\n\nCopyright \(c\) 2026 Dragon Memory contributors\n/)
assert.ok(license.endsWith('SOFTWARE.')&&license.includes('The above copyright notice'))
for(const name of ['app/work.mjs','app/board.html','Demo.html'])assert.ok(text(name).includes(license),name+' lacks MIT notice')
for(const name of ['README.md','README.en.md','CHANGELOG.md'])assert.ok(text(name).includes(pkg.version),'Update '+name)
for(const name of pkg.contributors)assert.ok(text('CREDITS.md').includes(name))
for(const name of bundle.filter(file=>file.endsWith('.md'))){
 for(const [,ref] of text(name).matchAll(/\]\(([^)]+)\)/g)){
  if(/^https:\/\//.test(ref))continue
  const [file,anchor]=ref.split('#')
  const path=file?posix.join(posix.dirname(name),decodeURIComponent(file)):name
  assert.ok(bundle.includes(path),'Broken link in '+name+' to '+path)
  if(anchor){
   const headings=[...text(path).matchAll(/^#+ (.+)$/gm)].map(m=>m[1].trim().toLowerCase().replaceAll(' ','-'))
   assert.ok(headings.includes(decodeURIComponent(anchor)),'Missing heading '+ref)
  }
 }
}
for(const action of ['Install','Update','Recover','Check','Uninstall']){
 const cmd=text(action+'.cmd')
 assert.ok(cmd.includes('"%~dp0setup.mjs" '+action.toLowerCase()+' "%~1"'),action)
}
for(const name of ['01-开始使用.html','Demo.html']){
 const html=text(name)
 assert.ok(html.slice(0,1000).includes('<meta charset="utf-8">'))
 assert.doesNotMatch(html,/<(?:script|img|iframe|link)\b[^>]*(?:src|href)\s*=\s*["'](?:https?:)?\/\//i)
}
assert.ok(text('Demo.html').includes('"project":"拾光相册","demo":true'))
assert.ok(!text('Demo.html').includes('<!--WORK_DATA-->'))
const screenshot=fs.readFileSync(join(root,'docs/board.png'))
// Replace this digest only after reviewing the new screenshot for project data.
assert.equal(createHash('sha256').update(screenshot).digest('hex'),'cd3a851936eceaadeeab58c1f3545c96426f42632f25dc6d38d922d73389de75')
console.log('PASS',pkg.name,pkg.version,source?'source':'bundle',actual.length,'files · license, links, launchers and fictional demo')
