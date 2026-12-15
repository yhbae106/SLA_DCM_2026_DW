(()=>{
'use strict';
const localStorage=window.DCDW?.storage||globalThis.localStorage;
const L=window.DCMLogic,CFG=window.DCM_CONFIG,C=window.DCMDashboardData,STORAGE_KEY='dcm-dashboard-v8-data',XLSX_URL='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';let data=loadData(),xlsxPromise=null,importGeneration=0,monthChosen=false;const $=id=>document.getElementById(id);
function ensureXLSX(){if(window.XLSX)return Promise.resolve(window.XLSX);if(xlsxPromise)return xlsxPromise;xlsxPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=XLSX_URL;s.async=true;s.onload=()=>resolve(window.XLSX);s.onerror=()=>{xlsxPromise=null;reject(new Error('Excel 모듈 로딩 실패 · 네트워크/방화벽을 확인해 주세요.'));};document.head.appendChild(s);});return xlsxPromise;}
function clone(x){return JSON.parse(JSON.stringify(x));}
function fixManagers(rows){return rows;}
function loadData(){try{const raw=localStorage.getItem(STORAGE_KEY);if(raw){const obj=JSON.parse(raw);if(C.validate(obj).length)return fixManagers(obj);}}catch(e){}return fixManagers(window.DCM_BASE_DATA||[]);}
function saveData(){fixManagers(data);localStorage.setItem(STORAGE_KEY,JSON.stringify(data));}
function importTicket(){if(!window.DCMMasterSync?.isMaster())throw Error('마스터 로그인 후 파일을 반영할 수 있습니다.');return {id:++importGeneration,session:window.DCMMasterSync.generation()};}
function checkImport(t){if(t.id!==importGeneration||!window.DCMMasterSync?.isMaster()||t.session!==window.DCMMasterSync.generation()){const e=Error('로그인 또는 파일 선택이 변경되어 이전 작업을 반영하지 않았습니다.');e.stale=true;throw e;}}
function commitData(next,source){C.validate(next);fixManagers(next);localStorage.setItem(STORAGE_KEY,JSON.stringify(next));data=next;C.mark(data,source);refreshSelectors(true);render();window.dispatchEvent(new CustomEvent('dcm-dashboard-data-committed',{detail:{source,rowCount:data.length,committedAt:new Date().toISOString()}}));}
function renderSource(){const el=$('dataSourceStatus');if(el)el.textContent=C.describe(data);}
window.addEventListener('dcm-dashboard-source-changed',renderSource);
if(window.DWBoot?.markShared||window.DWBoot?.markMerged)C.mark(data,window.DWBoot.markMerged?'merged':'shared',{updatedAt:window.DWBoot.remote.updatedAt});

