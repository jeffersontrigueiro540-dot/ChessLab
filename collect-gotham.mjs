// Collect public standard-chess PGNs via the official Chess.com Published-Data API.
// Run offline, not on the free web service: node collect-gotham.mjs
// Resumes completed months, never requests private games, and does not train a model.
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
const base='https://api.chess.com/pub/player/gothamchess/games';
const dir='pgn/gothamchess';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
await mkdir(dir,{recursive:true});
async function get(url){
 for(let i=0;i<4;i++){
  const r=await fetch(url,{headers:{'User-Agent':'ChessLab personal chess research','Accept':'application/json'},signal:AbortSignal.timeout(30000)});
  if(r.ok)return r.json();
  if(r.status!==429&&r.status<500)throw Error('Chess.com HTTP '+r.status);
  const retry=Number(r.headers.get('retry-after'));
  await wait(Math.max(2000*2**i,Number.isFinite(retry)?retry*1000:0));
 }
 throw Error('Chess.com did not respond after retries');
}
const archives=await get(base+'/archives');
const months=(archives.archives||[]).filter(x=>typeof x==='string'&&x.startsWith(base+'/')&&/^\d{4}\/(?:0[1-9]|1[0-2])$/.test(x.slice(base.length+1)));
const manifest={player:'GothamChess',source:base,months:[],games:0};
for(const url of months){
 const month=url.slice(base.length+1).replace('/','-'),file=dir+'/'+month+'.pgn',meta=file+'.json';
 let saved;
 try{saved=JSON.parse(await readFile(meta,'utf8'));await readFile(file,'utf8')}catch{saved=null}
 const current=month===new Date().toISOString().slice(0,7);
 if(!saved||current){
  const data=await get(url);
  const games=(data.games||[]).filter(g=>g.rules==='chess'&&typeof g.pgn==='string'&&g.pgn.trim()&&[g.white?.username,g.black?.username].some(n=>n?.toLowerCase()==='gothamchess'));
  const seen=new Set(),unique=games.filter(g=>{const k=g.uuid||g.url||g.pgn;if(seen.has(k))return false;seen.add(k);return true});
  saved={month,games:unique.length,source:url,completedAt:new Date().toISOString()};
  await writeFile(file+'.tmp',unique.map(g=>g.pgn.trim()).join('\n\n')+'\n');await rename(file+'.tmp',file);
  await writeFile(meta+'.tmp',JSON.stringify(saved));await rename(meta+'.tmp',meta);
  await wait(1200);
 }
 manifest.months.push(saved);manifest.games+=saved.games;console.log(month,saved.games);
}
await writeFile(dir+'/manifest.json',JSON.stringify(manifest,null,2));
console.log('Collected '+manifest.games+' public standard-chess PGNs across '+manifest.months.length+' months. Collection is not training.');
// Existing prototype: node train-legends.mjs GothamChess pgn/gothamchess/*.pgn
// Use complete-game splits and compare accuracy by time control before deploying.
