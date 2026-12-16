(()=>{
'use strict';
const localStorage=window.DCDW?.storage||globalThis.localStorage;
const $=id=>document.getElementById(id),E=['대웅제약','대웅바이오','한올바이오'];
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isPartner=()=>!!window.DCMPartnerSRM;
const source=()=>isPartner()?window.DCMPartnerSRM?.rows()||[]:window.DCMActionSync?.srmRows()||[];
const actionRows=()=>isPartner()?window.DCMPartnerSRM?.actionRows?.()||[]:window.DCMActionSync?.srmActions?.()||[];
// One display-state resolver for the same month and same board scope.
const displayedRows=()=>isPartner()?window.DCMPartnerSRM?.viewRows?.()??null:
 window.DCMUnifiedAction?.viewRows?.()??null;
const request=x=>isPartner()?window.DCMPartnerSRM?.request(x):window.DCMActionSync?.srmRequest(x);
const canHistory=()=>isPartner()?
 !!(window.DCMPartnerSRM?.isAuthenticated?.()??window.DCMPartnerSRM?.name?.()):
 !!window.DCMActionSync?.isConnected?.();
let events=[],selected='',entity='대웅제약',filter='all',loading=false,ready=false,generation=0;
let listSearch='',listLimit=150,listScope='',listOwner=null;
function clearListContext(){
 listSearch='';listLimit=150;filter='all';
 if($('srmSearch'))$('srmSearch').value='';
 if($('srmFilter'))$('srmFilter').value='all';
 $('srmWorkflow')?.querySelectorAll?.('[data-srm-filter]').forEach(card=>{
  const active=card.dataset.srmFilter==='all';card.classList.toggle('srm-active',active);card.setAttribute('aria-pressed',active?'true':'false');
 });
}
const labels={OPEN:'확인 요청',CHECKING:'원인 확인',ERP_WAIT:'ERP 협의',IN_PROGRESS:'조치 진행',
 DONE:'조치 완료',VERIFIED:'X→O 검증 완료',REOPENED:'재확인 필요'};
const mayAppend=()=>isPartner()||!window.DCMActionSync?.canEditFor||window.DCMActionSync.canEditFor('',selected);
const draftOwner=()=>window.DCDW&&!window.DCDW.private?
 (canHistory()?'staff:'+window.DCMActionSync.editorName():'guest'):'master';
const draftKey=()=> 'dcm-srm-draft::'+(isPartner()?window.DCMPartnerSRM?.name():draftOwner())+'::'+selected+'::'+entity;
function show(message,error=false){
 const element=$('srmMsg');if(!element)return;
 element.textContent=message;element.classList.toggle('srm-error',error);
}
function monthsFor(key){
 return [...new Set(source().filter(r=>r.outlet+'|||'+r.businessNo===key&&r.month)
  .map(r=>r.month))].sort();
}
function currentRows(key){
 return source().filter(r=>r.outlet+'|||'+r.businessNo===key)
  .sort((a,b)=>String(a.month).localeCompare(String(b.month)));
}
function syncHistoryUI(){
 const button=$('srmRefresh');if(!button)return;
 const authenticated=canHistory();
 const save=$('srmSave');if(save){save.disabled=!authenticated||loading||!mayAppend();save.textContent=loading?'처리 중…':authenticated&&!mayAppend()?'담당 거래처만 저장 가능':'추가 기록 저장';}
 button.disabled=!authenticated||loading;
 button.textContent=loading?'조회 중…':authenticated?'추가 이력 새로고침':'로그인 후 추가 이력';
 button.title=authenticated?'별도로 기록된 협의·검증 내역을 불러옵니다.':
  '기본 ACTION BOARD 입력 이력은 로그인 여부와 관계없이 현재 불러온 자료에서 확인할 수 있습니다.';
}
function render(){
 const raw=source(),month=$('month')?.value||'',
  monthList=[...new Set(raw.map(r=>r.month).filter(Boolean))].sort();
 const archive=window.DCM_MONTHLY_ACTION_HISTORY;
 if(raw.length)archive?.refresh?.(raw);
 const result=window.DCMSRMAggregate?.build({
  actions:actionRows(),history:archive?.forMonth?.(month)||[],events:ready?events:[],
  month,latestMonth:monthList[monthList.length-1]||month,viewRows:displayedRows()
 })||{stats:{},records:[]};
 const stats=result.stats,records=result.records,loaded=raw.length>0;
 const identity=isPartner()?window.DCMPartnerSRM?.name?.()||'':'master';
 if(listOwner!==identity){clearListContext();listOwner=identity;}
 const owner=isPartner()?identity:$('manager')?.value||'전체',outlet=$('outlet')?.value||'전체';
 const scopeKey=JSON.stringify([month,owner,outlet]);
 if(scopeKey!==listScope){listScope=scopeKey;listLimit=150;}
 if($('srmScope'))$('srmScope').textContent=[month||'기준월 선택',owner==='전체'?'담당자 전체':owner,outlet==='전체'?'업체/권역 전체':outlet].filter(Boolean).join(' · ')+' 기준';
 const values={srmManaged:stats.total,srmConsulted:stats.recorded,srmNeedsAction:stats.needsAction,
  srmOpen:stats.displayProgress,srmDone:stats.displayDone,srmVerified:stats.verified};
 for(const [id,value] of Object.entries(values)){
  const el=$(id);if(el)el.textContent=loaded?Number(value||0).toLocaleString():'—';
 }
 const match=r=>filter==='all'||filter==='recorded'&&r.recorded||
  filter==='open'&&r.needsAction||filter==='progress'&&r.displayProgress||
  filter==='done'&&r.displayDone||filter==='verified'&&r.verified||
  filter==='consulted'&&r.events.length>0;
 const byKey=new Map(raw.filter(r=>r.month===month).map(r=>[r.outlet+'|||'+r.businessNo,r]));
 const query=listSearch.trim().toLocaleLowerCase('ko'),numberQuery=query.replace(/[\s-]/g,'');
 const shown=records.filter(r=>match(r)&&(!query||
  [byKey.get(r.key)?.businessName,r.businessName,r.outlet].some(v=>String(v||'').toLocaleLowerCase('ko').includes(query))||
  (!!numberQuery&&String(r.businessNo||'').replace(/[\s-]/g,'').includes(numberQuery))));
 const visible=shown.slice(0,listLimit);
 if($('srmCount'))$('srmCount').textContent=loaded?
  month+' · '+shown.length+'처 / 관리 '+records.length+'처':'DCM 데이터 불러오는 중';
 $('srmBody').innerHTML=visible.map(r=>{
  const row=byKey.get(r.key),ox=row?E.map(e=>row.statuses?.[e]||'—').join(' / '):
   (r.oxSnapshot?r.oxSnapshot.split('/').join(' / '):'— / — / —');
  return '<tr><td data-label="거래처"><button class="srm-link" data-srm-open="'+esc(r.key)+
   '" data-srm-entity="'+esc(r.entity||E[0])+'">'+esc(row?.businessName||r.businessName||r.businessNo)+
   '</button><small>'+esc(r.outlet)+' · '+esc(r.businessNo)+'</small></td>'+
   '<td data-label="3사 O/X">'+esc(ox)+'</td>'+
   '<td data-label="조치 이력">'+esc(r.recordSource)+'</td>'+
   '<td data-label="관리 상태">'+esc(r.statusLabel)+'</td>'+
   '<td data-label="다음 조치">'+esc(r.nextAction||'—')+'</td></tr>';
 }).join('')||'<tr><td colspan="5" class="srm-empty">'+(
  !loaded?'DCM 데이터 불러오는 중':
  filter==='consulted'&&!ready?'추가 협의 이력은 로그인 후 조회할 수 있습니다.':
  query?'검색 결과가 없습니다. 거래처명·사업자번호·업체 또는 선택한 상태를 확인해 주세요.':
  '선택한 조건에 해당하는 거래처가 없습니다. 다른 상태를 선택해 주세요.'
 )+'</td></tr>';
 if($('srmSourceNote'))$('srmSourceNote').textContent=shown.length>visible.length?
  visible.length+' / '+shown.length+'처 표시 · 더 보기로 나머지 거래처를 확인할 수 있습니다.':'';
 const more=$('srmMore');if(more){more.hidden=visible.length>=shown.length;more.textContent=Math.min(150,shown.length-visible.length)+'처 더 보기';}
 syncHistoryUI();
}
async function refresh(){
 if(loading)return false;
 if(!canHistory()){
  ready=false;events=[];
  render();
  show('');
  return false;
 }
 const ticket=++generation;loading=true;
 syncHistoryUI();show('추가 SRM 협의 이력 확인 중…');
 try{
  const response=await request({type:'srmList',scope:isPartner()?'partner':'master'});
  if(ticket!==generation||!canHistory())return false;
  if(response?.ok!==true||!Array.isArray(response.events)||response.events.some(e=>!e||typeof e.key!=='string'||!E.includes(e.entity)))throw Error(response?.error||'협의 이력 응답을 확인할 수 없습니다.');
  events=response.events;ready=true;
  render();show(events.length?'추가 협의 이력 '+events.length+'건 조회 완료':'');
  if(selected)history();
  return true;
 }catch(e){
  if(ticket===generation){
   // A separate SRM log failure never invalidates ACTION BOARD entries.
   render();
   show((ready?'이전 협의 이력 유지 · 최신 조회 실패 · ':'ACTION BOARD 조치 이력은 조회할 수 있습니다. 추가 협의 이력 조회 실패 · ')+(e?.message||e),true);
  }
  return false;
 }finally{if(ticket===generation){loading=false;syncHistoryUI();}}
}
function history(){
 const h=$('srmHistory');if(!h)return;
 const cs=ready?events.filter(e=>e.key===selected&&e.entity===entity):[];
 h.innerHTML=cs.slice(-30).reverse().map(e=>
  '<div class="srm-event"><strong>'+esc(e.updatedAt||'')+' · '+
  esc(e.actor||'')+' · '+esc(labels[e.status]||e.status||'')+'</strong>'+
  (e.contactTarget||e.erpVendor?'<div>'+esc(e.contactTarget||'')+
    (e.erpVendor?' · '+esc(e.erpVendor):'')+'</div>':'')+
  '<div>'+esc(e.detail||'')+'</div>'+
  (e.nextAction?'<small>다음 조치: '+esc(e.nextAction)+'</small>':'')+
  '</div>').join('')||
  '<p>'+(ready?'별도로 등록된 협의 이력이 없습니다. ACTION BOARD 입력은 상단 목록에 표시됩니다.':
   '기본 조치는 ACTION BOARD에 입력하면 자동 반영됩니다. 별도 협의 이력은 로그인 후 확인할 수 있습니다.')+'</p>';
}
function updateForm(){
 const kind=$('srm-kind')?.value||'contact';
 const contact=$('srm-contactTarget')?.value||'';
 if($('srmContactRow'))$('srmContactRow').hidden=kind!=='contact';
 if($('srmErpRow'))$('srmErpRow').hidden=kind!=='contact'||contact!=='ERP 업체';
 if($('srmBaselineRow'))$('srmBaselineRow').hidden=kind!=='verify';
}
function open(key,entityName='대웅제약'){
 if(!key?.includes('|||'))return;
 selected=key;entity=E.includes(entityName)?entityName:E[0];
 const form=$('srmForm');form.reset();form.dataset.requestId='';form.dataset.dirty='';
 const rows=currentRows(key);
 $('srmEntity').value=entity;
 $('srmTitle').textContent=(rows[rows.length-1]?.businessName||key.split('|||')[1])+
  ' · '+key.split('|||')[0];
 const ms=monthsFor(key);
 $('srm-baselineMonth').innerHTML='<option value="">기준월 선택</option>'+
  ms.map(month=>'<option>'+esc(month)+'</option>').join('');
 const first=ms.find(m=>rows.some(r=>r.month===m&&r.statuses?.[entity]==='X'));
 if(first)$('srm-baselineMonth').value=first;
 try{
  const saved=JSON.parse(localStorage.getItem(draftKey())||'null');
  if(saved)Object.entries(saved).forEach(([f,v])=>{
   if($('srm-'+f))$('srm-'+f).value=v;
  });
 }catch(_){}
 updateForm();
 $('srmEditor').hidden=false;history();syncHistoryUI();
 $('srmWorkflow')?.scrollIntoView({behavior:'smooth',block:'start'});
 if(!ready&&canHistory())void refresh();
}
function draft(){
 const values={};
 for(const field of ['kind','contactTarget','erpVendor','detail','nextAction','baselineMonth'])
  values[field]=$('srm-'+field)?.value||'';
 try{localStorage.setItem(draftKey(),JSON.stringify(values));}catch(_){}
 return values;
}
async function submit(ev){
 ev.preventDefault();if(loading||!selected)return;
 if(!canHistory()){
  show('추가 협의 기록을 저장하려면 먼저 공용 Sync 또는 파트너에 로그인해 주세요.',true);return;
 }
 if(!mayAppend()){show('담당 거래처에만 협의 기록을 저장할 수 있습니다.',true);return;}
 const value=draft(),kind=value.kind;
 if(!value.detail.trim()&&!value.nextAction.trim()){
  show('실제 협의·조치 내용 또는 다음 조치 중 하나를 입력해 주세요.',true);return;
 }
 const status=kind==='verify'?'VERIFIED':kind==='done'?'DONE':
  kind==='progress'?'IN_PROGRESS':'CHECKING';
 const eventType=kind==='verify'?'VERIFICATION':kind==='contact'?'CONTACT':'CASE_UPDATE';
 if(status==='VERIFIED'){
  const rows=currentRows(selected),from=rows.find(r=>r.month===value.baselineMonth),to=rows[rows.length-1];
  if(!(from?.statuses?.[entity]==='X'&&to?.statuses?.[entity]==='O'&&to.month>value.baselineMonth)){
   show('X→O 검증 실패: 기준월 X와 이후 최신월 O를 먼저 확인해 주세요.',true);return;
  }
 }
 const form=$('srmForm'),savedDraftKey=draftKey(),draftText=JSON.stringify(value),fingerprint=JSON.stringify([savedDraftKey,value]),
  id=(form.dataset.requestFingerprint===fingerprint&&form.dataset.requestId)||
  'srm-'+Date.now()+'-'+Math.random().toString(36).slice(2,12);
 form.dataset.requestId=id;form.dataset.requestFingerprint=fingerprint;
 const payload={type:'srmAppend',scope:isPartner()?'partner':'master',key:selected,entity,
  eventType,status,reason:'',owner:'',contactTarget:kind==='contact'?value.contactTarget:'',
  erpVendor:kind==='contact'&&value.contactTarget==='ERP 업체'?value.erpVendor:'',
  detail:value.detail,nextAction:value.nextAction,
  baselineMonth:kind==='verify'?value.baselineMonth:'',requestId:id};
 const ticket=++generation;loading=true;syncHistoryUI();show('추가 협의 기록 저장 중…');
 try{
  const response=await request(payload);
  if(ticket!==generation||!canHistory())return;
  if(response?.ok!==true||response.saved!==true||response.requestId!==id)throw Error(response?.error||'서버 저장을 확인하지 못했습니다.');
  try{if(localStorage.getItem(savedDraftKey)===draftText)localStorage.removeItem(savedDraftKey);}catch(_){}
  if(draftKey()===savedDraftKey&&form.dataset.requestId===id&&Object.entries(value).every(([field,text])=>$('srm-'+field)?.value===text)){
   form.dataset.requestId='';$('srm-detail').value='';$('srm-nextAction').value='';
  }
  loading=false;
  show('추가 협의 기록 저장 확인 완료');
  await refresh();
 }catch(e){
  if(ticket!==generation||!canHistory())return;
  show('서버 저장 실패 · 작성한 내용은 이 브라우저에 보관됩니다. '+(e?.message||e),true);
  loading=false;
 }finally{if(ticket===generation){loading=false;syncHistoryUI();}}
}
function authChanged(event){
 if(event?.type==='dcm-partner-logged-out'){clearListContext();listOwner=null;}
 if(!canHistory()){
  generation++;loading=false;ready=false;events=[];
  if($('srmEditor'))$('srmEditor').hidden=true;
  if(!isPartner()&&window.DCDW&&!window.DCDW.private){
   selected='';$('srmForm')?.reset();if($('srmHistory'))$('srmHistory').textContent='';
  }
  render();
  show('');
 }else{
  render();
  if(!ready&&!loading)void refresh();
 }
}
function mount(){
 if($('srmWorkflow'))return;
 const root=document.createElement('section');root.id='srmWorkflow';root.className='srm-workflow';
 root.innerHTML='<div class="srm-head"><div><h2>SRM 거래처 조치 현황</h2>'+
 '<p>거래처별 조치 현황과 DCM 연동 개선 결과를 확인할 수 있습니다.</p></div>'+
 '<button id="srmRefresh" type="button">로그인 후 추가 이력</button></div>'+
 '<p id="srmScope" class="srm-message"></p>'+
 '<div class="srm-metrics">'+
 '<div role="button" tabindex="0" data-srm-filter="all" aria-label="관리 대상 거래처 조회">관리 대상<b id="srmManaged">—</b></div>'+
 '<div role="button" tabindex="0" data-srm-filter="progress" aria-label="진행중 거래처 조회">진행중<b id="srmOpen">—</b></div>'+
 '<div role="button" tabindex="0" data-srm-filter="done" aria-label="완료 거래처 조회">완료<b id="srmDone">—</b></div>'+
 '<div role="button" tabindex="0" data-srm-filter="open" aria-label="확인·조치 필요 거래처 조회">확인·조치 필요<b id="srmNeedsAction">—</b></div>'+
 '<div role="button" tabindex="0" data-srm-filter="verified" aria-label="DCM X→O 개선 거래처 조회">DCM X→O 개선<b id="srmVerified">—</b></div>'+
 '<div role="button" tabindex="0" data-srm-filter="recorded" aria-label="조치 이력 있음 거래처 조회">조치 이력 있음<b id="srmConsulted">—</b></div></div>'+
 '<div class="srm-head"><label>거래처 상태 <select id="srmFilter">'+
 '<option value="all">전체</option><option value="recorded">조치 이력 있음</option>'+
 '<option value="open">확인·조치 필요</option><option value="progress">진행중</option>'+
 '<option value="done">완료</option><option value="verified">DCM X→O 개선</option>'+
 '<option value="consulted">추가 협의 기록</option></select></label>'+
 '<label class="srm-search">거래처 찾기<input id="srmSearch" type="search" placeholder="거래처명 · 사업자번호 · 업체" autocomplete="off" aria-controls="srmBody"></label>'+
 '<button id="srmReset" type="button">목록 초기화</button><span id="srmCount" role="status" aria-live="polite"></span></div>'+
 '<div class="srm-table"><table><thead><tr><th>거래처</th><th>3사 O/X</th>'+
 '<th>조치 이력</th><th>관리 상태</th><th>다음 조치</th></tr></thead>'+
 '<tbody id="srmBody"></tbody></table></div>'+
 '<div class="srm-list-footer"><p id="srmSourceNote" class="srm-message"></p><button id="srmMore" type="button" hidden>150처 더 보기</button></div>'+
 '<p id="srmMsg" class="srm-message" role="status" aria-live="polite"></p>'+
 '<div id="srmEditor" hidden><div class="srm-head"><div><h3 id="srmTitle">추가 협의·검증 기록</h3>'+
 '<p>ACTION BOARD의 원인·조치계획·상태를 다시 입력할 필요가 없습니다.</p></div>'+
 '<button id="srmClose" type="button">닫기</button></div>'+
 '<form id="srmForm" class="srm-form">'+
 '<label>그룹사<select id="srmEntity"><option>대웅제약</option><option>대웅바이오</option><option>한올바이오</option></select></label>'+
 '<label>추가 기록 유형<select id="srm-kind">'+
 '<option value="contact">실제 협의</option><option value="progress">진행 내용</option>'+
 '<option value="done">조치 완료</option><option value="verify">X→O 검증</option></select></label>'+
 '<label id="srmContactRow" class="srm-conditional">협의 대상<select id="srm-contactTarget">'+
 '<option value="">선택 안 함</option><option>유통협력사</option><option>도도매 거래처</option>'+
 '<option>ERP 업체</option><option>공동 협의</option></select></label>'+
 '<label id="srmErpRow" class="srm-conditional" hidden>ERP 업체명<input id="srm-erpVendor" maxlength="100" placeholder="실제 협의한 업체명"></label>'+
 '<label id="srmBaselineRow" class="srm-conditional" hidden>검증 기준월<select id="srm-baselineMonth"><option value="">기준월 선택</option></select></label>'+
 '<label class="wide">실제 협의·조치 내용<textarea id="srm-detail" rows="2" maxlength="1000" placeholder="확인하거나 처리한 사실만 간단히 기록"></textarea></label>'+
 '<label class="wide">다음 조치 (선택)<textarea id="srm-nextAction" rows="2" maxlength="1000" placeholder="ACTION BOARD와 동일한 계획은 재입력하지 않아도 됩니다"></textarea></label>'+
 '<button id="srmSave" class="srm-primary" type="submit">추가 기록 저장</button>'+
 '<p class="srm-help">입력 이력이 있다는 사실은 조치 완료를 뜻하지 않습니다. 완료·연동 검증 결과는 별도로 판단합니다.</p>'+
 '</form><div class="srm-history"><strong>추가 협의·검증 이력</strong><div id="srmHistory"></div></div></div>';
 const target=isPartner()?$('action'):$('ctActionBody')?.closest('section');
 const host=target?.parentNode||document.querySelector('main.wrap')||document.body;
 if(target&&target.parentNode)host.insertBefore(root,target.nextSibling);else host.appendChild(root);
 const st=document.createElement('style');
 st.textContent=String.raw`
 .srm-workflow{box-sizing:border-box;max-width:100%;min-width:0;width:100%;grid-column:1/-1;
  margin:16px 0;padding:16px;border:1px solid #d5e2ef;border-radius:12px;background:#fff;color:#243f61;scroll-margin-top:18px}
 .srm-workflow *{box-sizing:border-box}
 .srm-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin:0 0 12px}
 .srm-head>*,.srm-form>*,.srm-metrics>div{min-width:0;max-width:100%}
 .srm-head h2{font-size:17px;margin:0}.srm-head h3{font-size:15px;margin:0}
 .srm-head p{font-size:11px;color:#6c8297;margin:5px 0}
 .srm-workflow button{cursor:pointer;border:1px solid #bdd3eb;border-radius:7px;padding:7px 10px;background:#f2f7ff;color:#1765a9;font-weight:750}
 .srm-workflow button:disabled{cursor:not-allowed;opacity:.58}
 .srm-metrics{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:9px;margin:12px 0}
 .srm-metrics>div{padding:12px;border-radius:9px;background:#f1f6fc;font-size:11px;color:#57728c}
 .srm-metrics>div:first-child{background:#eaf2fd}
 .srm-metrics>div[data-srm-filter]{cursor:pointer;transition:background-color .14s ease}
 .srm-metrics>div[data-srm-filter]:hover,.srm-metrics>div[data-srm-filter].srm-active{background:#e4effd}
 .srm-metrics>div[data-srm-filter]:focus-visible{outline:2px solid #176acb;outline-offset:2px}
 .srm-metrics>div:nth-child(2),.srm-metrics>div:nth-child(4){border-left:2px solid #c3d7ee}
 .srm-message:empty{display:none}
 .srm-metrics b{display:block;margin-top:7px;font-size:24px;color:#155d9f}
 .srm-head select,.srm-search input{min-height:34px;padding:4px 10px;border:1px solid #cfdded;border-radius:6px;background:#fff;color:inherit;font:inherit}
 .srm-search{display:flex;align-items:center;gap:7px;flex:1;min-width:220px}.srm-search input{width:100%;min-width:0}
 .srm-list-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:8px}
 .srm-workflow [hidden]{display:none!important}
 .srm-table{width:100%;max-width:100%;max-height:370px;overflow-x:hidden;overflow-y:auto;border:1px solid #e2eaf3;border-radius:8px}
 .srm-table table{width:100%;min-width:0;table-layout:fixed;border-collapse:collapse;font-size:11px}
 .srm-table th{position:sticky;top:0;background:#edf3fb;text-align:left;z-index:2}
 .srm-table th,.srm-table td{min-width:0;white-space:normal;overflow-wrap:anywhere;vertical-align:top;padding:10px 9px;line-height:1.5;border-bottom:1px solid #e5ecf4}
 .srm-table th:nth-child(1){width:28%}.srm-table th:nth-child(2){width:12%}
 .srm-table th:nth-child(3){width:20%}.srm-table th:nth-child(4){width:17%}.srm-table th:nth-child(5){width:23%}
 .srm-table td small{display:block;font-size:10px;color:#7287a0;margin-top:3px}
 .srm-table .srm-link{border:0!important;padding:0!important;background:none!important;text-decoration:underline;text-align:left;white-space:normal;overflow-wrap:anywhere}
 .srm-message{font-size:11px;line-height:1.6;color:#54708d;overflow-wrap:anywhere}
 .srm-error{color:#b42318}
 .srm-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));gap:11px;
  width:100%;padding:12px 0;border-top:1px solid #e3eaf3;align-items:start}
 .srm-form label{display:block;font-size:11px;font-weight:750;color:#4e6884}
 .srm-form label[hidden]{display:none!important}
 .srm-form select,.srm-form input,.srm-form textarea{display:block;min-width:0;width:100%;max-width:100%;margin-top:5px;padding:8px;
  border:1px solid #ceddec;border-radius:7px;font:inherit;background:#fff}
 .srm-form .wide,.srm-form .srm-primary,.srm-form .srm-help{grid-column:1/-1}
 .srm-form .srm-primary{background:#1669cc;color:#fff;border-color:#1669cc}
 .srm-help{margin:0;color:#71869c;font-size:10px}
 .srm-history{margin-top:10px;border:1px solid #e3eaf3;border-radius:8px;padding:12px;max-height:280px;overflow-y:auto;overflow-x:hidden;font-size:11px;overflow-wrap:anywhere}
 .srm-event{padding:10px 0;border-bottom:1px solid #e3eaf3;line-height:1.6}
 .srm-event strong{display:block;color:#1765a9}
 @media(max-width:1300px){.srm-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}}
 @media(max-width:920px){
  .srm-table table,.srm-table tbody{display:block;width:100%}
  .srm-table thead{display:none}
  .srm-table tbody tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;border:1px solid #dce7f2;border-radius:9px;margin:8px;padding:10px;background:#fff}
  .srm-table tbody td{display:block;width:auto!important;border:0;padding:4px 6px}
  .srm-table tbody td::before{content:attr(data-label);display:block;margin-bottom:2px;font-size:10px;font-weight:800;color:#7a90a9}
  .srm-table tbody td:first-child,.srm-table tbody td:last-child,.srm-table tbody td.srm-empty{grid-column:1/-1}
  .srm-table tbody td:first-child::before{display:none}
 }
 @media(max-width:650px){.srm-workflow{padding:11px}.srm-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
  .srm-table tbody tr{grid-template-columns:minmax(0,1fr)}.srm-table tbody td{grid-column:1/-1}}
 `;
 document.head.appendChild(st);
 $('srmRefresh').onclick=()=>void refresh();
 const selectFilter=value=>{
  filter=value;listLimit=150;
  if($('srmFilter'))$('srmFilter').value=value;
  root.querySelectorAll?.('[data-srm-filter]').forEach(card=>{
   const active=card.dataset.srmFilter===value;
   card.classList.toggle('srm-active',active);
   card.setAttribute('aria-pressed',active?'true':'false');
  });
  render();
 };
 $('srmFilter').onchange=e=>selectFilter(e.target.value);
 const search=$('srmSearch');if(search)search.oninput=e=>{listSearch=e.target.value;listLimit=150;render();};
 const reset=$('srmReset');if(reset)reset.onclick=()=>{listSearch='';if(search)search.value='';selectFilter('all');};
 const more=$('srmMore');if(more)more.onclick=()=>{listLimit+=150;render();};
 root.querySelectorAll?.('[data-srm-filter]').forEach(card=>{
  card.addEventListener('click',()=>selectFilter(card.dataset.srmFilter));
  card.addEventListener('keydown',e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();selectFilter(card.dataset.srmFilter);}
  });
 });
 $('srmClose').onclick=()=>{$('srmEditor').hidden=true;selected='';};
 $('srmEntity').onchange=e=>{entity=E.includes(e.target.value)?e.target.value:E[0];history();};
 $('srm-kind').onchange=updateForm;
 $('srm-contactTarget').onchange=updateForm;
 ['month','manager','outlet'].forEach(id=>$(id)?.addEventListener('change',render));
 window.addEventListener('dcm-action-sync-applied',render);
 window.addEventListener('dcm-srm-data-changed',render);
 window.addEventListener('dcm-sync-access-changed',authChanged);
 window.addEventListener('dcm-partner-authenticated',authChanged);
 window.addEventListener('dcm-partner-logged-out',authChanged);
 $('srmForm').onsubmit=submit;
 $('srmForm').addEventListener('input',()=>{$('srmForm').dataset.dirty='1';draft();});
 document.addEventListener('click',e=>{
  const target=e.target.closest('[data-srm-open]');
  if(target){e.preventDefault();open(target.dataset.srmOpen,target.dataset.srmEntity||'대웅제약');}
 });
 render();
 if(canHistory())void refresh();
 else show('');
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
window.DCMSRM={open,refresh,update:render};
})();

