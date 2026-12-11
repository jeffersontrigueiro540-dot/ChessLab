// Fetch freely licensed photographs and attribution from Wikimedia, without arbitrary URL input.
const names={
'Wilhelm Steinitz':'Wilhelm Steinitz','Emanuel Lasker':'Emanuel Lasker','José Raúl Capablanca':'José Raúl Capablanca','Alexander Alekhine':'Alexander Alekhine','Max Euwe':'Max Euwe','Mikhail Botvinnik':'Mikhail Botvinnik','Vasily Smyslov':'Vasily Smyslov','Mikhail Tal':'Mikhail Tal','Tigran Petrosian':'Tigran Petrosian','Boris Spassky':'Boris Spassky','Bobby Fischer':'Bobby Fischer','Anatoly Karpov':'Anatoly Karpov','Garry Kasparov':'Garry Kasparov','Vladimir Kramnik':'Vladimir Kramnik','Viswanathan Anand':'Viswanathan Anand','Magnus Carlsen':'Magnus Carlsen','Ding Liren':'Ding Liren','Gukesh Dommaraju':'Gukesh Dommaraju','Paul Morphy':'Paul Morphy','Judit Polgár':'Judit Polgár','Hou Yifan':'Hou Yifan','Ju Wenjun':'Ju Wenjun','Fabiano Caruana':'Fabiano Caruana','Hikaru Nakamura':'Hikaru Nakamura','Javokhir Sindarov':'Javokhir Sindarov','Wei Yi':'Wei Yi','Wesley So':'Wesley So','Alireza Firouzja':'Alireza Firouzja','Anish Giri':'Anish Giri','Praggnanandhaa':'R Praggnanandhaa','Nodirbek Abdusattorov':'Nodirbek Abdusattorov','Arjun Erigaisi':'Arjun Erigaisi','Ian Nepomniachtchi':'Ian Nepomniachtchi','GothamChess':'Levy Rozman'};
let cached=null,pending=null,expires=0;
const plain=s=>String(s||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim().slice(0,500);
async function query(host,params){const url=new URL('https://'+host+'/w/api.php');url.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',...params}).toString();const r=await fetch(url,{headers:{'User-Agent':'ChessLab/1.0 (https://chesslab-jefferson.onrender.com; educational chess portrait attribution)'},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Wikimedia '+r.status);const data=await r.json();if(!data.query)throw Error('Wikimedia unavailable');return data.query}
async function gather(){
 const q=await query('en.wikipedia.org',{prop:'pageimages',piprop:'name',pilicense:'free',pilimit:'50',redirects:'1',titles:Object.values(names).join('|')});
 const aliases=new Map([...q.normalized||[],...q.redirects||[]].map(v=>[v.from,v.to]));
 const pages=new Map((q.pages||[]).map(p=>[p.title,p.pageimage]));
 const files={};
 for(const [name,title] of Object.entries(names)){let resolved=title;for(let i=0;i<5&&aliases.has(resolved);i++)resolved=aliases.get(resolved);const file=pages.get(resolved);if(file)files[name]=file}
 const info=await query('commons.wikimedia.org',{prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'480',iiextmetadatafilter:'Artist|LicenseShortName|LicenseUrl|Attribution',titles:[...new Set(Object.values(files))].map(f=>'File:'+f).join('|')});
 const byFile=new Map((info.pages||[]).map(p=>[p.title.replace(/^File:/,'').replace(/_/g,' '),p.imageinfo?.[0]]));
 const result={};
 for(const [name,file] of Object.entries(files)){
  const v=byFile.get(file.replace(/_/g,' ')),m=v?.extmetadata||{},license=plain(m.LicenseShortName?.value),artist=plain(m.Attribution?.value||m.Artist?.value),url=v?.thumburl||v?.url;
  if(!url||!/^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(url)||!(/^(CC BY(?:-SA)?(?:\s|$)|CC0(?:\s|$)|Public domain)/i.test(license))||(!artist&&!/public domain|CC0/i.test(license)))continue;
  const source=v.descriptionurl||'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(file.replace(/ /g,'_')),licenseUrl=(m.LicenseUrl?.value||'').replace(/^http:\/\/creativecommons\.org\//,'https://creativecommons.org/');
  if(!source.startsWith('https://commons.wikimedia.org/'))continue;
  result[name]={url,source,artist:artist||'Domínio público',license,licenseUrl:/^https:\/\/creativecommons\.org\//.test(licenseUrl)?licenseUrl:''};
 }
 return result;
}
export async function portraitResponse(req,res){
 if(req.method!=='GET'){res.writeHead(405);return res.end()}
 try{
  if(!cached||Date.now()>expires){if(!pending)pending=gather().then(x=>{cached=x;expires=Date.now()+86400000;return x}).finally(()=>{pending=null});await pending}
  res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=3600'});res.end(JSON.stringify(cached));
 }catch(e){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(cached||{}))}
}