function esc(v){return String(v??'').replace(/[&<>'\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','\"':'&quot;'}[c]));}
function pct(v){return v==null?'—':(v*100).toFixed(1)+'%';}function pp(v){if(v==null||!Number.isFinite(v))return '—';return `${v>=0?'+':''}${(v*100).toFixed(1)}%p`;}
function signedCount(v){return `${v>=0?'+':''}${v.toLocaleString()}처`;}
function signedPct(v){if(v==null||!Number.isFinite(v))return '—';return `${v>=0?'+':''}${(v*100).toFixed(1)}%`;}
function monthLabel(m){if(!m)return '—';const[y,mm]=m.split('-');return `${y}년 ${Number(mm)}월`;}
function statusBadge(s){s=L.normStatus(s);return s?`<span class="badge ${s==='O'?'ok':'bad'}">${s}</span>`:'<span class="badge none">-</span>';}
function months(){return [...new Set(data.map(r=>r.month))].sort(L.monthSort);}function prevMonthOf(cur){const ms=months(),i=ms.indexOf(cur);return i>0?ms[i-1]:null;}
function outletsForManager(m){return CFG.outlets.filter(o=>m==='전체'||CFG.managerByOutlet[o]===m);}
function refreshSelectors(preserve=true){const oldM=$('manager').value||'전체',oldO=$('outlet').value||'전체',oldMonth=$('month').value;$('manager').innerHTML=['전체',...CFG.managers].map(x=>`<option>${x}</option>`).join('');$('manager').value=preserve&&['전체',...CFG.managers].includes(oldM)?oldM:'전체';const outs=outletsForManager($('manager').value);$('outlet').innerHTML=['전체',...outs].map(x=>`<option>${x}</option>`).join('');$('outlet').value=preserve&&['전체',...outs].includes(oldO)?oldO:'전체';const ms=months();$('month').innerHTML=ms.map(m=>`<option value="${m}">${monthLabel(m)}</option>`).join('');$('month').value=preserve&&monthChosen&&ms.includes(oldMonth)?oldMonth:(ms.at(-1)||'');}
function restoreSelection(){try{const saved=JSON.parse(window.sessionStorage?.getItem('dcm-dashboard-scope-v1')||'null');if(!saved)return;if(['전체',...CFG.managers].includes(saved.manager))$('manager').value=saved.manager;refreshSelectors(true);if(['전체',...outletsForManager($('manager').value)].includes(saved.outlet))$('outlet').value=saved.outlet;if((saved.monthChosen??saved.month!==window.DCMPublished?.previousLatest)&&months().includes(saved.month)){monthChosen=true;$('month').value=saved.month;}}catch(e){}}
function scope(month){return L.filterRecords(data,{month,manager:$('manager').value,outlet:$('outlet').value});}
let sourceData,latestChange;
function render(){if(sourceData!==data){renderSource();sourceData=data;}const cur=$('month').value,prev=prevMonthOf(cur),curr=scope(cur),prior=prev?scope(prev):[],s=L.summarize(curr),ps=L.summarize(prior),ch=L.compare(prior,curr);$('scopeLabel').textContent=`${$('manager').value} · ${$('outlet').value} · ${monthLabel(cur)}`;
 try{window.sessionStorage?.setItem('dcm-dashboard-scope-v1',JSON.stringify({manager:$('manager').value,outlet:$('outlet').value,month:cur,monthChosen}));}catch(e){}
 $('kpiRate').textContent=pct(s.rate);$('kpiRateSub').textContent=s.evaluated?`법인별 평가 ${s.evaluated.toLocaleString()}처 중 연동 O ${s.O.toLocaleString()}처 · O/(O+X)`:'평가 데이터 없음';
 $('kpiEval').textContent=s.X.toLocaleString();$('kpiAbs').textContent=s.needAbsolute.toLocaleString();$('kpiSupply').textContent=s.suppliedAbsolute.toLocaleString();$('kpiEvalSub').textContent='법인별 X 합계 (평가처수)';$('kpiAbsSub').textContent='실사업자번호 기준 연동 필요 절대처수';
 if(prev){const d=s.suppliedAbsolute-ps.suppliedAbsolute,rate=ps.suppliedAbsolute?d/ps.suppliedAbsolute:null;$('kpiSupplySub').textContent=`전월 ${ps.suppliedAbsolute.toLocaleString()}처 → 당월 ${s.suppliedAbsolute.toLocaleString()}처 · ${signedCount(d)} (${signedPct(rate)})`;}else $('kpiSupplySub').textContent='3개 법인 중 하나라도 O/X이면 1처';
 window.DCMTrend?.update(data,cur,$('manager').value,$('outlet').value,s);
 if(window.DCMViews)window.DCMViews.render(data);else{renderEntity(s);renderOutletTable(cur);}
 renderNeeds(curr);latestChange=[prev,cur,ps,s,ch];renderChanges(...latestChange);}
