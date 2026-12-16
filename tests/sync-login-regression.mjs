import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync('action-sync.js','utf8');
const hook='window.DCMActionSync={';
assert.ok(source.includes(hook));
const injected=source.replace(hook,
 'window.__syncHarness={start,signInFromButton,pullRemote,logoutSync,renderLoginUI,pendingEdits};\n'+hook);

class Store{
 constructor(){this.map=new Map();}
 getItem(key){return this.map.has(key)?this.map.get(key):null;}
 setItem(key,value){this.map.set(key,String(value));}
 removeItem(key){this.map.delete(key);}
}
const localStorage=new Store(),sessionStorage=new Store();
localStorage.setItem('dcm-action-sync-editor','정직한');
localStorage.setItem('dcm-action-sync-key','stale-old-browser-key');
sessionStorage.setItem('dcm-action-sync-session-token','legacy-key');
sessionStorage.setItem('dcm-sync-editor-pin-session','old-pin');

const nodes=new Map();
const createNode=id=>({
 id,value:'',textContent:'',innerHTML:'',className:'',hidden:false,disabled:false,
 dataset:{},events:new Map(),classList:{toggle(){},add(){},remove(){}},
 addEventListener(name,callback){this.events.set(name,callback);},
 focus(){},
 querySelector(query){return query==='.ct-sync-dot'?createNode('dot'):null;},
 closest(){return null}
});
const get=id=>nodes.get(id)||null;
const head={appendChild(node){
 nodes.set(node.id,node);
 for(const match of node.innerHTML.matchAll(/\bid="([^"]+)"/g)){
  const n=createNode(match[1]);
  if(['ctSyncRefresh','ctSyncIdentity','ctSyncSavePending'].includes(n.id))n.hidden=true;
  nodes.set(n.id,n);
 }
}};
const board={querySelector(query){
 if(query==='h2')return {textContent:'통합 Action Board'};
 if(query==='.section-head')return head;
 return null;
}};
const document={
 readyState:'loading',visibilityState:'visible',
 activeElement:{closest(){return null;}},
 getElementById:get,
 createElement(){return createNode('')},
 querySelectorAll(query){return query==='.ct-panel'?[board]:[]},
 addEventListener(){}
};
let dispatch=null,mode='incorrect',requests=[],principal='',lastId='';
const version='20261008-seven-reasons-fast-v3',build='20261216-editor-session-v1';
const own='백제약품 대전|||123',other='다른 권역|||456';
const sandbox={window:null,document,localStorage,sessionStorage,Storage:Store,
 setTimeout(){return 1},clearTimeout(){},setInterval(){return 2},clearInterval(){},
 MutationObserver:class {observe(){}},
 AbortController:class {constructor(){this.signal={};}abort(){}},
 CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},
 fetch:async (_url,options)=>{
  const payload=JSON.parse(options.body);
  requests.push(payload);
  if(mode==='http404')return {ok:false,status:404};
  assert.equal(options.method,'POST');
  assert.equal(_url,'https://example.test/exec');
  const reply=x=>({ok:true,status:200,json:async()=>x});
  if(dispatch)return reply(dispatch(payload));
  if(mode==='legacy')return reply({ok:true,version});
  if(mode==='incorrect')return reply({ok:false,error:'수정자 이름과 개인 비밀번호를 확인해 주세요.'});
  if(mode==='expired')return reply({ok:false,code:'SESSION_EXPIRED'});
  if(payload.type==='editorLogin'){
   principal=payload.editor;lastId=(principal==='정직한'?'a':'b').repeat(64);
   return reply({ok:true,version,build,editor:principal,session:lastId,expiresIn:14400});
  }
  return reply({ok:true,version,build,actions:[],editableKeys:principal==='정직한'?[own]:[other],changedRows:1});
 },
 console:{warn(){}}
};
sandbox.window=sandbox;
sandbox.DCDW={private:false,storage:localStorage};
sandbox.DCM_ACTION_SYNC={endpoint:'https://example.test/exec',editors:[],pollMs:30000};
sandbox.DCM_ACTION_REASONS={'01':'ERP/시스템 미구축'};
sandbox.DCM_BASE_DATA=[];
sandbox.addEventListener=()=>{};
sandbox.dispatchEvent=()=>{};
vm.createContext(sandbox);
vm.runInContext(injected,sandbox);
sandbox.__syncHarness.start();
const el=id=>{
 const x=get(id);assert.ok(x,'Missing Sync UI '+id);return x;
};
assert.equal(requests.length,0,'Never silently authenticate with browser-stored legacy key');
assert.equal(localStorage.getItem('dcm-action-sync-key'),null,'Legacy key must be removed');
assert.equal(el('ctSyncConnect').textContent,'로그인');
assert.equal(get('ctSyncPinApply'),null);
assert.equal(get('ctSyncKey'),null);
assert.equal(get('ctReasonRepair'),null);
assert.equal(sessionStorage.map.size,0);
assert.equal((el('ctSyncBar').innerHTML.match(/type="password"/g)||[]).length,1);
assert.ok(!el('ctSyncBar').innerHTML.includes('임인숙'),'No public roster');
const click=async id=>el(id).events.get('click')();
const attempt=async (password,who='정직한')=>{
 el('ctSyncEditor').value=who;
 el('ctSyncPassword').value=password;
 await click('ctSyncConnect');
 assert.equal(el('ctSyncPassword').value,'');
};
const api=sandbox.DCMActionSync;
await attempt('bad');
assert.deepEqual(requests.at(-1),{type:'editorLogin',editor:'정직한',password:'bad'});
assert.match(el('ctSyncStatus').textContent,/로그인 실패/);
assert.equal(api.isConnected(),false);
mode='http404';await attempt('bad');
assert.match(el('ctSyncStatus').textContent,/배포 주소 오류/);
mode='legacy';await attempt('wrong-version');
assert.equal(api.isConnected(),false,'Do not enable an old server response');
assert.ok(!requests.some(x=>x.type==='load'));
mode='correct';await attempt('personal-password');await api.pull();
assert.equal(api.isConnected(),true);
assert.equal(el('ctSyncConnect').textContent,'로그아웃');
assert.equal(el('ctSyncPassword').hidden,true);
assert.equal(el('ctSyncEditor').disabled,true);
assert.equal(api.canEditFor('',own),true);
assert.equal(api.canEditFor('',other),false);
assert.equal(api.canEditFor('정직한',other),false);
assert.equal(api.canEditFor(''),false);
const stores=()=>JSON.stringify([...localStorage.map,...sessionStorage.map]);
assert.ok(!stores().includes('personal-password')&&!stores().includes(lastId));
assert.equal(requests.filter(x=>x.password==='personal-password').length,1);
assert.deepEqual(requests.at(-1),{type:'load',session:lastId});
await click('ctSyncConnect');
assert.deepEqual(requests.at(-1),{type:'editorLogout',session:lastId});
assert.equal(api.isConnected(),false);
assert.equal(api.canEditFor('',own),false);

