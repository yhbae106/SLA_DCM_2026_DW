(()=>{
 'use strict';
 const pub=window.DCMPublished, snapshot=window.DCM_PUBLISHED, shared=window.DWBoot?.remote;
 const publicRows=pub.decode(snapshot);
 const privateMode=!!shared;
 const rows=privateMode?shared.data:publicRows;
 const raw=window.localStorage, memory=new Map();
 const dataKey='dcm-dashboard-v8-data', metaKey='dcm-dashboard-source-v1';
 let fallbackRows=null;
 const isDraftKey=key=>key==='dcm-action-master-pending-v1'||key==='dcm-action-sync-editor'||key.startsWith('dcm-srm-draft::staff:');
 const storage={
  getItem(key){
   if(privateMode)return key===dataKey&&fallbackRows!==null?fallbackRows:raw.getItem(key);
   if(key===dataKey||key===metaKey)return null;
   if(isDraftKey(key))return window.sessionStorage.getItem('dcm-staff-session:'+key);
   return memory.get(key)??null;
  },
  setItem(key,value){
   if(privateMode){raw.setItem(key,String(value));if(key===dataKey)fallbackRows=null;}
   else if(isDraftKey(key))window.sessionStorage.setItem('dcm-staff-session:'+key,String(value));
   else if(key!==dataKey&&key!==metaKey)memory.set(key,String(value));
  },
  removeItem(key){if(privateMode)raw.removeItem(key);else if(isDraftKey(key))window.sessionStorage.removeItem('dcm-staff-session:'+key);else memory.delete(key);}
 };
 const managerByOutlet=Object.create(null),lastMonth=new Map();
 if(privateMode)for(const r of rows){
  if(r.manager&&(!lastMonth.has(r.outlet)||r.month>=lastMonth.get(r.outlet))){
   managerByOutlet[r.outlet]=r.manager;lastMonth.set(r.outlet,r.month);
  }
 }
 const collator=new Intl.Collator('ko');
 window.DCM_CONFIG={schemaVersion:9,entities:pub.entities,managers:privateMode?[...new Set(rows.map(r=>r.manager).filter(Boolean))].sort(collator.compare):[],
  outlets:[...new Set(rows.map(r=>r.outlet))].sort(collator.compare),managerByOutlet};
 window.DCM_BASE_DATA=rows;
 if(privateMode&&typeof document!=='undefined'&&document.getElementById){
  const footer=document.getElementById('dwManagerAssignments');
  if(footer){footer.textContent=window.DCM_CONFIG.managers.map(name=>name+' · '+window.DCM_CONFIG.outlets.filter(outlet=>managerByOutlet[outlet]===name).join(', ')).join(' / ');footer.hidden=false;}
 }
 window.DCDW={private:privateMode,storage,exportColumns(table){
  if(privateMode||!table.length)return table;
  const keep=table[0].map((header,i)=>/담당자|수정자|직원명/.test(header)?-1:i).filter(i=>i>=0);
  return table.map(row=>keep.map(i=>row[i]));
 }};
 if(privateMode){
  // Preserve unposted work. A dashboard row is never read from a previous browser session until authentication succeeds.
  try{
   const local=JSON.parse(raw.getItem(dataKey)||'null'),meta=JSON.parse(raw.getItem(metaKey)||'null');
   const newest=list=>list.reduce((m,r)=>r.month>m?r.month:m,'');
   const valid=Array.isArray(local)&&local.length&&local.every(r=>r&&typeof r.month==='string'&&typeof r.outlet==='string'&&typeof r.businessNo==='string'&&r.statuses);
   if(valid&&(['excel','backup','reset','merged'].includes(meta?.source)||newest(local)>newest(rows)))return;
   if(valid&&!meta?.source){
    // The old dashboard kept no provenance. Keep local month/outlet groups intact until the master confirms them.
    const groups=new Set(local.map(r=>JSON.stringify([r.month,r.outlet])));
    const additions=rows.filter(r=>!groups.has(JSON.stringify([r.month,r.outlet])));
    if(additions.length)raw.setItem(dataKey,JSON.stringify(local.concat(additions)));
    window.DWBoot.markMerged=true;
   }else{raw.setItem(dataKey,JSON.stringify(rows));window.DWBoot.markShared=true;}
  }catch(_){fallbackRows=JSON.stringify(rows);}
 }
})();
