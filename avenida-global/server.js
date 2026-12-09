const http = require('node:http');
const {randomBytes} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const game = require('./game');
const rooms = new Map(), accounts = new Map();
const types = {'index.html':'text/html','style.css':'text/css','app.js':'text/javascript'};
const files = Object.fromEntries(Object.keys(types).map(name=>[name,readFileSync(join(__dirname,'public',name))]));
const key = () => randomBytes(24).toString('hex');
function update(r) {
 game.tick(r);
 if(r.phase==='finished'&&!r.scored) {
  r.scored=true;
  for(const p of r.players) {
   p.stats.games++;
   if(r.winners.includes(p.id)) p.stats.wins++;
   p.stats.karma=Math.max(0,p.stats.karma+(Date.now()-p.seen<120000?1:-1));
  }
 }
}
const timer=setInterval(()=>{
 for(const [code,r] of rooms) {
  if(Date.now()-r.seen>12*3600000) rooms.delete(code);
  else update(r);
 }
},500);
timer.unref();
function view(r,p) {
 return {...r, currency:game.currency, players:r.players.map(({blocked,friends,seen,...q})=>({...q,online:Date.now()-seen<12000})),
  chat:r.chat.filter(m=>!p.blocked.includes(m.id)&&(m.team===null||m.team===p.team)),
  offers:r.offers.filter(o=>o.from===p.id||o.to===p.id),
  blocked:p.blocked,friends:p.friends,me:p.id};
}
function reply(res,status,data) {
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 res.end(JSON.stringify(data));
}
async function body(req) {
 let raw='';
 for await(const chunk of req) {
  raw+=chunk;
  if(raw.length>16000) throw new Error('Solicitud demasiado grande.');
 }
 return JSON.parse(raw);
}
const server=http.createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,'http://localhost');
  if(req.method==='POST'&&url.pathname==='/api/join') {
   const d=await body(req);
   let r=rooms.get(String(d.code||'').toUpperCase().trim());
   if(d.create) {
    if(rooms.size>=500) throw new Error('Servidor lleno.');
    let code;
    do {code=randomBytes(4).toString('hex').slice(0,6).toUpperCase();} while(rooms.has(code));
    r=game.room(code);
   }
   if(!r) throw new Error('No encontramos esa sala.');
   const identity=accounts.has(d.identity)?d.identity:key();
   const stats=accounts.get(identity)||{games:0,wins:0,karma:0};
   const token=key(), id=key().slice(0,16);
   const p=game.add(r,id,d,stats);
   if(!r.tokens) r.tokens=new Map();
   r.tokens.set(token,id); accounts.set(identity,stats);
   p.seen=r.seen=Date.now(); rooms.set(r.code,r);
   return reply(res,200,{token,identity,code:r.code});
  }
  if(url.pathname==='/api/room'&&['GET','POST'].includes(req.method)) {
   const d=req.method==='POST'?await body(req):null;
   const r=rooms.get(url.searchParams.get('code'));
   const id=r?.tokens.get(req.headers.authorization);
   if(!id) return reply(res,401,{error:'Sesión de sala caducada.'});
   const p=r.players.find(q=>q.id===id);
   p.seen=r.seen=Date.now(); update(r);
   if(d) {game.act(r,p,d);update(r);}
   const {tokens,seen,...state}=view(r,p);
   return reply(res,200,state);
  }
  const normal=url.pathname==='/'?'index.html':url.pathname.slice(1);
  if(req.method==='GET'&&Object.hasOwn(files,normal)) {
   res.writeHead(200,{'Content-Type':types[normal]+'; charset=utf-8','X-Content-Type-Options':'nosniff'});
   return res.end(files[normal]);
  }
  reply(res,404,{error:'Página no encontrada.'});
 } catch(e) {reply(res,400,{error:e.message});}
});
if(require.main===module) {
 const port=Number(process.env.PORT||3000);
 server.listen(port,'0.0.0.0',()=>console.log('Avenida Global · http://localhost:'+port));
}
module.exports=server;
