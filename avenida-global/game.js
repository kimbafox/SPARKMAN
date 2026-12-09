const {randomInt} = require('node:crypto');
const boards = require('./board');
const currency = {name:'OMGACoin', symbol:'OGC'};
const money = amount => amount.toLocaleString('es')+' '+currency.name;
const colors = ['#fb7185','#38bdf8','#facc15','#4ade80','#c084fc','#fb923c','#2dd4bf','#e2e8f0'];
const icons = ['🚀','🛵','⛵','🚕','🛸','🚂','🦊','🐢'];
const defaults = {map:'classic', auction:true, even:true, mortgage:true, jailRent:true, teams:false, jackpot:true, clock:60};
function assert(ok, message) { if (!ok) throw new Error(message); }
const log = (r,text) => {r.log.push(text); if(r.log.length>120) r.log.shift();};
const player = (r,id) => r.players.find(p=>p.id===id);
const active = r => r.players[r.turn];
const alive = r => r.players.filter(p=>!p.out);
const own = (r,p,i) => r.assets[i].owner===p.id;
const group = (r,i) => r.board.map((t,j)=>t.group===r.board[i].group?j:-1).filter(j=>j>=0);
const allied = (r,p,q) => p.id===q.id || (r.rules.teams && p.team===q.team);
const setPhase = (r, phase) => {r.phase=phase;};
const begin = r => {
 const p=active(r); r.doubles=0; r.dice=[]; r.extra=false; r.gifts=[];
 r.baseEnd=Date.now()+r.rules.clock*1000; r.deadline=r.baseEnd+p.reserve*1000;
 setPhase(r,'roll'); log(r,'Turno de '+p.name+'.');
};
function room(code) {return {code,players:[],rules:{...defaults},phase:'lobby',log:[],chat:[],offers:[],pot:0,turn:0,sequence:0};}
function add(r,id,data,stats) {
 assert(r.phase==='lobby'&&r.players.length<8,'Sala llena o partida empezada.');
 const p={id,name:String(data.name||'').trim().slice(0,24),color:data.color,icon:data.icon,team:0, cash:1500,pos:0,jail:0,cards:0,reserve:30,stats, friends:[],blocked:[]};
 customize(r,p,data); r.players.push(p); log(r,p.name+' entró en la sala.'); return p;
}
function customize(r,p,data) {
 const name=String(data.name||p.name).trim().slice(0,24);
 assert(name,'Escribe un nombre.');
 const free=c=>!r.players.some(q=>q!==p&&q.color===c);
 const color=colors.includes(data.color)?data.color:colors.find(free);
 assert(free(color),'Ese color ya está ocupado.');
 Object.assign(p,{name,color,icon:icons.includes(data.icon)?data.icon:icons[0],team:data.team===1?1:0});
}
function rent(r,i,dice) {
 const t=r.board[i], a=r.assets[i], p=player(r,a.owner);
 if(!p || a.mortgage || (r.rules.jailRent&&p.jail)) return 0;
 const count=group(r,i).filter(j=>own(r,p,j)).length;
 if(t.type==='hub') return 25*2**(count-1);
 if(t.type==='service') return dice*(count===2?10:4);
 const base=Math.max(4,Math.floor(t.price/12));
 const complete=group(r,i).every(j=>r.assets[j].owner && allied(r,p,player(r,r.assets[j].owner)));
 return base*[complete?2:1,5,15,35,60,90][a.level];
}
function finishTurn(r) {
 const p=active(r), remaining=(r.baseEnd-Date.now())/1000;
 p.reserve=Math.min(60,Math.max(0,p.reserve+Math.floor(remaining*(remaining>0?0.4:1))));
 do {r.turn=(r.turn+1)%r.players.length;} while(active(r).out);
 begin(r);
}
function bankrupt(r,p,creditor) {
 const teammate=r.rules.teams&&alive(r).find(q=>q!==p&&allied(r,p,q));
 const recipient=teammate||creditor;
 for(const a of r.assets) if(a.owner===p.id) {
  a.owner=recipient?.id||null;
  if(!recipient) {a.level=0; a.mortgage=false;}
 }
 if(recipient) {recipient.cash+=p.cash; recipient.cards+=p.cards;}
 p.cash=0; p.cards=0; p.out=true; r.debt=null;
 r.offers=r.offers.filter(o=>o.from!==p.id&&o.to!==p.id);
 log(r,p.name+' se declaró en quiebra.');
 const survivors=alive(r);
 if(survivors.length===1 || (r.rules.teams && survivors.every(q=>q.team===survivors[0].team))) {
  r.winners=survivors.map(q=>q.id); setPhase(r,'finished'); log(r,'Victoria de '+survivors.map(q=>q.name).join(' y ')+'.');
 } else finishTurn(r);
}
function pay(r,p,amount,to,next='end',pot=false) {
 if(p.cash<amount) {r.debt={amount,to:to?.id,pot,next}; setPhase(r,'debt'); return;}
 p.cash-=amount;
 if(to) to.cash+=amount;
 else if(pot&&r.rules.jackpot) r.pot+=amount;
 setPhase(r,next);
}
function jail(r,p) {p.pos=r.board.findIndex(t=>t.type==='jail'); p.jail=3; r.extra=false; setPhase(r,'end'); log(r,p.name+' fue al retén.');}
function move(r,p,steps) {
 if(p.pos+steps>=r.board.length) {p.cash+=200; log(r,p.name+' cobró '+money(200)+' al pasar por Inicio de ruta.');}
 p.pos=(p.pos+steps)%r.board.length;
}
function land(r,p,sum,depth=0) {
 const i=p.pos,t=r.board[i],a=r.assets[i]; log(r,p.name+' llegó a '+t.name+'.'); setPhase(r,'end');
 if(t.price) {
  if(!a.owner) setPhase(r,'buy');
  else if(!allied(r,p,player(r,a.owner))) {
   const amount=rent(r,i,sum); if(amount) {log(r,'Alquiler de '+money(amount)+'.'); pay(r,p,amount,player(r,a.owner));}
  }
 } else if(t.type==='arrest') jail(r,p);
 else if(t.type==='rest'&&r.pot) {log(r,p.name+' ganó el bote de '+money(r.pot)+'.'); p.cash+=r.pot; r.pot=0;}
 else if(t.type==='tax') pay(r,p,t.amount,null,'end',true);
 else if((t.type==='news'||t.type==='fund')&&depth<2) {
  switch(randomInt(5)) {
   case 0: p.cash+=100; log(r,'Subvención comunal de '+money(100)+'.'); break;
   case 1: log(r,'Multa de '+money(50)+'.'); pay(r,p,50,null,'end',true); break;
   case 2: log(r,'Avanza tres casillas.'); move(r,p,3); land(r,p,sum,depth+1); break;
   case 3: p.cards++; log(r,'Recibió un salvoconducto.'); break;
   case 4: t.type==='news'?jail(r,p):(p.cash+=50,log(r,'Premio del fondo de '+money(50)+'.')); break;
  }
 }
}
function roll(r,p) {
 const d=[randomInt(1,7),randomInt(1,7)], sum=d[0]+d[1], doubles=d[0]===d[1]; r.dice=d;
 log(r,p.name+' tiró '+d.join(' y ')+'.');
 if(p.jail) {
  r.extra=false;
  if(doubles) p.jail=0;
  else if(--p.jail>0) {setPhase(r,'end'); return;}
  else {pay(r,p,50,null,'release',true); if(r.phase==='debt') return;}
 } else {
  r.extra=doubles;
  if(doubles&&++r.doubles===3) {jail(r,p); return;}
 }
 move(r,p,sum); land(r,p,sum);
}
function auction(r,i) {
 if(!r.rules.auction){setPhase(r,'end');return;}
 r.auction={i,bid:0,leader:null,until:Date.now()+12000}; setPhase(r,'auction');
 log(r,'Subasta de '+r.board[i].name+'.');
}
function tick(r,now=Date.now()) {
 if(r.phase==='auction'&&now>=r.auction.until) {
  const {leader,bid,i}=r.auction, winner=player(r,leader);
  if(winner&&winner.cash>=bid) {winner.cash-=bid;r.assets[i].owner=leader;log(r,winner.name+' ganó la subasta por '+money(bid)+'.');}
  r.auction=null; r.deadline=Math.max(r.deadline,now+10000);setPhase(r,'end');
 } else if(['roll','buy','end','debt'].includes(r.phase)&&now>=r.deadline) {
  const p=active(r);
  if(r.phase==='debt') bankrupt(r,p,player(r,r.debt.to));
  else if(r.phase==='buy'&&r.rules.auction) auction(r,p.pos);
  else finishTurn(r);
 }
}
function property(r,p,action,i) {
 const t=r.board[i],a=r.assets[i]; assert(t?.price&&own(r,p,i),'La propiedad debe ser tuya.');
 const set=group(r,i), levels=set.map(j=>r.assets[j].level), cost=Math.ceil(t.price/2), loan=Math.floor(t.price/2), payoff=Math.ceil(loan*1.1);
 if(action==='build') {
  assert(t.type==='city'&&a.level<5&&p.cash>=cost&&set.every(j=>r.assets[j].owner&&!r.assets[j].mortgage&&allied(r,p,player(r,r.assets[j].owner))),'Necesitas controlar el grupo completo sin hipotecas y tener efectivo.');
  assert(!r.rules.even||a.level===Math.min(...levels),'Construye de forma uniforme.');
  p.cash-=cost; a.level++;
 } else if(action==='sell') {
  assert(a.level>0&&(!r.rules.even||a.level===Math.max(...levels)),'Vende primero en una propiedad con más edificios.');
  a.level--; p.cash+=Math.floor(cost/2);
 } else if(action==='mortgage') {
  assert(r.rules.mortgage&&!a.mortgage&&levels.every(n=>!n),'Liquida las mejoras del grupo antes de hipotecar.');
  a.mortgage=true;p.cash+=loan;
 } else {
  assert(a.mortgage&&p.cash>=payoff,'No hay hipoteca o falta efectivo.');
  a.mortgage=false;p.cash-=payoff;
 }
 log(r,p.name+' gestionó '+t.name+'.');
}
function bundle(r,p,b={}) {
 const cash=Number(b.cash||0), cards=Number(b.cards||0);
 const ids=Array.isArray(b.ids)?[...new Set(b.ids)]:[];
 assert(Number.isSafeInteger(cash)&&cash>=0&&cash<=p.cash&&Number.isSafeInteger(cards)&&cards>=0&&cards<=p.cards,'Efectivo o salvoconductos insuficientes.');
 assert(ids.every(i=>Number.isInteger(i)&&r.board[i]?.price&&own(r,p,i)&&group(r,i).every(j=>!r.assets[j].level)),'Solo se intercambian propiedades propias de grupos sin edificios.');
 return {cash,cards,ids};
}
function exchange(r,p,a,q,b) {
 p.cash+=b.cash-a.cash; q.cash+=a.cash-b.cash; p.cards+=b.cards-a.cards; q.cards+=a.cards-b.cards;
 for(const i of a.ids) r.assets[i].owner=q.id;
 for(const i of b.ids) r.assets[i].owner=p.id;
}
function act(r,p,d) {
 const {action}=d, q=player(r,d.target);
 if(action==='chat') {
  const message=String(d.message||'').trim().slice(0,300);
  if(message){r.chat.push({id:p.id,name:p.name,message,team:r.rules.teams&&d.team?p.team:null});if(r.chat.length>120)r.chat.shift();}
  return;
 }
 if(['friend','block'].includes(action)) {
  assert(q&&q!==p,'Jugador inválido.');
  const key=action==='friend'?'friends':'blocked';
  p[key]=p[key].includes(q.id)?p[key].filter(id=>id!==q.id):[...p[key],q.id]; return;
 }
 if(r.phase==='lobby') {
  if(action==='profile') return customize(r,p,d);
  assert(r.players[0]===p,'Solo el anfitrión puede cambiar las reglas o iniciar.');
  if(action==='rules') {
   for(const key of Object.keys(defaults)) if(typeof defaults[key]==='boolean'&&typeof d[key]==='boolean')r.rules[key]=d[key];
   if(Object.hasOwn(boards,d.map))r.rules.map=d.map;
   if([30,60,90].includes(d.clock))r.rules.clock=d.clock;
   return;
  }
  assert(action==='start'&&r.players.length>=2,'Se necesitan al menos dos jugadores.');
  assert(!r.rules.teams||new Set(r.players.map(x=>x.team)).size===2,'Debe haber jugadores en ambos equipos.');
  r.board=boards[r.rules.map]; r.assets=r.board.map(()=>({owner:null,level:0,mortgage:false})); begin(r);return;
 }
 assert(r.phase!=='finished'&&!p.out,'La partida o tu participación terminó.');
 if(action==='gift') {
  assert(p!==active(r)&&!r.gifts.includes(p.id),'Ya regalaste tiempo en este turno.');
  r.gifts.push(p.id);r.baseEnd+=60000;r.deadline+=60000;return;
 }
 if(r.phase==='auction') {
  const a=r.auction;
  assert(action==='bid'&&[10,25,50,100].includes(d.amount)&&p.cash>=a.bid+d.amount,'Puja inválida o saldo insuficiente.');
  a.bid+=d.amount;a.leader=p.id;a.until=Math.max(a.until,Date.now()+4000);return;
 }
 if(action==='offer') {
  assert(q&&q!==p&&!q.out&&!q.blocked.includes(p.id)&&r.offers.length<40,'Intercambio no disponible.');
  const give=bundle(r,p,d.give), get=bundle(r,q,d.get);
  assert(give.cash+give.cards+give.ids.length+get.cash+get.cards+get.ids.length>0,'Añade algo a la oferta.');
  if(d.counter) r.offers=r.offers.filter(o=>!(o.id===d.counter&&o.to===p.id));
  r.offers.push({id:++r.sequence,from:p.id,to:q.id,give,get});return;
 }
 if(['accept','decline','cancel'].includes(action)) {
  const o=r.offers.find(x=>x.id===d.id);
  assert(o&&(action==='cancel'?o.from===p.id:o.to===p.id),'Oferta no disponible.');
  if(action==='accept') {const sender=player(r,o.from); exchange(r,sender,bundle(r,sender,o.give),p,bundle(r,p,o.get));log(r,p.name+' aceptó un intercambio con '+sender.name+'.');}
  r.offers=r.offers.filter(x=>x!==o);return;
 }
 assert(p===active(r),'Espera tu turno.');
 if(['build','sell','mortgage','redeem'].includes(action)) {
  assert(r.phase!=='debt'||['sell','mortgage'].includes(action),'Liquida la deuda primero.');
  return property(r,p,action,d.i);
 }
 if(r.phase==='roll') {
  if(action==='roll') return roll(r,p);
  if(action==='bail'&&p.jail) return pay(r,p,50,null,'free',true) || (r.phase==='free'&&(p.jail=0,setPhase(r,'roll')));
  if(action==='card'&&p.jail&&p.cards){p.cards--;p.jail=0;return;}
 } else if(r.phase==='buy') {
  if(action==='auction') return auction(r,p.pos);
  if(action==='buy'&&p.cash>=r.board[p.pos].price){p.cash-=r.board[p.pos].price;r.assets[p.pos].owner=p.id;log(r,p.name+' compró '+r.board[p.pos].name+'.');setPhase(r,'end');return;}
 } else if(r.phase==='end'&&action==='reroll'&&r.extra) {
  r.extra=false;return roll(r,p);
 } else if(r.phase==='end'&&action==='end') {
  return r.extra?(r.extra=false,setPhase(r,'roll')):finishTurn(r);
 } else if(r.phase==='debt') {
  const debt=r.debt;
  if(action==='bankrupt') return bankrupt(r,p,player(r,debt.to));
  if(action==='settle'&&p.cash>=debt.amount) {
   r.debt=null;pay(r,p,debt.amount,player(r,debt.to),debt.next,debt.pot);
   if(debt.next==='release'){const sum=r.dice[0]+r.dice[1];move(r,p,sum);land(r,p,sum);}
   if(debt.next==='free'){p.jail=0;setPhase(r,'roll');}
   return;
  }
 }
 assert(false,'Acción no disponible o efectivo insuficiente.');
}
module.exports={colors,icons,currency,room,add,act,tick,rent};
