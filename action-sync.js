(()=>{
'use strict';
const localStorage=window.DCDW?.storage||globalThis.localStorage;
const CFG=window.DCM_ACTION_SYNC||{}, REASONS=window.DCM_ACTION_REASONS||{};
const ACTION_KEY='dcm-dashboard-v10-actions';
const DATA_KEY='dcm-dashboard-v8-data';
const EDITOR_KEY='dcm-action-sync-editor';
const LEGACY_TOKEN_KEY='dcm-action-sync-key';
const OLD_SECRETS=['dcm-action-sync-session-token','dcm-action-sync-session-editor','dcm-sync-editor-pin-session','dcm-action-sync-last-remote'];
const RISK_HASH_KEY='dcm-action-sync-risk-hash';
const AUTH_BUILD='20261216-editor-session-v1';
const REASON_SCHEMA_KEY='dcm-action-reason-schema-v2';
const REQUIRED_API_VERSION='20261008-seven-reasons-fast-v3';
const PENDING_KEY='dcm-action-master-pending-v1';
const ACTIVE_ACTION_FIELDS=['reasonCode','plan','status'];
const storageTarget=window.DCDW?localStorage:Storage.prototype;
const originalSetItem=storageTarget.setItem;
let suppressSync=false,pollTimer=null,snapshotTimer=null,lastMeta=null,lastPullAt=0,lastEditAt=0,syncBroken=false,serverReady=false,flushingPending=false,signedIn=false,loginBusy=false,lastRevision=null,revisionSupported=false;
// Keep the bearer only in this page. The password is used once and never persisted.
let session=null,expiryTimer=null,editableKeys=new Set(),manualPending=false,lastDashboardRevision=null;
let authGeneration=0,actionEpoch=0,pullTask=null;
const activeRequests=new Set();
let revisionBusy=false,revisionRetryAt=0,revisionFailures=0;
function retireSession(){
 clearTimeout(expiryTimer);expiryTimer=null;editableKeys.clear();lastRevision=lastDashboardRevision=null;revisionSupported=false;
 revisionBusy=false;revisionRetryAt=0;revisionFailures=0;authGeneration++;actionEpoch++;activeRequests.forEach(c=>c.abort());activeRequests.clear();clearTimeout(snapshotTimer);snapshotTimer=null;pullTask=null;flushingPending=false;loginBusy=false;}
function retiredRequest(){const e=Error('종료된 세션의 요청입니다.');e.stale=true;return e;}
function validateActions(rows){
 if(!Array.isArray(rows))throw Error('공용 조치 목록의 형식을 확인할 수 없습니다.');
 const keys=new Set();for(const a of rows){
  if(!a||typeof a.key!=='string'||a.key.split('|||').length!==2||a.key.split('|||').some(v=>!v.trim())||keys.has(a.key))throw Error('공용 조치 목록에 잘못되거나 중복된 거래처가 있습니다.');
  if(a.status!=null&&!['','TODO','IN_PROGRESS','WAITING','DONE'].includes(a.status))throw Error('공용 조치 상태를 확인할 수 없습니다.');
  keys.add(a.key);
 }
 return rows;
}
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>'\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','\"':'&quot;'}[c]));
function endpoint(){return String(CFG.endpoint||'').trim();}
function masterPassword(){return window.DCMMasterSync?.isMaster?.()?sessionStorage.getItem('dcm-dashboard-master-password')||'':'';}
function hasReadAuth(){return !!masterPassword()||!!session;}
function editor(){return masterPassword()?'마스터':session?.editor||localStorage.getItem(EDITOR_KEY)||'';}
function canEditFor(_manager,key){
 // Public rows have no manager name. A blank name never grants permission.
 return signedIn&&serverReady&&(!!masterPassword()||!!session&&editableKeys.has(key));
}
function updateEditAccess(){window.dispatchEvent(new CustomEvent('dcm-sync-access-changed',{detail:{connected:signedIn}}));}
function hash(v){try{return JSON.stringify(v||[]);}catch(e){return ''}}
function getLocalActions(){try{const x=JSON.parse(localStorage.getItem(ACTION_KEY));return Array.isArray(x)?x:[];}catch(e){return []}}
function migrateRetiredReason08(){
  const actions=getLocalActions(),pending=allPending();let changed=false,pendingChanged=false;
  actions.forEach(a=>{if(a?.reasonCode==='08'){a.reasonCode='05';changed=true;}});
  pending.forEach(a=>{if(a?.reasonCode==='08'){a.reasonCode='05';pendingChanged=true;}});
  if(changed){suppressSync=true;originalSetItem.call(localStorage,ACTION_KEY,JSON.stringify(actions));suppressSync=false;}
  if(pendingChanged)originalSetItem.call(localStorage,PENDING_KEY,JSON.stringify(pending));
}
function migrateLegacyLocalReasons(){
 if(localStorage.getItem(REASON_SCHEMA_KEY)==='1')return;
 const map={'01':'01','02':'04','03':'03','04':'03','05':'06','06':'05','07':'','08':'03','09':'','99':''};
 const actions=getLocalActions();let changed=false;
 actions.forEach(a=>{const old=String(a?.reasonCode||'');if(old&&Object.prototype.hasOwnProperty.call(map,old)){const next=map[old];if(next!==old){a.reasonCode=next;changed=true;}}});
 if(changed){suppressSync=true;originalSetItem.call(localStorage,ACTION_KEY,JSON.stringify(actions));suppressSync=false;}
 localStorage.setItem(REASON_SCHEMA_KEY,'1');
}
function getData(){let rows=[];try{const x=JSON.parse(localStorage.getItem(DATA_KEY));if(Array.isArray(x)&&x.length)rows=x;}catch(e){}if(!rows.length){try{rows=window.DCM_BASE_DATA||[];}catch(e){rows=[];}}return rows;}
function rowKey(r){return `${r.outlet}|||${r.businessNo}`;}
function months(data){return [...new Set(data.map(r=>r.month).filter(Boolean))].sort();}
function currentMonth(data){return $('month')?.value||months(data).slice(-1)[0]||null;}
function scoped(data,m){const manager=$('manager')?.value||'전체',outlet=$('outlet')?.value||'전체';return data.filter(r=>r.month===m&&(manager==='전체'||r.manager===manager)&&(outlet==='전체'||r.outlet===outlet));}
function stableActions(actions){return (actions||[]).map(a=>({key:a.key||'',priority:a.priority||'',businessName:a.businessName||'',outlet:a.outlet||'',manager:a.manager||'',aging:a.aging||'',reasonCode:a.reasonCode||'',plan:a.plan||'',dueDate:a.dueDate||'',status:a.status||'TODO',modifiedBy:a.modifiedBy||'',updatedAt:a.updatedAt||'',partnerAction:a.partnerAction||null})).sort((a,b)=>String(a.key).localeCompare(String(b.key)));}
function actionHash(actions){return hash(stableActions(actions));}
function editableSig(a){return hash([a?.reasonCode||'',a?.plan||'',a?.status||'TODO']);}
function setStatus(text,state='idle',meta){const el=$('ctSyncStatus');if(!el)return;el.className=`ct-sync-status ${state}`;el.textContent=text;if(meta!==undefined){lastMeta=meta;const m=$('ctSyncMeta');if(m)m.textContent=meta||'';}}

