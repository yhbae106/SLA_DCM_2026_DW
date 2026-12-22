import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url)),out=path.join(root,'dist');
const read=name=>fs.readFile(path.join(root,name),'utf8');
const shell=await read('index.html'),cfg=await read('action-sync-config.js');
const endpoint=cfg.match(/endpoint:'(https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec)'/)?.[1];
if(!endpoint)throw Error('Dashboard endpoint missing');
const data={window:{}};vm.runInNewContext(await read('data/published-trading-months.js'),data);
const revision=String(Date.parse(data.window.DCM_PUBLISHED.updatedAt));
const files=new Set(['entry.js','master-data-sync.js','service-worker.js','app-icon-192.png','app-icon-512.png','app-icon-180.png','app-icon.svg']);
for(const [,ref] of shell.matchAll(/(?:src|href)="([^"]+)"/g)){
 const filename=ref.split('?')[0];if(filename&&!filename.startsWith('#')&&!filename.includes(':'))files.add(filename);
}
await fs.mkdir(out,{recursive:true});
for(const file of files){
 if(file.includes('..')||path.isAbsolute(file))throw Error('Unexpected runtime path');
 await fs.mkdir(path.dirname(path.join(out,file)),{recursive:true});await fs.copyFile(path.join(root,file),path.join(out,file));
}

// Preserve script order. Keep the published dataset independently versioned for refresh links.
async function bundle(pattern,file,tag){
 const parts=[...shell.matchAll(pattern)].map(m=>m[1]);
 if(!parts.length||parts.some(p=>!files.has(p)))throw Error('Unknown runtime asset in '+file);
 const content=(await Promise.all(parts.map(read))).join(file.endsWith('.js')?'\n;\n':'\n');
 if(file.endsWith('.js'))new vm.Script(content,{filename:file});
 await fs.writeFile(path.join(out,file),content);
 const version=createHash('sha256').update(content).digest('hex').slice(0,12);
 const ref=file+'?v='+version;
 let first=true;
 return {ref,rewrite:html=>html.replace(pattern,()=>{if(!first)return '';first=false;return tag(ref);})};
}
const styles=await bundle(/<link rel="stylesheet" href="([\w-]+\.css)\?[^"]+">/g,'dashboard.css',ref=>'<link rel="stylesheet" href="'+ref+'">');
const scripts=await bundle(/<script(?: data-master-sync="1")? src="((?!data\/published-trading-months)[\w/-]+\.js)\?[^"]+"><\/script>/g,'dashboard.js',ref=>'<script src="'+ref+'"></script>');
const runtime=styles.rewrite(scripts.rewrite(shell)).replace(
 '<script src="'+scripts.ref+'">',
 '<div role="alert" id="assetError" hidden>화면을 불러오지 못했습니다. <button onclick="location.reload()">새로고침</button></div>'+
 '<script src="'+scripts.ref+'" onerror="document.getElementById(\'assetError\').hidden=false">'
);
if(!runtime.includes('data/published-trading-months.js?')||runtime.indexOf('data/published-trading-months.js?')>runtime.indexOf(scripts.ref))throw Error('Snapshot must load before dashboard');
const template=JSON.stringify(runtime);
await fs.writeFile(path.join(out,'dashboard-shell.json'),template); // cached entry pages
const bootVersion=createHash('sha256').update(await read('entry.js')).digest('hex').slice(0,12);
const start=`<!doctype html><html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="dcm-sync-endpoint" content="${endpoint}"><meta name="dcm-snapshot" content="${revision}">
<title>종합도매 SLA 평가 DCM 연동 현황</title>
<link rel="preload" href="${styles.ref}" as="style">
<link rel="preload" href="${scripts.ref}" as="script">
<script defer src="entry.js?v=${bootVersion}"></script>
<style>body{margin:0;background:#f4f6fa;color:#254368;color-scheme:light;font:15px system-ui}main{padding:12vh 8vw}b{font-size:23px}button{padding:10px 14px}</style>
</head><body>
<main><b>DCM 연동 현황</b><p id="startup" role="status">월별 거래처 자료를 불러오는 중입니다.</p><button type="button" id="retry" hidden onclick="location.reload()">다시 불러오기</button></main>
<script id="shell" type="application/json">${template.replaceAll('<','\\u003c')}</script></body></html>`;
await fs.writeFile(path.join(out,'index.html'),start);
console.log('Pages runtime files:',files.size+4);
