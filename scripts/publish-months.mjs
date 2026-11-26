import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

export function buildSnapshot({updatedAt,rowCount,rows}){
 if(!Number.isFinite(Date.parse(updatedAt))||!Array.isArray(rows)||rows.length!==rowCount||!rowCount)
  throw Error('원본 저장 시각과 행 수를 확인해 주세요.');
 const keys=new Set(), index=new Map(), merchants=[], months=new Map();
 for(const cells of rows){
  if(!Array.isArray(cells)||cells.length<5||cells.length>8||
   cells.slice(0,5).some(v=>typeof v!=='string')||!/^20\d\d-(0[1-9]|1[0-2])$/.test(cells[0])||
   !cells[1]||!cells[3]||cells.slice(5).some(v=>![null,'','O','X'].includes(v)))throw Error('공개 열 형식이 다릅니다.');
  const key=JSON.stringify([cells[0],cells[1],cells[3]]);
  if(keys.has(key))throw Error('중복 월·업체·사업자번호가 있습니다.');
  keys.add(key);
  // Keep the published dataset limited to merchant details and the three linkage flags.
  const merchant=[cells[1],cells[3],cells[4]], id=JSON.stringify(merchant);
  if(!index.has(id)){index.set(id,merchants.length);merchants.push(merchant);}
  if(!months.has(cells[0]))months.set(cells[0],[]);
  const flags=[5,6,7].map(i=>cells[i]||'-').join('');
  months.get(cells[0]).push([index.get(id),flags]);
 }
 return 'window.DCM_PUBLISHED='+JSON.stringify({updatedAt,rowCount,merchants,months:[...months]})+';\n';
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const input=JSON.parse(await readFile(process.argv[2],'utf8'));
 await writeFile(new URL('../data/published-trading-months.js',import.meta.url),buildSnapshot(input));
}