function renderEntity(s){$('entityCards').innerHTML=L.E.map(e=>{const x=s.byEntity[e];return `<div class="entity-card"><div class="entity-name">${e}</div><div class="entity-rate">${pct(x.rate)}</div><div class="meter"><i style="width:${x.rate==null?0:x.rate*100}%"></i></div><div class="mini"><span>O ${x.O.toLocaleString()}</span><span>X ${x.X.toLocaleString()}</span><span>평가 ${(x.O+x.X).toLocaleString()}</span></div></div>`}).join('');}
function renderOutletTable(cur){const manager=$('manager').value,selected=$('outlet').value,outs=outletsForManager(manager).filter(o=>selected==='전체'||o===selected);$('outletBody').innerHTML=outs.map(o=>{const s=L.summarize(L.filterRecords(data,{month:cur,outlet:o}));return `<tr><td>${esc(o)}</td><td>${esc(CFG.managerByOutlet[o])}</td>${L.E.map(e=>`<td>${pct(s.byEntity[e].rate)} <small>(O ${s.byEntity[e].O}/X ${s.byEntity[e].X})</small></td>`).join('')}<td><strong>${pct(s.rate)}</strong><br><small>O ${s.O}/${s.evaluated}</small></td><td>${s.X.toLocaleString()}</td><td><strong>${s.needAbsolute.toLocaleString()}</strong></td><td>${s.suppliedAbsolute.toLocaleString()}</td></tr>`}).join('')||'<tr><td colspan="9" class="empty">데이터가 없습니다.</td></tr>';}
function renderPagedRows(id, rows, rowHTML, emptyHTML){
 const body=$(id);let limit=60;
 const more=$(id+'More');
 const draw=()=>{body.innerHTML=rows.slice(0,limit).map(rowHTML).join('')||emptyHTML;more.hidden=limit>=rows.length;more.textContent=`60건 더 보기 (${Math.min(limit,rows.length).toLocaleString()} / ${rows.length.toLocaleString()})`;};
 more.onclick=()=>{limit+=60;draw();};draw();
}
function renderNeeds(curr){const rows=L.needList(curr);$('needCount').textContent=`${new Set(rows.map(r=>r.outlet+'|||'+r.businessNo)).size.toLocaleString()}처`;renderPagedRows('needBody',rows,r=>`<tr><td>${esc(r.outlet)}</td><td>${esc(r.manager)}</td><td class="mono">${esc(r.businessNo)}</td><td>${esc(r.businessName)}</td>${L.E.map(e=>`<td>${statusBadge(r.statuses[e])}</td>`).join('')}<td><strong>${r.xCount}</strong></td></tr>`, '<tr><td colspan="8" class="empty">연동 필요처가 없습니다.</td></tr>');}
function renderChanges(prev,cur,ps,s,ch){$('changeTitle').textContent=prev?`전월 대비 변화`:`${monthLabel(cur)} (비교할 이전 월 없음)`;$('changeSub').textContent=prev?`${monthLabel(prev)} → ${monthLabel(cur)} · 현재 필터 기준`:'월별 파일을 추가하면 전월 비교가 자동 생성됩니다.';const delta=(s.rate!=null&&ps.rate!=null)?s.rate-ps.rate:null;$('deltaRate').textContent=pp(delta);$('deltaRate').className='change-value '+(delta==null?'':delta>=0?'positive':'negative');$('x2o').textContent=prev?ch.xToO.length.toLocaleString():'—';$('o2x').textContent=prev?ch.oToX.length.toLocaleString():'—';$('newSupply').textContent=prev?ch.newSupply.length.toLocaleString():'—';$('stopSupply').textContent=prev?ch.stoppedSupply.length.toLocaleString():'—';
 const sd=s.suppliedAbsolute-ps.suppliedAbsolute,sdp=prev&&ps.suppliedAbsolute?sd/ps.suppliedAbsolute:null;$('supplyDelta').textContent=prev?`${signedCount(sd)} / ${signedPct(sdp)}`:'—';$('supplyDelta').className='change-value '+(!prev?'':sd>=0?'positive':'negative');$('supplyDeltaSub').textContent=prev?`${ps.suppliedAbsolute.toLocaleString()}처 → ${s.suppliedAbsolute.toLocaleString()}처`:'이전 월 없음';
 $('changeCsv').disabled=!prev;if(!prev){renderPagedRows('changeBody',[],()=>'', '<tr><td colspan="8" class="empty">비교 자료 없음 · 이전 월 자료를 반영하면 변화를 확인할 수 있습니다.</td></tr>');$('changeCount').textContent='비교 자료 없음';return;}
 const type=$('changeType').value;let rows=[];if(type==='new')rows=ch.newSupply.map(r=>({kind:'신규 공급',...r,corp:r.entities.map(x=>`${x.outlet!==r.outlet?x.outlet+' / ':''}${x.entity} ${x.status}`).join(' · '),change:'미공급 → O/X',detail:`신규 공급 · ${r.entities.map(x=>`${x.entity} 연동 ${x.status}`).join(' / ')}`}));if(type==='stop')rows=ch.stoppedSupply.map(r=>({kind:'공급 중단',...r,corp:r.entities.map(x=>`${x.outlet!==r.outlet?x.outlet+' / ':''}${x.entity} (기존 ${x.status})`).join(' · '),change:'O/X → 미공급',detail:`공급 중단 · 기존 ${r.entities.map(x=>`${x.entity} 연동 ${x.status}`).join(' / ')}`}));if(type==='x2o')rows=ch.xToO.map(r=>({kind:'X→O 개선',...r,corp:r.entity,change:'X → O',detail:'연동 개선'}));if(type==='o2x')rows=ch.oToX.map(r=>({kind:'O→X 해제',...r,corp:r.entity,change:'O → X',detail:'연동 해제'}));renderPagedRows('changeBody',rows,r=>`<tr><td><strong>${esc(r.kind)}</strong></td><td>${esc(r.outlet)}</td><td>${esc(r.manager)}</td><td class="mono">${esc(r.businessNo)}</td><td>${esc(r.businessName)}</td><td>${esc(r.corp)}</td><td>${esc(r.change)}</td><td>${esc(r.detail)}</td></tr>`, '<tr><td colspan="8" class="empty">해당 변동이 없습니다.</td></tr>');$('changeCount').textContent=`${rows.length.toLocaleString()}${type==='new'||type==='stop'?'처':'건'}`;}