const pendingKey='dcm-action-master-pending-v1',actionKey='dcm-dashboard-v10-actions';
const edit={key:own,changedFields:['plan'],plan:'보존해야 할 수정'};
localStorage.map.set(pendingKey,JSON.stringify([edit]));
requests=[];
await attempt('personal-password');await api.pull();
assert.equal(el('ctSyncSavePending').hidden,false);
assert.equal(api.srmActions()[0].plan,edit.plan);
assert.equal(await api.push(),false);
assert.ok(!requests.some(x=>x.type==='save'),'Never submit stale drafts on login');
await click('ctSyncConnect');
assert.equal(localStorage.getItem(actionKey),null);
await attempt('other-password','임인숙');await api.pull();
assert.equal(el('ctSyncSavePending').hidden,true);
assert.equal(api.srmActions().length,0);
assert.equal(api.canEditFor('',own),false);
assert.equal(api.canEditFor('',other),true);
await click('ctSyncConnect');
await attempt('personal-password');await api.pull();
assert.equal(api.srmActions()[0].plan,edit.plan);
mode='expired';await click('ctSyncSavePending');
assert.equal(api.isConnected(),false);
assert.match(el('ctSyncStatus').textContent,/만료/);
assert.equal(JSON.parse(localStorage.getItem(pendingKey))[0].plan,edit.plan);
mode='correct';await attempt('personal-password');await api.pull();
await click('ctSyncSavePending');
assert.equal(JSON.parse(localStorage.getItem(pendingKey)).length,0);
assert.equal(requests.filter(x=>x.type==='save').length,2);
for(const x of requests){
 assert.ok(!('token' in x)&&!('editorPin' in x)&&!('masterPassword' in x));
 if(x.type!=='editorLogin')assert.ok(x.session&&!('password' in x));
}
console.log('PASS SYNC LOGIN: one password, POST-only in-memory session, scope, logout/expiry, account isolation and explicit draft retry');

// Used by the Apps Script suite after both sets of unit checks. Exercise the real
// client transport and dispatcher together, using the in-memory spreadsheet only.
export async function verifyRoundTrip(post){
 await click('ctSyncConnect');requests=[];dispatch=post;
 const key='백제약품 대전|||31';
 sandbox.DCM_BASE_DATA=[{month:'2026-09',outlet:'백제약품 대전',businessNo:'31',manager:'',businessName:'검증처'}];
 await attempt('jeong-secret-1234');await api.pull();
 assert.equal(api.canEditFor('',key),true);
 assert.equal(api.canEditFor('','기타 대리점|||L'),false);
 const rows=api.srmActions(),record=rows.find(x=>x.key===key);
 assert.ok(record&&!record.manager&&!record.modifiedBy);
 record.plan='통합 저장 검증';
 localStorage.setItem(actionKey,JSON.stringify(rows));
 assert.ok(await api.push());
 assert.equal(requests.filter(x=>x.password).length,1);
 assert.equal(requests.filter(x=>x.type==='save').length,1);
 const message=await api.srmRequest({type:'srmAppend',scope:'master',entity:'대웅제약',key,
  eventType:'CONTACT',status:'OPEN',detail:'통합 검증',requestId:'client-and-server-001'});
 assert.equal(message.saved,true);
 await click('ctSyncConnect');
 assert.equal(post({type:'load',session:requests.at(-1).session}).ok,false);
 assert.equal(stores().includes('jeong-secret-1234'),false);
 // A previously authenticated master is connected automatically, without a second login.
 sandbox.DCMMasterSync={isMaster:()=>true};
 sessionStorage.setItem('dcm-dashboard-master-password','master-only-test');
 requests=[];sandbox.__syncHarness.start();await api.pull();
 assert.equal(api.canEditFor('','기타 대리점|||L'),true);
 assert.deepEqual(requests.map(x=>x.type),['load']);
 assert.equal(el('ctSyncIdentity').textContent,'마스터');
 assert.equal(el('ctSyncPassword').hidden,true);
}
