import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
const read=file=>readFileSync(file,'utf8')
const encode=(file,type)=>'data:'+type+';base64,'+readFileSync(file).toString('base64')
// Every module uses named exports. Keep an offline build without network or file imports.
const source=['world','map','units','app'].map(module=>read('src/'+module+'.mjs')
  .replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')
const assets={}
const css=read('src/ui.css')
  .replace(/url\('\.\.\/assets\/(\w+)\.webp'\)/g,(_,name)=>{
    assets[name]=encode('assets/'+name+'.webp','image/webp')
    return 'var(--img-'+name+')'
  })
  .replace('../assets/brush.woff',()=>encode('assets/brush.woff','font/woff'))
const js=source.replace(/'assets\/(\w+)\.webp'/g,(_,name)=>{
  if(!assets[name])throw new Error('Missing '+name)
  return 'pack.'+name
})
const init=`const pack=${JSON.stringify(assets)}
for(const [name,data] of Object.entries(pack)){
  document.documentElement.style.setProperty('--img-'+name,'url("'+data+'")')
}`
const html=read('index.html')
  .replace('<link rel="stylesheet" href="src/ui.css">',()=>'<style>'+css+'</style>')
  .replace('<script type="module" src="src/app.mjs"></script>',()=>'<script>\n"use strict"\n;(()=>{\n'+init+'\n'+js+'\n})()\n</script>')
  .replace('</body>',()=>'<!--\n'+read('assets/OFL.txt')+'\n-->\n</body>')
mkdirSync('dist',{recursive:true})
writeFileSync('dist/shanhe.html',html)
console.log('离线版已生成 '+(Buffer.byteLength(html)/1024/1024).toFixed(2)+' MiB')
