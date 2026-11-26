import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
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
await fs.writeFile(path.join(out,'dashboard-shell.json'),JSON.stringify(shell));
const start='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="dcm-sync-endpoint" content="'+endpoint+'"><meta name="dcm-snapshot" content="'+revision+'"><title>종합도매 SLA 평가 DCM 연동 현황</title><link rel="manifest" href="manifest.webmanifest"><script defer src="entry.js?v=20261127"></script></head><body><p id="startup" role="status">월별 거래처 자료를 불러오는 중입니다.</p><button type="button" id="retry" hidden onclick="location.reload()">다시 불러오기</button></body></html>';
await fs.writeFile(path.join(out,'index.html'),start);
console.log('Pages runtime files:',files.size+2);
