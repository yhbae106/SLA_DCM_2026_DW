/* Aggregate only the active scope. Changing series or picking a point never fetches data. */
(()=>{
 'use strict';
 const L=window.DCMLogic, $=id=>document.getElementById(id);
 const root=$('trend'), plot=$('trendPlot'), tabs=$('trendSeries');
 if(!root||!plot||!tabs)return;
 let series='',selected='',points=[],source,scopeKey;
 const percent=r=>r==null?'—':(r*100).toFixed(1)+'%';
 function draw(){
  for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.value===series));
  const rates=points.map(({summary:s})=>series?s.byEntity[series].rate:s.rate);
  const valid=rates.filter(r=>r!=null), n=rates.length;
  if(!valid.length){plot.innerHTML='<span class="no-trend">선택한 범위에 평가 자료가 없습니다.</span>';return;}
  const lo=Math.max(0,Math.floor((Math.min(...valid,.95)-.015)*20)/20);
  const hi=Math.min(1,Math.ceil((Math.max(...valid,.95)+.015)*20)/20);
  const y=v=>100*(hi-v)/(hi-lo),x=i=>100*(i+.5)/n;
  let line='',fill='',buttons='';
  points.forEach(({month:m,continuous},i)=>{
   const r=rates[i],a=x(i),b=r==null?50:y(r),label=Number(m.slice(5))+'월';
   if(r!=null){
    if(continuous&&rates[i-1]!=null){
     const prev=x(i-1),h=y(rates[i-1]);
     line+='M'+prev+' '+h+'L'+a+' '+b;
     fill+='M'+prev+' 100V'+h+'L'+a+' '+b+'V100Z';
    }
   }
   buttons+='<button type="button" value="'+m+'" aria-label="'+m+' '+(series||'전체')+' 연동률 '+(r==null?'미평가':percent(r))+' 기준월 선택" aria-pressed="'+(m===selected)+'" style="--y:'+b+'%"><b>'+percent(r)+'</b>'+(r==null?'':'<i></i>')+'<span>'+label+'</span></button>';
  });
  plot.innerHTML='<div class="plot-grid"><div class="goal-line" style="top:'+y(.95)+'%"><span>95%</span></div>'+
   '<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="wash" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".17"/><stop offset="1" stop-color="currentColor" stop-opacity=".02"/></linearGradient></defs>'+
   '<path fill="url(#wash)" d="'+fill+'"/><path fill="none" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke" d="'+line+'"/></svg>'+buttons+'</div>';
 }
 function update(rows,cur,manager,outlet,summary){
  const gap=summary.evaluated?Math.max(0,Math.ceil(95*summary.evaluated/100)-summary.O):null;
  $('goalText').textContent=gap==null?'평가 자료 없음':gap?'추가 '+gap.toLocaleString()+'건 필요':'목표 달성';
  $('goalMeter').style.width=(summary.rate||0)*100+'%';
  const key=JSON.stringify([manager,outlet]);
  if(source!==rows||scopeKey!==key){
   source=rows;scopeKey=key;
   const groups=new Map();
   for(const r of rows){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.month))continue;
    if(!groups.has(r.month))groups.set(r.month,[]);
    if((!manager||manager==='전체'||r.manager===manager)&&(!outlet||outlet==='전체'||r.outlet===outlet))groups.get(r.month).push(r);
   }
   let prior;
   sourceMonths=[...groups.keys()].sort().map(month=>{
    const id=Number(month.slice(0,4))*12+Number(month.slice(5)),continuous=id===prior+1;prior=id;
    return {month,continuous,summary:L.summarize(groups.get(month))};
   });
  }
  selected=cur;
  const i=sourceMonths.findIndex(p=>p.month===cur);
  const start=Math.max(0,Math.min(i,sourceMonths.length-6));
  points=sourceMonths.slice(start,start+6);
  $('trendRange').textContent=points.length?[...new Set([points[0].month,points.at(-1).month])].join(' – '):'';
  draw();
 }
 let sourceMonths=[];
 tabs.onclick=e=>{const b=e.target.closest('button');if(!b||b.value===series)return;series=b.value;draw();};
 plot.onclick=e=>{
  const b=e.target.closest('button'),m=$('month');
  if(!b||!m||m.value===b.value)return;
  const keepFocus=document.activeElement===b;
  m.value=b.value;
  m.dispatchEvent(new Event('change',{bubbles:true}));
  if(keepFocus)plot.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
 };
 window.DCMTrend={update,clear(){
  series='';source=null;points=[];sourceMonths=[];selected='';
  $('trendRange').textContent='';$('goalText').textContent='—';$('goalMeter').style.width='0';draw();
 }};
})();
