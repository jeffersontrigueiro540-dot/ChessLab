import {Chess} from 'chess.js';
import {randomBytes} from 'node:crypto';
const rooms=new Map(),limit=200;
const token=()=>randomBytes(24).toString('hex');
const code=()=>randomBytes(5).toString('hex').toUpperCase();
const err=(status,message)=>Object.assign(new Error(message),{status});
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))}
async function body(req){let s='';for await(const c of req){s+=c;if(s.length>4096)throw err(413,'Pedido muito grande.')}try{return JSON.parse(s||'{}')}catch{throw err(400,'Pedido inválido.')}}
function clean(){const now=Date.now();for(const [id,r] of rooms){if(now-r.updated>6*3600000||(!r.players.b&&now-r.updated>30*60000))rooms.delete(id)}}
function name(n){return String(n||'Jogador').trim().slice(0,28)||'Jogador'}
function finish(r,result,reason){r.status='finished';r.result=result;r.reason=reason;r.updated=Date.now()}
function tick(r){if(r.status!=='playing')return;const now=Date.now(),side=r.game.turn();r.clocks[side]=Math.max(0,r.clocks[side]-(now-r.stamp));r.stamp=now;if(r.clocks[side]===0)finish(r,r.game.isInsufficientMaterial()?'draw':side==='w'?'b':'w','Tempo esgotado')}
function snapshot(r,side){tick(r);return {id:r.id,side,players:{w:r.players.w?.name||null,b:r.players.b?.name||null},fen:r.game.fen(),moves:r.game.history({verbose:true}).map(m=>m.from+m.to+(m.promotion||'')),pgn:r.status==='finished'?r.game.pgn():null,status:r.status,result:r.result,reason:r.reason,clocks:{...r.clocks},increment:r.increment,revision:r.revision,drawOffer:r.drawOffer}}
export async function onlineResponse(req,res,u){
 try{
  clean();const action=u.pathname.slice('/api/online/'.length);
  if(action==='create'&&req.method==='POST'){
   const b=await body(req);if(rooms.size>=limit)throw err(503,'Salas ocupadas. Tente mais tarde.');
   const minutes=Number(b.minutes),increment=Number(b.increment);if(![3,5,10,15,30].includes(minutes)||![0,3,5,10].includes(increment))throw err(400,'Relógio inválido.');
   let id;do{id=code()}while(rooms.has(id));
   const t=token(),now=Date.now(),r={id,game:new Chess(),players:{w:{name:name(b.name),token:t},b:null},status:'waiting',result:null,reason:'',clocks:{w:minutes*60000,b:minutes*60000},increment:increment*1000,stamp:now,updated:now,revision:0,drawOffer:null};rooms.set(id,r);return send(res,200,{token:t,...snapshot(r,'w')})
  }
  if(action==='join'&&req.method==='POST'){
   const b=await body(req),r=rooms.get(String(b.code||'').toUpperCase());if(!r)throw err(404,'Sala não encontrada.');if(r.status!=='waiting'||r.players.b)throw err(409,'Sala já ocupada.');
   const t=token();r.players.b={name:name(b.name),token:t};r.status='playing';r.stamp=r.updated=Date.now();r.revision++;return send(res,200,{token:t,...snapshot(r,'b')})
  }
  const r=rooms.get(String(u.searchParams.get('room')||'').toUpperCase());if(!r)throw err(404,'Sala não encontrada ou expirada.');
  const t=req.headers.authorization?.replace(/^Bearer /,'');const side=['w','b'].find(x=>r.players[x]?.token===t&&typeof t==='string');if(!side)throw err(403,'Sessão da sala inválida.');
  if(action==='state'&&req.method==='GET')return send(res,200,snapshot(r,side));
  if(req.method!=='POST')throw err(405,'Método inválido.');
  const b=await body(req);tick(r);
  if(r.status==='waiting'&&action==='resign'){finish(r,null,'Sala encerrada');return send(res,200,snapshot(r,side))}
  if(r.status!=='playing')throw err(409,'Partida não está em andamento.');
  if(action==='move'){
   if(r.game.turn()!==side)throw err(409,'Aguarde sua vez.');
   if(b.revision!==r.revision)throw err(409,'Posição desatualizada. Sincronize.');
   const m=String(b.move||'');if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))throw err(400,'Lance inválido.');
   try{r.game.move({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]})}catch{throw err(400,'Lance ilegal.')}
   r.clocks[side]+=r.increment;r.stamp=Date.now();r.revision++;r.drawOffer=null;
   if(r.game.isCheckmate())finish(r,side,'Xeque-mate');else if(r.game.isDraw())finish(r,'draw','Empate pelas regras do jogo');
  }else if(action==='resign'){finish(r,side==='w'?'b':'w','Desistência')}
  else if(action==='draw'){if(r.drawOffer&&r.drawOffer!==side)finish(r,'draw','Empate por acordo');else r.drawOffer=side}
  else throw err(404,'Ação desconhecida.');
  r.updated=Date.now();return send(res,200,snapshot(r,side))
 }catch(e){send(res,e.status||500,{error:e.status?e.message:'Falha na sala online.'})}
}