function renderLoginUI(){
 const field=$('ctSyncPassword'),name=$('ctSyncEditor'),login=$('ctSyncConnect');
 if(field){field.hidden=signedIn;field.disabled=loginBusy||signedIn;}
 if(name){name.hidden=signedIn;name.disabled=loginBusy||signedIn;}
 if($('ctSyncIdentity')){
  $('ctSyncIdentity').hidden=!signedIn;
  $('ctSyncIdentity').textContent=signedIn?editor():'';
 }
 if(login){login.textContent=loginBusy?'확인 중…':signedIn?(masterPassword()?'마스터 종료':'로그아웃'):'로그인';login.disabled=loginBusy;}
 if($('ctSyncRefresh'))$('ctSyncRefresh').hidden=!signedIn;
 if($('ctSyncSavePending')){
  $('ctSyncSavePending').hidden=!signedIn||!pendingEdits().length;
  $('ctSyncSavePending').disabled=!serverReady||flushingPending;
 }
 $('ctSyncBar')?.querySelector('.ct-sync-dot')?.classList.toggle('connected',signedIn);
}
function releaseSession(){
 const id=session?.id;session=null;
 if(!id||!endpoint())return;
 // Never let a delayed logout response modify a new login.
 void fetch(endpoint(),{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
  body:JSON.stringify({type:'editorLogout',session:id}),keepalive:true,cache:'no-store',credentials:'omit'}).catch(()=>{});
}
function logoutSync(reason='로그아웃했습니다.',expired=false){
 const hadSession=!!session;
 // An expiry may occur before blur commits the focused plan. Stage it first.
 const focus=document.activeElement;
 if(hadSession&&focus?.matches?.('#ctActionBody input[data-allx-field="plan"]')&&focus.value!==focus.defaultValue)
  focus.dispatchEvent(new Event('change',{bubbles:true}));
 retireSession();
 if(expired)session=null;else releaseSession();
 if($('ctSyncPassword'))$('ctSyncPassword').value='';
 signedIn=false;serverReady=false;syncBroken=false;manualPending=false;
 if(hadSession&&window.DCDW&&!window.DCDW.private){
  // Drop this page's in-memory shared data, keeping the separate draft queue.
  localStorage.removeItem(ACTION_KEY);
  window.dispatchEvent(new CustomEvent('dcm-action-sync-applied',{detail:{actions:[]}}));
 }
 renderLoginUI();updateEditAccess();
 setStatus(reason,expired?'error':'idle','수정자 이름과 개인 비밀번호로 로그인하세요.');
}
function checkVersion(json){
 if(json.version!==REQUIRED_API_VERSION||json.build!==AUTH_BUILD)throw Error('서버 업데이트를 확인해 주세요. 개인 로그인은 새 버전에서 사용할 수 있습니다.');
}
async function signInFromButton(){
 if(loginBusy)return;
 if(signedIn){if(masterPassword())window.DCMMasterSync.logout();else logoutSync();return;}
 const name=$('ctSyncEditor'),field=$('ctSyncPassword'),who=String(name?.value||'').trim();
 if(!who||!field?.value){
  setStatus(!who?'수정자 이름을 입력하세요.':'개인 비밀번호를 입력하세요.','error','');
  (!who?name:field)?.focus();return;
 }
 retireSession();const ticket=authGeneration;
 loginBusy=true;syncBroken=false;serverReady=false;renderLoginUI();setStatus('로그인 확인 중…','working','');
 try{
  const request=post({type:'editorLogin',editor:who,password:field.value});
  field.value='';
  const json=await request;
  if(ticket!==authGeneration)return;
  checkVersion(json);
  if(json.editor!==who||typeof json.session!=='string'||!/^[0-9a-f]{64}$/.test(json.session)||
    !Number.isInteger(json.expiresIn)||json.expiresIn<=0||json.expiresIn>21600)throw Error('로그인 응답을 확인할 수 없습니다.');
  const previous=localStorage.getItem(EDITOR_KEY);
  if(window.DCDW&&!window.DCDW.private){
   // Preserve pre-upgrade drafts under the last known editor. Never auto-send them.
   const old=allPending();
   if(old.some(a=>!a.pendingEditor))originalSetItem.call(localStorage,PENDING_KEY,JSON.stringify(old.map(a=>({...a,pendingEditor:a.pendingEditor||previous||who}))));
  }
  localStorage.setItem(EDITOR_KEY,who);
  session={id:json.session,editor:who};name.value=who;
  expiryTimer=setTimeout(()=>{if(ticket===authGeneration)logoutSync('로그인 시간이 만료되었습니다. 다시 로그인하세요.',true);},json.expiresIn*1000);
  signedIn=true;manualPending=pendingEdits().length>0;
  renderLoginUI();void pullRemote(true);
 }catch(e){
  if(ticket!==authGeneration||e.stale)return;
  signedIn=false;serverReady=false;releaseSession();
  const msg=e.status===404?'Apps Script 배포 주소 오류':/공유키|DCM_SYNC_KEY/.test(e.message)?'서버 업데이트가 필요합니다.':'로그인 실패';
  setStatus(msg,'error',/공유키|DCM_SYNC_KEY/.test(e.message)?'관리자에게 공용 Sync 서버 배포를 요청하세요.':e.message);
 }finally{if(ticket===authGeneration){loginBusy=false;renderLoginUI();if(!signedIn)field.focus();}}
}
function installUI(){
 const board=[...document.querySelectorAll('.ct-panel')].find(x=>x.querySelector('h2')?.textContent.includes('Action Board'));
 if(!board||$('ctSyncBar'))return;
 const head=board.querySelector('.section-head');if(!head)return;
 const wrap=document.createElement('div');wrap.id='ctSyncBar';wrap.className='ct-sync-bar';
 const opts=(CFG.editors||[]).map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');
 wrap.innerHTML='<span class="ct-sync-title"><span class="ct-sync-dot"></span><strong>공용 Sync</strong></span>'+
 (opts?'<select id="ctSyncEditor" aria-label="수정자 선택"><option value="">수정자 선택</option>'+opts+'</select>':'<input id="ctSyncEditor" aria-label="수정자 이름" placeholder="수정자 이름" autocomplete="username" maxlength="40" spellcheck="false">')+
 '<input id="ctSyncPassword" type="password" autocomplete="current-password" spellcheck="false" placeholder="개인 비밀번호" aria-label="개인 비밀번호">'+
 '<span id="ctSyncIdentity" hidden></span>'+
 '<button type="button" class="ct-btn ct-sync-primary" id="ctSyncConnect">로그인</button>'+
 '<button type="button" class="ct-btn" id="ctSyncRefresh" hidden>새로고침</button>'+
 '<button type="button" class="ct-btn" id="ctSyncSavePending" hidden>미전송 저장</button>'+
 '<span id="ctSyncStatus" class="ct-sync-status idle" role="status" aria-live="polite">로그인 필요</span>'+
 '<small id="ctSyncMeta" class="ct-sync-meta"></small>';
 head.appendChild(wrap);
 const name=$('ctSyncEditor'),field=$('ctSyncPassword');
 name.value=editor();
 name.addEventListener('change',()=>{if(!signedIn&&!loginBusy)field.value='';});
 name.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();field.focus();}});
 $('ctSyncConnect').addEventListener('click',signInFromButton);
 field.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();void signInFromButton();}});
 $('ctSyncRefresh').addEventListener('click',()=>{if(signedIn)void pullRemote(true);});
 $('ctSyncSavePending').addEventListener('click',async()=>{
  if(!signedIn||!serverReady)return;
  const ticket=authGeneration;
  const saved=await flushPendingEdits(true);
  if(ticket!==authGeneration)return;
  if(saved)await pullRemote(true);
  renderLoginUI();
 });
 renderLoginUI();
}
function syncReasonOptions(){
 document.querySelectorAll('#ctActionBody select[data-field="reasonCode"],#ctActionBody select[data-allx-field="reasonCode"]').forEach(sel=>{
   const cur=sel.value;
   const html=['<option value="">원인 선택</option>',...Object.entries(REASONS).map(([k,v])=>`<option value="${esc(k)}">${esc(k)} ${esc(v)}</option>`)].join('');
   if(sel.dataset.reasonHtml!==html){sel.innerHTML=html;sel.dataset.reasonHtml=html;if(cur&&!Object.prototype.hasOwnProperty.call(REASONS,cur))sel.add(new Option(cur+' (이전 원인)',cur));sel.value=cur;}
 });
}
function allRiskRows(){
 const L=window.DCMLogic;if(!L)return [];
 const E=L.E||[],data=getData(),cur=currentMonth(data);if(!cur)return [];
 const ms=months(data),idx=ms.indexOf(cur),prev=idx>0?ms[idx-1]:null,curr=scoped(data,cur),prior=prev?scoped(data,prev):[];
 const pmap=new Map(prior.map(r=>[rowKey(r),r])),ch=L.compare(prior,curr),o2x=new Set((ch.oToX||[]).map(x=>`${x.outlet}|||${x.businessNo}|||${x.entity}`)),currentKeys=new Set(curr.map(rowKey));
 const by=new Map();data.filter(r=>ms.includes(r.month)&&r.month<=cur).forEach(r=>{const k=rowKey(r);if(!by.has(k))by.set(k,{});by.get(k)[r.month]=r;});
 const localMap=new Map(getLocalActions().map(a=>[a.key,a]));
 const out=[];
 by.forEach(hist=>{
   const r=hist[cur],k=r&&rowKey(r);if(!r||!currentKeys.has(k)||!E.some(e=>L.normStatus(r.statuses?.[e])==='X'))return;
   let streak=0,score=0,xCount=0;
   E.forEach(e=>{const n=L.consecutiveX(cur,m=>hist[m]?.statuses?.[e]);streak=Math.max(streak,n);if(L.normStatus(r.statuses?.[e])!=='X')return;xCount++;score+=2;if(n>=2)score+=3*Math.min(n-1,3);if(o2x.has(`${r.outlet}|||${r.businessNo}|||${e}`))score+=4;if(!L.normStatus(pmap.get(k)?.statuses?.[e]))score+=2;});
   const existing=localMap.get(k)||{};
   out.push({...existing,key:k,outlet:r.outlet||'',businessNo:r.businessNo||'',priority:score>=12?'P1':score>=7?'P2':'P3',businessName:r.businessName||'',manager:r.manager||'',aging:`${streak}M`,reasonCode:existing.reasonCode||'',plan:existing.plan||'',dueDate:existing.dueDate||'',status:existing.status||'TODO',modifiedBy:existing.modifiedBy||'',score,xCount});
 });
 return out.sort((a,b)=>b.score-a.score||b.xCount-a.xCount||String(a.businessName).localeCompare(String(b.businessName),'ko'));
}
function observeBoard(){
 const root=$('ctActionBody');if(root){
   const obs=new MutationObserver(()=>syncReasonOptions());obs.observe(root,{childList:true,subtree:true});
   root.addEventListener('change',()=>{lastEditAt=Date.now();},{capture:true});
 }
 syncReasonOptions();
 ['manager','outlet','month'].forEach(id=>$(id)?.addEventListener('change',()=>scheduleRiskSnapshot(900,false)));
 window.addEventListener('dcm-dashboard-data-committed',e=>{if(e.detail?.source==='excel')scheduleRiskSnapshot(100,false);});
}
function enrichActions(actions){
  // Resolve metadata from underlying merchant records, not from 9-/13-column DOM positions.
  const data=getData(),month=currentMonth(data),current=new Map(scoped(data,month).map(r=>[rowKey(r),r]));
  const risks=new Map(allRiskRows().map(r=>[r.key,r]));
  return (actions||[]).map(a=>{
    const record=current.get(a.key),risk=risks.get(a.key),metadata={};
    if(record){
      metadata.businessName=record.businessName||'';
      metadata.outlet=record.outlet||'';
      metadata.businessNo=record.businessNo||'';
      metadata.manager=record.manager||'';
    }
    if(risk){metadata.priority=risk.priority||'';metadata.aging=risk.aging||'';}
    return {...a,...metadata,modifiedBy:editor()};
  });
}
async function post(payload){
 const loggingIn=payload.type==='editorLogin';
 if(!endpoint()||(!loggingIn&&!hasReadAuth()))throw new Error(!endpoint()?'Apps Script URL 미설정':'먼저 공용 Sync에 로그인해 주세요.');
 if(payload.type==='save'&&!serverReady)throw new Error('공용 연결이 확인되지 않아 변경 내용을 보관합니다.');
 const ticket=authGeneration,identity=session,master=masterPassword(),controller=new AbortController();
 const timeout=['editorLogin','actionRevision'].includes(payload.type)?12000:payload.type==='load'?30000:24000;
 const timer=setTimeout(()=>controller.abort(),timeout);activeRequests.add(controller);
 const check=()=>{if(ticket!==authGeneration||identity!==session||master!==masterPassword())throw retiredRequest();};
 try{
  const body=loggingIn?payload:master?{...payload,masterPassword:master}:{...payload,session:identity.id};
  const res=await fetch(endpoint(),{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body),signal:controller.signal,credentials:'omit',cache:'no-store'});
  check();if(!res.ok){const error=new Error(res.status===404?'HTTP 404 · Google Apps Script 배포 URL이 유효하지 않습니다':'HTTP '+res.status);error.status=res.status;throw error;}
  let json;try{json=await res.json();}catch(_){throw new Error('공용 저장소 응답을 읽지 못했습니다. 다시 조회해 주세요.');}
  check();
  if(json?.ok!==true){
   if(json?.code==='SESSION_EXPIRED'&&session){
    logoutSync('로그인이 만료되었습니다. 미전송 내용은 보관됩니다.',true);throw retiredRequest();
   }
   if(json?.code==='ACCESS_DENIED'&&session){editableKeys.clear();updateEditAccess();revisionSupported=false;}
   throw new Error(json?.error||'Sync 실패');
  }
  if(window.DCDW&&!window.DCDW.private){
   delete json.updatedBy;
   for(const item of [...(Array.isArray(json.actions)?json.actions:[]),...(Array.isArray(json.events)?json.events:[])]){
    for(const record of [item,item?.masterAction,item?.partnerAction])if(record&&typeof record==='object'){
     for(const field of ['manager','modifiedBy','owner','actor','updatedBy'])delete record[field];
    }
   }
  }
  return json;
 }catch(e){check();if(e.name==='AbortError')throw new Error('공용 저장소 응답 시간 초과 · '+timeout/1000+'초 · 연결을 확인해 주세요');throw e;}
 finally{clearTimeout(timer);activeRequests.delete(controller);}
}
function allPending(){
 try{const x=JSON.parse(localStorage.getItem(PENDING_KEY)||'[]');return Array.isArray(x)?x.map(a=>({...a,changedFields:(a.changedFields||[]).filter(f=>ACTIVE_ACTION_FIELDS.includes(f))})).filter(a=>a.changedFields.length):[];}catch(e){return [];}
}
function personalQueue(){return window.DCDW&&!window.DCDW.private;}
function pendingEdits(){return allPending().filter(a=>!personalQueue()||!a.pendingEditor||a.pendingEditor===editor());}
function writePending(map){
 const items=[...map.values()];
 if(personalQueue()){
  const who=editor();
  for(const item of items)item.pendingEditor=who;
  items.push(...allPending().filter(a=>a.pendingEditor&&a.pendingEditor!==who));
 }
 originalSetItem.call(localStorage,PENDING_KEY,JSON.stringify(items));
}
function stagePendingEdits(changes){
 const map=new Map(pendingEdits().filter(a=>a&&a.key).map(a=>[a.key,a]));
 (changes||[]).forEach(a=>{
   if(!a||!a.key)return;
   const old=map.get(a.key)||{key:a.key,changedFields:[]};
   ['outlet','businessNo','priority','businessName','manager','aging'].forEach(f=>{
     if(a[f]!==undefined)old[f]=a[f];
   });
   const fields=Array.isArray(a.changedFields)?a.changedFields:
     ACTIVE_ACTION_FIELDS.filter(f=>Object.prototype.hasOwnProperty.call(a,f));
   fields.forEach(f=>{
     if(!ACTIVE_ACTION_FIELDS.includes(f))return;
     old[f]=String(a[f]??'');
     if(!old.changedFields.includes(f))old.changedFields.push(f);
   });
   if(old.changedFields.length)map.set(a.key,old);
 });
 writePending(map);
}
function acknowledgePendingEdits(sent){
 const map=new Map(pendingEdits().filter(a=>a?.key).map(a=>[a.key,a]));
 sent.forEach(a=>{
   const current=map.get(a.key);
   if(!current)return;
   (a.changedFields||[]).forEach(f=>{
     if(String(current[f]??'')===String(a[f]??'')){
       current.changedFields=current.changedFields.filter(x=>x!==f);
       delete current[f];
     }
   });
   if(!current.changedFields.length)map.delete(a.key);
 });
 writePending(map);
}
async function flushPendingEdits(explicit=false){
 if(flushingPending||!serverReady||!signedIn)return false;
 if(manualPending&&!explicit){setStatus('미전송 수정 보관 중','working','내용을 확인하고 미전송 저장을 눌러 주세요.');return false;}
 const ticket=authGeneration;if(!pendingEdits().length)return true;
 flushingPending=true;
 try{
  let items;
  while((items=pendingEdits()).length){
   if(ticket!==authGeneration)throw retiredRequest();
   setStatus('저장 대기 '+items.length+'건 전송 중…','working');
   const enriched=enrichActions(items);
   for(const a of enriched){
    delete a.pendingEditor;
    if(!canEditFor(a.manager,a.key))throw new Error('담당 거래처만 저장할 수 있습니다. 미전송 내용을 유지합니다.');
   }
   actionEpoch++;
   const json=await post({type:'save',mode:'edit',actions:enriched});
   if(ticket!==authGeneration)throw retiredRequest();
   if(!Number.isInteger(json.changedRows)||json.changedRows<0||json.changedRows>items.length)throw Error('공용 저장 결과를 확인하지 못했습니다. 미전송 내용을 보관합니다.');
   acknowledgePendingEdits(items);actionEpoch++;
   const remaining=pendingEdits().length;
   setStatus(remaining?'새 수정 '+remaining+'건 저장 대기':'저장 확인 ✓',remaining?'working':'ok',json.updatedAt?
    '공용 마지막 수정: '+(json.updatedBy||editor())+' · '+new Date(json.updatedAt).toLocaleString('ko-KR'):'전송한 변경사항의 공용 저장을 확인했습니다.');
  }
  manualPending=false;return true;
 }catch(e){
  if(ticket===authGeneration&&!e.stale){console.warn('[DCM Action Sync] pending save failed',e);setStatus('로컬 임시보관 · 공용 저장 확인 필요','error',e.message);}
  return false;
 }finally{if(ticket===authGeneration){flushingPending=false;renderLoginUI();}}
}
async function pushChanged(actions){
 if(!actions?.length)return;
 stagePendingEdits(actions);
 if(!serverReady){
   setStatus('미전송 수정 내용 보관 중','error','공용 Sync에 다시 로그인한 후 미전송 저장을 눌러 주세요.');
   return;
 }
 await flushPendingEdits();
}

