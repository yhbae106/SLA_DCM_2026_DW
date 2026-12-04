import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {buildSnapshot} from '../scripts/publish-months.mjs';
const asset=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const date='2026-11-12T15:23:46+09:00',dataKey='dcm-dashboard-v8-data';
const make=month=>({month,outlet:'Test outlet',manager:'Private test owner',businessNo:'A',businessName:'Customer',
 statuses:{'대웅제약':'O','대웅바이오':null,'한올바이오':null}});
const records=['2026-07','2026-10'].map(make),cells=records.map(r=>[r.month,r.outlet,r.manager,r.businessNo,r.businessName,'O']);
function prepare(remote,old,source){
 const store=new Map();if(old)store.set(dataKey,JSON.stringify(old));if(source)store.set('dcm-dashboard-source-v1',JSON.stringify({source}));
 const ctx={localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},DWBoot:{remote}};
 ctx.window=ctx;vm.createContext(ctx);
 vm.runInContext(buildSnapshot({updatedAt:date,rowCount:cells.length,rows:cells})+asset('published-data.js')+asset('data/base-data.js'),ctx);
 return {ctx,store};
}
const stale=[make('2026-07')],fresh=prepare(undefined,stale,'shared');
assert.deepEqual(Array.from(fresh.ctx.DCM_BASE_DATA,r=>r.month),['2026-07','2026-10']);
assert.ok(fresh.ctx.DCM_BASE_DATA.every(r=>r.manager===''));
assert.equal(fresh.ctx.DCM_CONFIG.managers.length,0);
assert.equal(fresh.ctx.DCDW.storage.getItem(dataKey),null);
assert.equal(fresh.store.get(dataKey),JSON.stringify(stale),'guest must preserve private drafts in prior storage');
assert.deepEqual(Array.from(fresh.ctx.DCDW.exportColumns([['번호','담당자'],['A','Private test owner']])[1]),['A']);
const remote={data:records,updatedAt:date},master=prepare(remote,stale,'shared');
assert.equal(master.ctx.DCDW.private,true);assert.equal(master.ctx.DCM_CONFIG.managerByOutlet['Test outlet'],'Private test owner');
assert.deepEqual(JSON.parse(master.ctx.DCDW.storage.getItem(dataKey)),records);
assert.deepEqual(JSON.parse(prepare(remote,stale,'excel').ctx.DCDW.storage.getItem(dataKey)),stale);
const legacy=prepare(remote,[{...stale[0],businessName:'Unposted edit'}]);
const merged=JSON.parse(legacy.ctx.DCDW.storage.getItem(dataKey));
assert.equal(merged[0].businessName,'Unposted edit');assert.equal(merged[1].month,'2026-10');assert.equal(legacy.ctx.DWBoot.markMerged,true);
assert.ok(!buildSnapshot({updatedAt:date,rowCount:cells.length,rows:cells}).includes('Private test owner'));
assert.throws(()=>buildSnapshot({updatedAt:date,rowCount:1,rows:[['2026-09','A','B','C','D','O',null,'X','extra']]}));
console.log('PASS public data, private caches, authenticated assignments, CSV and pending edits');