function normalizeOutlet(name){const s=String(name??'').trim();if(s.includes('원주'))return '백제약품 원주';if(s.includes('영남'))return '백제약품 영남';if(s.includes('대전'))return '백제약품 대전';if(s.includes('영등포'))return '백제약품 영등포';if(s.includes('인천'))return '인천약품';if(s.includes('복산'))return '복산나이스';if(s.includes('유진'))return '유진약품';if(s.includes('아이팜')||s.includes('동보약품'))return '아이팜코리아';return s;}
function fileYear(name){const s=String(name??'');let m=s.match(/(?:^|\D)(20\d{2})[-_. ]?(\d{1,2})(?:\D|$)/);if(m)return Number(m[1]);m=s.match(/(?:^|\D)(\d{2})(\d{2})(?:\D|$)/);if(m)return 2000+Number(m[1]);const lm=months().at(-1);return lm?Number(lm.slice(0,4)):new Date().getFullYear();}
function bizNo(v){if(v==null)return '';const s=String(v).trim();return s.replace(/\.0$/,'').replace(/\D/g,'')||s;}
function entityName(v){const s=String(v??'').replace(/\s/g,'');if(s.includes('한올'))return '한올바이오';if(s.includes('대웅바이오'))return '대웅바이오';if(s.includes('대웅제약'))return '대웅제약';return null;}
function monthFromText(v,fallbackYear){const s=String(v??'');let m=s.match(/(20\d{2})[-./년\s]*(\d{1,2})(?:월|\D|$)/);if(m){const mm=Number(m[2]);if(mm>=1&&mm<=12)return `${m[1]}-${String(mm).padStart(2,'0')}`;}m=s.match(/(?:^|\D)(\d{1,2})월(?:\D|$)/);if(m){const mm=Number(m[1]);if(mm>=1&&mm<=12)return `${fallbackYear}-${String(mm).padStart(2,'0')}`;}return null;}
function findHeaderRow(aoa,required){for(let r=0;r<Math.min(aoa.length,20);r++){const hdr=aoa[r].map(x=>String(x??'').trim());if(required.every(x=>hdr.includes(x)))return {row:r,hdr,idx:Object.fromEntries(hdr.map((x,i)=>[x,i]))};}return null;}
function detectMonth(file,sh,aoa){const y=fileYear(file.name);return monthFromText(file.name,y)||monthFromText(aoa?.[0]?.[0],y)||monthFromText(aoa?.[2]?.[0],y)||monthFromText(sh,y);}
function mergeStatus(rec,e,v){if(!e||!v)return;rec.statuses[e]=(rec.statuses[e]&&rec.statuses[e]!==v)?'X':v;}
async function parseWorkbook(file){
 await ensureXLSX();
 const wb=XLSX.read(await file.arrayBuffer(),{type:'array'}),out=[];
 wb.SheetNames.forEach(sh=>{
  const aoa=XLSX.utils.sheet_to_json(wb.Sheets[sh],{header:1,defval:null,raw:true});if(!aoa.length)return;
  const month=detectMonth(file,sh,aoa);if(!month)return;
  const newFmt=findHeaderRow(aoa,['회사','도도매명','사업자번호','연동']);
  if(newFmt){
   const outlet=normalizeOutlet(sh||aoa?.[0]?.[0]||file.name);if(!CFG.managerByOutlet[outlet])return;
   const map=new Map();
   aoa.slice(newFmt.row+1).forEach(row=>{
    const b=bizNo(row[newFmt.idx['사업자번호']]);if(!b)return;
    const e=entityName(row[newFmt.idx['회사']]),v=L.normStatus(row[newFmt.idx['연동']]);if(!e||!v)return;
    if(!map.has(b))map.set(b,{month,outlet,manager:CFG.managerByOutlet[outlet],businessNo:b,businessName:String(row[newFmt.idx['도도매명']]??'').trim(),statuses:{'대웅제약':null,'대웅바이오':null,'한올바이오':null}});
    const rec=map.get(b);if(!rec.businessName)rec.businessName=String(row[newFmt.idx['도도매명']]??'').trim();mergeStatus(rec,e,v);
   });
   out.push(...map.values());return;
  }
  const oldFmt=findHeaderRow(aoa,['도매상명','실사업자번호','실사업자명']);if(!oldFmt)return;
  const map=new Map();
  aoa.slice(oldFmt.row+1).forEach(row=>{
   const b=bizNo(row[oldFmt.idx['실사업자번호']]);if(!b)return;
   const outlet=normalizeOutlet(row[oldFmt.idx['도매상명']]);if(!CFG.managerByOutlet[outlet])return;
   const key=`${month}|||${outlet}|||${b}`;
   if(!map.has(key))map.set(key,{month,outlet,manager:CFG.managerByOutlet[outlet],businessNo:b,businessName:String(row[oldFmt.idx['실사업자명']]??'').trim(),statuses:{'대웅제약':null,'대웅바이오':null,'한올바이오':null}});
   const rec=map.get(key);L.E.forEach(e=>{if(oldFmt.idx[e]==null)return;mergeStatus(rec,e,L.normStatus(row[oldFmt.idx[e]]));});
  });
  out.push(...map.values());
 });
 return out;
}
async function uploadFiles(files,ticket){
 const all=[];for(const f of files){const rows=await parseWorkbook(f);checkImport(ticket);if(!rows.length)throw Error((f.name||'선택한 파일')+'에서 인식 가능한 DCM 데이터를 찾지 못했습니다. 기존 자료를 유지합니다.');all.push(...rows);}
 if(!all.length)throw Error('인식 가능한 DCM 데이터가 없습니다. 파일명/제목의 기준월과 회사·도도매명·사업자번호·연동 열을 확인해 주세요.');
 const pairs=new Set(all.map(r=>`${r.month}|||${r.outlet}`)),remaining=data.filter(r=>!pairs.has(`${r.month}|||${r.outlet}`));
 const map=new Map(remaining.map(r=>[`${r.month}|||${r.outlet}|||${r.businessNo}`,r]));
 all.forEach(r=>map.set(`${r.month}|||${r.outlet}|||${r.businessNo}`,r));
 checkImport(ticket);commitData([...map.values()],'excel');
 const p=[...pairs].map(x=>x.split('|||')).sort();
 $('uploadMsg').textContent=`업데이트 완료: ${p.map(x=>`${monthLabel(x[0])} ${x[1]}`).join(', ')} · 실사업자 ${all.length.toLocaleString()}처 반영`;
}
function downloadCSV(rows,filename){rows=window.DCDW?.exportColumns(rows)||rows;const csv='\ufeff'+rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
function exportNeeds(){const cur=$('month').value,rows=L.needList(scope(cur));downloadCSV([['업체/권역','담당자','실사업자번호','실사업자명',...L.E,'X 평가처수'],...rows.map(r=>[r.outlet,r.manager,r.businessNo,r.businessName,...L.E.map(e=>r.statuses[e]||''),r.xCount])],`연동필요_${cur}.csv`);}
function exportChanges(){const cur=$('month').value,prev=prevMonthOf(cur),ch=L.compare(prev?scope(prev):[],scope(cur)),type=$('changeType').value;if(!prev)return;let rr=[];if(type==='new')rr=ch.newSupply.map(r=>['신규 공급',r.outlet,r.manager,r.businessNo,r.businessName,r.entities.map(x=>`${x.entity}:${x.status}`).join('|'),'미공급→O/X']);if(type==='stop')rr=ch.stoppedSupply.map(r=>['공급 중단',r.outlet,r.manager,r.businessNo,r.businessName,r.entities.map(x=>`${x.entity}:기존${x.status}`).join('|'),'O/X→미공급']);if(type==='x2o')rr=ch.xToO.map(r=>['X→O 개선',r.outlet,r.manager,r.businessNo,r.businessName,r.entity,'X→O']);if(type==='o2x')rr=ch.oToX.map(r=>['O→X 해제',r.outlet,r.manager,r.businessNo,r.businessName,r.entity,'O→X']);downloadCSV([['구분','업체/권역','담당자','실사업자번호','실사업자명','법인/상태','변화'],...rr],`변동상세_${prev||'없음'}_${cur}.csv`);}
function exportBackup(){const blob=new Blob([JSON.stringify({schemaVersion:CFG.schemaVersion,exportedAt:new Date().toISOString(),data},null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='DCM_dashboard_backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
function importBackup(file){
 let ticket;try{ticket=importTicket();}catch(e){alert(e.message);return;}
 const fr=new FileReader();fr.onload=()=>{try{checkImport(ticket);const obj=JSON.parse(fr.result);commitData(obj.data,'backup');$('uploadMsg').textContent='JSON 백업 미리보기 · 확인 후 공용 저장을 눌러 주세요.';}catch(e){if(!e.stale)alert(e.message||'올바른 DCM 대시보드 백업 JSON이 아닙니다.');}};
 fr.onerror=()=>{if(ticket.id===importGeneration)$('uploadMsg').textContent='백업 읽기 실패 · 기존 자료 유지';};fr.readAsText(file);
}
$('manager').addEventListener('change',()=>{refreshSelectors(true);render();});$('outlet').addEventListener('change',render);$('month').addEventListener('change',()=>{monthChosen=true;render();});$('changeType').addEventListener('change',()=>{if(latestChange)renderChanges(...latestChange);});$('fileInput').addEventListener('change',async e=>{let ticket;try{if(!e.target.files?.length)return;ticket=importTicket();$('uploadMsg').textContent='파일 분석 중...';await uploadFiles([...e.target.files],ticket);}catch(err){if(!err.stale){$('uploadMsg').textContent='업로드 실패 · 기존 자료 유지';alert(err.message||err);}}finally{if(!ticket||ticket.id===importGeneration)e.target.value='';}});$('resetBtn').addEventListener('click',()=>{if(!window.DCMMasterSync?.isMaster())return;if(confirm('브라우저에 추가한 월별 데이터를 지우고 현재 배포된 월별 자료로 복원할까요?')){++importGeneration;commitData(clone(window.DCM_BASE_DATA),'reset');$('uploadMsg').textContent='초기 데이터 미리보기 · 확인 후 공용 저장을 눌러 주세요.';}});$('needCsv').addEventListener('click',exportNeeds);$('changeCsv').addEventListener('click',exportChanges);$('backupBtn').addEventListener('click',exportBackup);$('backupInput').addEventListener('change',e=>{if(e.target.files[0])importBackup(e.target.files[0]);e.target.value='';});refreshSelectors(false);restoreSelection();render();
})();