function riskSignature(snapshot){return hash((snapshot||[]).map(a=>[a.key,a.priority,a.businessName,a.outlet,a.manager,a.aging]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));}
async function pushRiskSnapshot(force=false){
 if(!masterPassword())return false;
 if(!endpoint()||!hasReadAuth()||syncBroken||!serverReady)return;
 const snapshot=allRiskRows();if(!snapshot.length)return;
 const ticket=authGeneration,sig=riskSignature(snapshot);if(!force&&sessionStorage.getItem(RISK_HASH_KEY)===sig)return;
 try{
   if(!pendingEdits().length&&!flushingPending)setStatus('거래처 목록 동기화 중…','working');
   actionEpoch++;
   const json=await post({type:'save',mode:'snapshot',actions:snapshot});
   if(ticket!==authGeneration)return;
   if(!Number.isInteger(json.changedRows)||json.changedRows<0||json.changedRows>snapshot.length)throw Error('거래처 목록 저장 결과를 확인하지 못했습니다.');
   actionEpoch++;sessionStorage.setItem(RISK_HASH_KEY,sig);
   const meta=json.updatedAt?`마지막 수정: ${json.updatedBy||'-'} · ${new Date(json.updatedAt).toLocaleString('ko-KR')}`:`Risk ${snapshot.length}건 확인`;
   if(!pendingEdits().length&&!flushingPending)setStatus(`거래처 목록 ${snapshot.length}건 동기화 확인`,'ok',meta);
 }catch(e){if(ticket!==authGeneration||e.stale)return;console.warn('[DCM Action Sync] risk snapshot failed',e);if(!pendingEdits().length&&!flushingPending)setStatus('거래처 목록 동기화 확인 필요','error',e.message);}
}
function scheduleRiskSnapshot(delay=900,force=false){if(snapshotTimer)clearTimeout(snapshotTimer);const ticket=authGeneration;snapshotTimer=setTimeout(()=>{if(ticket===authGeneration)void pushRiskSnapshot(force);},delay);}
function isEditing(){return !!document.activeElement?.closest?.('#ctActionBody')||Date.now()-lastEditAt<8000;}
function pullRemote(force=false){
 if(pullTask)return pullTask;
 installUI();
 if(!endpoint()){setStatus('Apps Script 연동 주소 미설정','error');return Promise.resolve(false);}
 if(!hasReadAuth()){setStatus('로그인 필요','idle');return Promise.resolve(false);}
 if(!force&&(syncBroken||!signedIn||document.visibilityState!=='visible'||isEditing()))return Promise.resolve(false);
 const ticket=authGeneration,epoch=actionEpoch,before=localStorage.getItem(ACTION_KEY);
 const task=(async()=>{
  try{
   setStatus('공용 조치 데이터 확인 중…','working');
   const json=await post({type:'load'});if(ticket!==authGeneration)return false;
   checkVersion(json);
   const remote=validateActions(json.actions);
   if(!masterPassword()){
    if(!Array.isArray(json.editableKeys)||json.editableKeys.some(k=>typeof k!=='string'||k.split('|||').length!==2))
     throw Error('편집 가능한 거래처를 확인하지 못했습니다.');
    editableKeys=new Set(json.editableKeys);
   }
   serverReady=true;syncBroken=false;signedIn=true;renderLoginUI();updateEditAccess();
   const pending=pendingEdits();
   if(pending.length){
    if(personalQueue()&&epoch===actionEpoch&&!flushingPending){
     // Reapply only this account's staged fields after reload or account switching.
     const rows=new Map(remote.map(a=>[a.key,a]));
     for(const a of pending){
      const row=rows.get(a.key)||{key:a.key};
      for(const field of a.changedFields)row[field]=a[field];
      rows.set(a.key,row);
     }
     const merged=[...rows.values()];
     lastRevision=json.revision;lastDashboardRevision=json.dashboardRevision;revisionSupported=json.revision!==undefined;
     originalSetItem.call(localStorage,ACTION_KEY,JSON.stringify(merged));
     window.dispatchEvent(new CustomEvent('dcm-action-sync-applied',{detail:{actions:merged}}));
    }
    setStatus('연결됨 · 미전송 수정 '+pending.length+'건 보존','working','내용을 확인하고 미전송 저장을 눌러 주세요.');return true;
   }
   if(epoch!==actionEpoch||localStorage.getItem(ACTION_KEY)!==before||flushingPending){setStatus('조회 중 변경한 내용 유지','working','다음 새로고침에서 최신 공용 자료를 다시 확인합니다.');return true;}
   if(Object.prototype.hasOwnProperty.call(json,'revision')){lastRevision=json.revision;lastDashboardRevision=json.dashboardRevision;revisionSupported=true;}
   const rHash=actionHash(remote),lHash=actionHash(getLocalActions());
   const meta='조회 확인: '+new Date().toLocaleString('ko-KR')+(json.updatedAt?' · 공용 마지막 수정: '+(json.updatedBy||'-')+' · '+new Date(json.updatedAt).toLocaleString('ko-KR'):'');
   if(rHash!==lHash){
    if(isEditing()&&!force){setStatus('새 공용 데이터 있음 · 작성 내용 유지','working',meta);return true;}
    originalSetItem.call(localStorage,ACTION_KEY,JSON.stringify(remote));
    window.dispatchEvent(new CustomEvent('dcm-action-sync-applied',{detail:{actions:remote}}));
   }
   lastPullAt=Date.now();setStatus(remote.length?'공용 조치 데이터 조회 확인':'공용 조치 데이터 0건 확인','ok',meta);syncReasonOptions();return true;
  }catch(e){
   if(ticket!==authGeneration||e.stale)return false;
   console.warn('[DCM Action Sync] load failed',e);serverReady=false;
   if(e.status===404)syncBroken=true;
   setStatus(e.status===404?'Apps Script 배포 주소 오류':'공용 조회 실패 · 이전 자료 유지','error',e.message);
   renderLoginUI();updateEditAccess();return false;
  }
 })();
 pullTask=task;task.finally(()=>{if(ticket===authGeneration&&pullTask===task)pullTask=null;});return task;
}
storageTarget.setItem=function(k,v){
 if(this!==localStorage||k!==ACTION_KEY||suppressSync){originalSetItem.call(this,k,v);return;}
 const before=getLocalActions();originalSetItem.call(this,k,v);
 try{
   const after=JSON.parse(v);if(!Array.isArray(after))return;
   const beforeMap=new Map(before.map(a=>[a.key,a]));
   const fields=ACTIVE_ACTION_FIELDS;
   const changed=after.filter(a=>a?.key).map(a=>{
     const old=beforeMap.get(a.key),changedFields=fields.filter(f=>{
       const v=a[f]??(f==='status'?'TODO':''),p=old?.[f]??(f==='status'?'TODO':'');
       return String(v)!==String(p);
     });
     return changedFields.length?{...a,changedFields}:null;
   }).filter(Boolean);
   if(changed.length){lastEditAt=Date.now();actionEpoch++;stagePendingEdits(changed);renderLoginUI();const ticket=authGeneration;setTimeout(()=>{if(ticket===authGeneration)void flushPendingEdits();},80);}
 }catch(e){}
};
async function checkRevision(){
 if(revisionBusy||Date.now()<revisionRetryAt||navigator.onLine===false||!signedIn||!serverReady||!hasReadAuth()||document.visibilityState!=='visible'||isEditing())return;
 const generation=authGeneration;revisionBusy=true;
 try{
  const json=await post({type:'actionRevision'});
  if(generation!==authGeneration)return;
  revisionFailures=0;revisionRetryAt=0;
  if(json.version!==REQUIRED_API_VERSION)return;
  if(!revisionSupported||json.revision!==lastRevision||json.dashboardRevision!==lastDashboardRevision){await pullRemote(false);}
 }catch(e){if(generation===authGeneration&&!e.stale){revisionRetryAt=Date.now()+Math.min(300000,30000*2**Math.min(revisionFailures++,4));console.warn('[DCM Action Sync] revision check failed',e);}}
 finally{if(generation===authGeneration)revisionBusy=false;}
}
function start(){
 // Preserve historic user-selected reason codes; remapping is not safe without server mapping.
 migrateRetiredReason08();
 // Ignore and remove all credentials used by the old two-step client.
 globalThis.localStorage.removeItem(LEGACY_TOKEN_KEY);
 for(const key of OLD_SECRETS)sessionStorage.removeItem(key);
 installUI();observeBoard();
 function connectMaster(){
  if(!masterPassword())return;
  retireSession();releaseSession();signedIn=true;serverReady=false;manualPending=pendingEdits().length>0;
  if($('ctSyncPassword'))$('ctSyncPassword').value='';
  renderLoginUI();void pullRemote(true);
 }
 if(masterPassword())connectMaster();
 else setStatus('로그인 필요','idle','개인 비밀번호로 로그인하면 담당 거래처를 수정할 수 있습니다.');
 if(pollTimer)clearInterval(pollTimer);const poll=Math.max(30000,Number(CFG.pollMs)||30000);pollTimer=setInterval(()=>checkRevision(),poll);
 window.addEventListener('dcm-master-authenticated',connectMaster);
 window.addEventListener('pagehide',e=>{if(!e.persisted&&session){retireSession();releaseSession();}});
 window.addEventListener('dcm-master-logged-out',()=>{logoutSync('마스터 모드가 종료되었습니다.');});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-lastPullAt>poll)void checkRevision();});
 window.addEventListener('online',()=>{revisionRetryAt=0;void checkRevision();});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(start,100),{once:true});else setTimeout(start,100);
window.DCMActionSync={pull:()=>pullRemote(true),push:()=>flushPendingEdits(),pushRisk:()=>pushRiskSnapshot(true),allRisk:()=>allRiskRows(),srmRows:()=>getData(),srmActions:()=>getLocalActions(),canEditFor,editorName:()=>editor(),isConnected:()=>signedIn,srmRequest:payload=>{
 if(!['srmList','srmAppend'].includes(payload?.type)||payload.scope!=='master')return Promise.reject(Error('지원하지 않는 협의 요청입니다.'));
 return post(payload);
},reasons:REASONS};
})();

