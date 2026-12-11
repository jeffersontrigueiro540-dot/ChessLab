// Offline prototype: train one legal-move prediction model per named player.
 // Usage: node train-legends.mjs "Bobby Fischer" ./pgn/fischer.pgn ./pgn/world1972.pgn
 // Outputs a compact model + held-out accuracy; not an engine-strength test.
import {Chess} from 'chess.js';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const [player,...files]=process.argv.slice(2);
if(!player||!files.length)throw Error('Usage: node train-legends.mjs "Player name" FILE.pgn [...]');
const normalize=x=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z ]/g,' ').trim().split(/\s+/);
const target=normalize(player);
const match=x=>{const a=normalize(x||'');return target.length===1?a.includes(target[0]):a.includes(target.at(-1))&&a.some(t=>t===target[0]||(t.length===1&&t===target[0][0]))};
const vals={p:1,n:3,b:3,r:5,q:9,k:0};
const central=new Set(['d4','d5','e4','e5']),near=new Set(['c3','d3','e3','f3','c4','d4','e4','f4','c5','d5','e5','f5','c6','d6','e6','f6']);
const features=(m,material,ply)=>[
 Number(/[+#]/.test(m.san)),Number(!!m.captured),Number(central.has(m.to)),Number(m.san.startsWith('O-O')),Number(material<30&&!!m.captured),Number(['n','b','r'].includes(m.piece)&&near.has(m.to)),Number(material<30&&m.piece==='p'),Number(m.piece==='p'),Number(m.piece==='q'),Number(m.piece==='r'),Number(m.piece==='n'),Number(m.piece==='b'),Number(ply<20&&['n','b'].includes(m.piece)&&/[18]$/.test(m.from)),Number(!!m.promotion),m.captured?(vals[m.captured]-vals[m.piece])/9:0
];
const key=m=>m.from+m.to+(m.promotion||'');
const digest=x=>createHash('sha256').update(x).digest('hex');
const unique=new Set(),training=[],holdout=[];let scanned=0,invalid=0,duplicates=0,matched=0,positions=0;
for(const file of files){
 const raw=await readFile(file,'utf8');
 for(const block of raw.split(/(?=^\s*\[Event\s+")/m)){
  if(!block.includes('[Event '))continue;scanned++;
  const c=new Chess();try{c.loadPgn(block,{strict:false})}catch{invalid++;continue}
  const h=c.getHeaders(),w=match(h.White),b=match(h.Black);if(w===b)continue;
  const hist=c.history({verbose:true});if(!hist.length)continue;
  const id=digest([h.White,h.Black,h.Date,h.Result,hist.map(key).join(' ')].join('|'));if(unique.has(id)){duplicates++;continue}unique.add(id);matched++;
  const examples=[];for(let i=0;i<hist.length;i++){
   const m=hist[i];if(m.color!==(w?'w':'b'))continue;
   const pos=new Chess(m.before),legal=pos.moves({verbose:true});if(legal.length<2)continue;
   const label=legal.findIndex(x=>key(x)===key(m));if(label<0)continue;
   const material=pos.board().flat().filter(Boolean).reduce((n,p)=>n+vals[p.type],0);
   examples.push({x:legal.map(x=>features(x,material,i)),label});positions++;
  }
  // Split entire games before training, deterministic 80/20 split.
  (parseInt(id.slice(0,8),16)%5===0?holdout:training).push(...examples);
 }
}
if(!training.length||!holdout.length)throw Error('Need more independent games for train and holdout sets');
const dim=training[0].x[0].length,W=Array(dim).fill(0);
function scores(e){return e.x.map(x=>x.reduce((s,v,i)=>s+v*W[i],0))}
for(let epoch=0;epoch<8;epoch++){
 const lr=.04/(1+epoch*.6);
 for(const e of training){const z=scores(e),max=Math.max(...z),prob=z.map(v=>Math.exp(v-max)),sum=prob.reduce((a,b)=>a+b,0);
  for(let d=0;d<dim;d++){const expected=e.x.reduce((s,x,i)=>s+x[d]*prob[i]/sum,0);W[d]+=lr*(e.x[e.label][d]-expected-.001*W[d])}
 }
}
function evaluate(set){let top1=0,top3=0,uniform=0;for(const e of set){const ranked=scores(e).map((s,i)=>({s,i})).sort((a,b)=>b.s-a.s);top1+=Number(ranked[0].i===e.label);top3+=Number(ranked.slice(0,3).some(x=>x.i===e.label));uniform+=1/e.x.length}return {positions:set.length,top1:top1/set.length,top3:top3/set.length,uniformBaseline:uniform/set.length}}
const report={player,method:'legal move feature softmax, whole-game held-out split',sources:files,scanned,matched,invalid,duplicates,positions,training:evaluate(training),holdout:evaluate(holdout),weights:W,limitations:'Only coarse features; no engine evaluation or exact style replication. Input archives must be lawfully obtained and names reviewed for aliases.'};
await mkdir('models',{recursive:true});const path='models/'+player.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.json';await writeFile(path,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
