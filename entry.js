(async()=>{
 'use strict';
 const status=document.getElementById('startup'),key='dcm-dashboard-master-password';
 const endpoint=document.querySelector('meta[name="dcm-sync-endpoint"]').content;
 async function session(){
  const password=sessionStorage.getItem(key);
  if(!password)return {};
  status.textContent='마스터 자료를 확인하고 있습니다.';
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({type:'dashboardMaster',password}),signal:controller.signal,cache:'no-store'});
   if(!response.ok)throw Error('network');
   const json=await response.json();
   if(json.ok!==true){
    sessionStorage.removeItem(key);return {message:'마스터 인증을 다시 확인해 주세요.'};
   }
   if(!Array.isArray(json.data)||!json.data.length||json.rowCount!==json.data.length||
      json.data.some(r=>!r||!/^20\d\d-(0[1-9]|1[0-2])$/.test(r.month)||typeof r.manager!=='string'||
       typeof r.outlet!=='string'||typeof r.businessNo!=='string'||!r.statuses))throw Error('invalid');
   return {remote:json};
  }catch(_){return {message:'마스터 원본 조회 실패 · 공개 자료를 표시합니다.'};}
  finally{clearTimeout(timer);}
 }
 try{
  const embedded=document.getElementById('shell');
  const [shell,role]=await Promise.all([embedded?JSON.parse(embedded.textContent):fetch('dashboard-shell.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('화면을 불러올 수 없습니다.');return r.json();}),session()]);
  if(typeof shell!=='string'||!shell.startsWith('<!doctype html>'))throw Error('대시보드 화면을 확인할 수 없습니다.');
  const stamp=new URL(location.href).searchParams.get('snapshot');
  const html=shell.replace('<html lang="ko">','<html lang="ko" data-dw-role="'+(role.remote?'master':'public')+'">')
   .replace(/(data\/published-trading-months\.js\?v=)[\w-]+/,(_,prefix)=>prefix+(stamp&&/^\d{13}$/.test(stamp)?stamp:document.querySelector('meta[name="dcm-snapshot"]').content));
  // The template is a same-origin build asset. No provider data or user inputs are inserted into its HTML.
  document.open();window.DWBoot=role;document.write(html);document.close();
 }catch(e){status.textContent=e.message||'대시보드를 불러오지 못했습니다.';document.getElementById('retry').hidden=false;}
})();
