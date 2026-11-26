(()=>{
 'use strict';
 const entities=['대웅제약','대웅바이오','한올바이오'];
 function decode(snapshot){
  if(!snapshot||!Number.isFinite(Date.parse(snapshot.updatedAt))||!Number.isInteger(snapshot.rowCount)||
     !snapshot.rowCount||!Array.isArray(snapshot.merchants)||!Array.isArray(snapshot.months))throw Error('공개 원본의 형식이 다릅니다.');
  const rows=[],keys=new Set();
  for(const [month,entries] of snapshot.months){
   if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(month))throw Error('공개 자료의 기준월을 확인해 주세요.');
   for(const [index,flags] of entries){
    const merchant=snapshot.merchants[index],key=month+'|'+index;
    if(!Number.isInteger(index)||!Array.isArray(merchant)||merchant.length!==3||merchant.some(c=>typeof c!=='string')||
       !merchant[0]||!merchant[1]||!/^[OX-]{3}$/.test(flags)||keys.has(key))throw Error('월별 거래처 상세 형식이 다릅니다.');
    keys.add(key);const [outlet,businessNo,businessName]=merchant;
    rows.push({month,outlet,manager:'',businessNo,businessName,statuses:Object.fromEntries(entities.map((e,i)=>[e,flags[i]==='-'?null:flags[i]]))});
   }
  }
  if(rows.length!==snapshot.rowCount)throw Error('공개 원본의 행 수가 다릅니다.');
  return rows;
 }
 function refresh(status){
  status('공개 월별 자료 확인 중…','working');
  const before=window.DCM_PUBLISHED,script=document.createElement('script');
  return new Promise(resolve=>{
   const finish=ok=>{script.remove();resolve(ok);};
   script.onerror=()=>{status('공개 자료 조회 실패 · 이전 조회값 유지','error');finish(false);};
   script.onload=()=>{
    try{
     const latest=window.DCM_PUBLISHED;decode(latest);
     if(latest.updatedAt!==before.updatedAt&&Date.parse(latest.updatedAt)>Date.parse(before.updatedAt)){
      const url=new URL(location.href);url.searchParams.set('snapshot',String(Date.parse(latest.updatedAt)));location.assign(url.href);
     }else{
      window.DCM_PUBLISHED=before;
      status('공개 자료 확인 · '+before.rowCount.toLocaleString()+'건 · 원본 저장 '+new Date(before.updatedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}),'ok');
     }
     finish(true);
    }catch(_){window.DCM_PUBLISHED=before;status('공개 자료 검증 실패 · 이전 조회값 유지','error');finish(false);}
   };
   script.src='data/published-trading-months.js?v='+Date.now();document.head.appendChild(script);
  });
 }
 window.DCMPublished={decode,entities,refresh,previousLatest:'2026-07'};
})();
