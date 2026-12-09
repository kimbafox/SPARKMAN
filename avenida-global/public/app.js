'use strict';
const $=id=>document.getElementById(id);
const colors=['#fb7185','#38bdf8','#facc15','#4ade80','#c084fc','#fb923c','#2dd4bf','#e2e8f0'];
const icons=['🚀','🛵','⛵','🚕','🛸','🚂','🦊','🐢'];
const bands=['#d9a06c','#7ee4ff','#f9a8d4','#ffae66','#ff777f','#fbe278','#88d998','#9296ff','#c6cbdc','#8fd9cd'];
const labels={auction:'Subastas',even:'Construcción uniforme',mortgage:'Hipotecas',jailRent:'Sin alquiler en el retén',teams:'Modo equipos',jackpot:'Bote en Plaza Mayor'};
const symbols={start:'↗',jail:'▤',rest:'✦',arrest:'⚑',news:'?',fund:'✉',tax:'¤',hub:'✈',service:'ϟ'};
let state, session, feed='history', busy=false, polling=false, sound=false, audio, toastTimer;
const urlCode=new URLSearchParams(location.search).get('sala');
try {session=JSON.parse(sessionStorage.getItem('avenida')||'null');} catch {}
if(urlCode&&urlCode!==session?.code) session=null;
$('joinForm').elements.code.value=urlCode||'';
function el(tag,content,cls) {
 const node=document.createElement(tag);
 if(content!==undefined)node.textContent=content;
 if(cls)node.className=cls;
 return node;
}
function button(text,fn,cls) {const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;}
function badge(p) {const b=el('span',p.icon,'token');b.style.setProperty('--token',p.color);b.title=p.name;return b;}
function alertText(text) {
 $('toast').hidden=false;$('toast').textContent=text;clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>$('toast').hidden=true,4200);
}
function choices(parent,values,name,selected) {
 parent.replaceChildren(...values.map((value,i)=>{
  const label=el('label',undefined,'choice'), input=el('input');
  input.type='radio';input.name=name;input.value=value;input.checked=value===selected;
  const face=el('span',name==='icon'?value:'');if(name==='color'){face.style.background=value;input.setAttribute('aria-label','Color '+(i+1));}
  label.append(input,face);return label;
 }));
}
choices($('icons'),icons,'icon',icons[0]);choices($('colors'),colors,'color',colors[0]);
async function request(path,sessionToken,data) {
 const res=await fetch(path,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(sessionToken?{Authorization:sessionToken}:{})},body:data?JSON.stringify(data):undefined});
 const json=await res.json();
 if(!res.ok){const err=new Error(json.error);err.status=res.status;throw err;}
 return json;
}
function resetSession() {
 session=null;state=null;sessionStorage.removeItem('avenida');history.replaceState(null,'','/');render();
}
$('joinForm').onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 const d=Object.fromEntries(new FormData(e.currentTarget));d.create=e.submitter?.value==='create';d.identity=localStorage.getItem('avenidaIdentity');
 busy=true;
 try {
  session=await request('/api/join',null,d);
  localStorage.setItem('avenidaIdentity',session.identity);sessionStorage.setItem('avenida',JSON.stringify(session));
  history.replaceState(null,'','?sala='+session.code);
 } catch(err){alertText(err.message);} finally {busy=false;}
 poll();
};
async function poll() {
 if(!session||busy||polling)return;
 polling=true;
 const current=session, old=state;
 try {
  const result=await request('/api/room?code='+current.code,current.token);
  if(current!==session||busy||state!==old)return;
  state=result;render();
 } catch(err){if(current===session&&err.status===401){resetSession();alertText(err.message);}}
 finally {polling=false;}
}
async function action(actionName,data={}) {
 if(!session||busy)return false;
 busy=true;
 try {
  state=await request('/api/room?code='+session.code,session.token,{...data,action:actionName});
  if(sound&&actionName==='roll'&&audio){
   const tone=audio.createOscillator(), volume=audio.createGain();
   tone.frequency.value=350;volume.gain.value=.09;tone.connect(volume).connect(audio.destination);tone.start();tone.stop(audio.currentTime+.13);
  }
  render();return true;
 } catch(e){alertText(e.message);return false;} finally{busy=false;}
}
const me=()=>person(state.me);
const person=id=>state.players.find(p=>p.id===id);
const money=(n,compact=false)=>n.toLocaleString('es')+' '+(compact?state.currency.symbol:state.currency.name);
function open(title,...children) {
 $('dialogTitle').textContent=title;$('dialogBody').replaceChildren(...children);if(!$('dialog').open)$('dialog').showModal();
}
$('closeDialog').onclick=()=>$('dialog').close();
$('exit').onclick=()=>{if(!busy){$('dialog').close();resetSession();}};
$('share').onclick=async()=>{
 try{await navigator.clipboard.writeText(location.href);alertText('Enlace copiado · '+state.code);}
 catch{const input=el('input');input.value=location.href;input.readOnly=true;open('Comparte el enlace',input);input.select();}
};
$('sound').onclick=()=>{sound=!sound;if(sound&&window.AudioContext){audio ||= new AudioContext();audio.resume();}$('sound').textContent=sound?'🔊':'🔇';};
function select(values,current) {
 const s=el('select');
 for(const [value,label] of values){const o=el('option',label);o.value=value;o.selected=String(current)===String(value);s.append(o);}
 return s;
}
function field(title,input){const l=el('label',title);l.append(input);return l;}
$('ruleButton').onclick=()=>{
 const edit=state.phase==='lobby'&&state.players[0].id===state.me;
 const form=el('form',undefined,'stack');
 const map=select([['classic','Ruta histórica · 40 casillas'],['wonders','Patrimonio latinoamericano · 12 casillas']],state.rules.map);
 const clock=select([[30,'30 segundos'],[60,'60 segundos'],[90,'90 segundos']],state.rules.clock);
 map.disabled=clock.disabled=!edit;form.append(field('Tablero',map),field('Tiempo base',clock));
 const toggles={};
 for(const [key,label] of Object.entries(labels)){
  const c=el('input');c.type='checkbox';c.checked=state.rules[key];c.disabled=!edit;toggles[key]=c;form.append(field(label,c));
 }
 if(edit)form.append(button('Guardar reglas',async()=>{
  const data={map:map.value,clock:Number(clock.value)};
  for(const [key,c] of Object.entries(toggles))data[key]=c.checked;
  if(await action('rules',data))$('dialog').close();
 },'primary'));
 open('Reglas de la sala',form);
};
function editProfile() {
 const p=me(), form=el('form',undefined,'stack'), name=el('input');name.name='name';name.value=p.name;name.required=true;name.maxLength=24;
 const iconsRow=el('div',undefined,'choices'), colorRow=el('div',undefined,'choices');
 choices(iconsRow,icons,'icon',p.icon);choices(colorRow,colors.filter(c=>!state.players.some(q=>q.id!==p.id&&q.color===c)),'color',p.color);
 const team=select([[0,'Equipo Alba'],[1,'Equipo Noche']],p.team);team.name='team';
 const save=el('button','Guardar ficha','primary');form.append(field('Nombre',name),iconsRow,colorRow);
 if(state.rules.teams)form.append(field('Equipo',team));
 form.append(save);form.onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(form));d.team=Number(d.team??p.team);if(await action('profile',d))$('dialog').close();};
 open('Personaliza tu ficha',form);
}
function renderLobby(){
 $('roomCode').textContent='Código de sala · '+state.code;
 $('lobbyPlayers').replaceChildren(...state.players.map(p=>{
  const row=el('div',undefined,'person');row.append(badge(p),el('strong',p.name),el('span',state.rules.teams?(p.team?'Noche':'Alba'):'', 'muted'));return row;
 }));
 const btns=[button('Editar ficha y equipo',editProfile)];
 if(state.me===state.players[0].id){const start=button('Iniciar partida',()=>action('start'),'primary');start.disabled=state.players.length<2;btns.push(start);}
 else btns.push(el('p','Esperando al anfitrión…','muted'));
 $('lobbyActions').replaceChildren(...btns);
}
let boardCode;
function position(i,side){
 if(i<=side)return [side+1,side+1-i];
 if(i<=side*2)return [side*2+1-i,1];
 if(i<=side*3)return [1,i-side*2+1];
 return [i-side*3+1,side+1];
}
function drawBoard() {
 const board=$('board'), n=state.board.length/4;
 if(boardCode!==state.code||board.querySelectorAll('.tile').length!==state.board.length) {
  boardCode=state.code;board.querySelectorAll('.tile').forEach(b=>b.remove());board.style.setProperty('--n',n+1);
  $('center').style.gridArea='2 / 2 / '+(n+1)+' / '+(n+1);
  state.board.forEach((t,i)=>{
   const b=button('',()=>property(i),'tile '+(i%n===0?'corner':''));
   const [row,column]=position(i,n);b.style.gridArea=row+' / '+column;
   if(t.price)b.style.setProperty('--band',bands[t.group]);
   b.title=[t.name,t.country,t.era].filter(Boolean).join(' · ');
   const name=el('strong',t.name), price=el('small',t.price?money(t.price,true):t.amount?money(t.amount,true):symbols[t.type]||'');
   b.append(name,price,el('span',undefined,'pieces'),el('span',undefined,'improvements'));board.append(b);
  });
 }
 board.querySelectorAll('.tile').forEach((b,i)=>{
  const a=state.assets[i], owner=person(a.owner);
  b.dataset.owner=a.owner||'';b.style.setProperty('--owner',owner?.color||'transparent');b.classList.toggle('mortgaged',a.mortgage);
  b.querySelector('.pieces').replaceChildren(...state.players.filter(p=>p.pos===i&&!p.out).map(badge));
  b.querySelector('.improvements').textContent=a.mortgage?'H':a.level===5?'▣':a.level?'▪'.repeat(a.level):'';
 });
}
function property(i) {
 const t=state.board[i], a=state.assets[i], owner=person(a.owner), content=el('div',undefined,'stack');
 if(t.country)content.append(el('p',[t.country,t.era].filter(Boolean).join(' · '),'eyebrow'));
 if(t.history)content.append(el('p',t.history));
 if(t.price) {
  content.append(el('p',(owner?'Titular · '+owner.name:'Disponible')+' · Precio '+money(t.price)));
  if(t.type==='city') {
   const base=Math.max(4,Math.floor(t.price/12));
   for(const [j,l] of ['Sin mejoras','Grupo completo','1 casa','2 casas','3 casas','4 casas','Hotel'].entries())
    content.append(el('div',l+' · '+money(base*[1,2,5,15,35,60,90][j])));
   content.append(el('p','Cada mejora cuesta '+money(Math.ceil(t.price/2))+(a.level?' · Nivel actual '+a.level:'')));
  } else content.append(el('p',t.type==='hub'?'Alquiler por aeropuertos del titular · '+[25,50,100,200].map(amount=>money(amount)).join(' / ')+'.':'Alquiler · 4 o 10 veces la tirada según el titular controle una o dos empresas.'));
  if(a.mortgage)content.append(el('p','Hipotecada · sin alquiler.'));
  if(owner?.id===state.me) {
   const controls=el('div',undefined,'actions');
   const cmds=[...(t.type==='city'?[['Construir','build'],['Vender mejora','sell']]:[]),...(state.rules.mortgage?[[a.mortgage?'Levantar hipoteca':'Hipotecar',a.mortgage?'redeem':'mortgage']]:[])];
   for(const [label,cmd] of cmds)controls.append(button(label,async()=>{if(await action(cmd,{i}))property(i);}));
   content.append(controls);
  }
 } else {
  const descriptions={start:'Cobra '+money(200)+' cada vez que pasas por Inicio de ruta.',jail:'Puedes pagar '+money(50)+', usar un salvoconducto o intentar sacar dobles.',rest:'Si la regla está activa, recoge el bote de impuestos y multas.',arrest:'Viaja al retén sin cobrar el salario de Inicio de ruta.',news:'Roba una carta de la crónica local.',fund:'Roba una carta del fondo comunal.',tax:'Paga '+money(t.amount)+' de impuesto.'};
  content.append(el('p',descriptions[t.type]));
 }
 open(t.name,content);
}
function updateClock(){
 if(!state?.board)return;
 const progress=$('clockProgress'), time=$('clockText');
 if(!progress||!time)return;
 const auction=state.phase==='auction';
 const seconds=Math.max(0,Math.ceil(((auction?state.auction.until:state.deadline)-Date.now())/1000));
 const base=Math.max(0,Math.ceil((state.baseEnd-Date.now())/1000));
 time.textContent=auction?seconds+' s para pujar':base+' s base · '+(seconds-base)+' s de reserva';
 progress.value=auction?seconds:base;
}
function moves() {
 const p=state.players[state.turn], mine=p.id===state.me, c=$('status'), controls=$('moves');
 const captions={roll:p.jail?'Turno desde el retén':'Tira los dados',buy:'En venta · '+state.board[p.pos].name,end:state.extra?'Dobles · tienes otra tirada':'Turno resuelto',auction:'Subasta · '+(state.auction?state.board[state.auction.i].name:''),debt:state.debt?'Deuda de '+money(state.debt.amount):'',finished:'Ganó '+(state.winners||[]).map(id=>person(id).name).join(' y ')};
 c.replaceChildren(el('p',state.phase==='finished'?'Partida terminada':mine?'Tu turno':'Turno de '+p.name,'eyebrow'),el('h2',captions[state.phase]));
 if(state.rules.jackpot)c.append(el('p','Bote · '+money(state.pot,true),'muted'));
 if(state.phase!=='finished'){
  const clock=el('progress');clock.id='clockProgress';clock.max=state.phase==='auction'?12:state.rules.clock;
  const time=el('small');time.id='clockText';c.append(clock,time);updateClock();
 }
 $('dice').replaceChildren(...state.dice.map(n=>el('span','⚀⚁⚂⚃⚄⚅'[n-1],'die')));
 controls.replaceChildren();
 const add=(text,cmd,params,cls)=>controls.append(button(text,()=>action(cmd,params),cls));
 if(state.phase==='auction'&&!me().out) {
  const a=state.auction;c.append(el('p',a.leader?person(a.leader).name+' va ganando · '+money(a.bid):'Sin pujas'));
  for(const amount of [10,25,50,100])add('+'+money(amount,true),'bid',{amount});
 } else if(mine) {
  if(state.phase==='roll'){add('Tirar dados','roll',{},'primary');if(p.jail){add('Pagar '+money(50),'bail');if(p.cards)add('Usar salvoconducto','card');}}
  if(state.phase==='buy'){add('Comprar · '+money(state.board[p.pos].price),'buy',{},'primary');add(state.rules.auction?'Subastar':'Pasar','auction');}
  if(state.phase==='end')add(state.extra?'Tirar de nuevo':'Terminar turno',state.extra?'reroll':'end',{},'primary');
  if(state.phase==='debt'){add('Pagar deuda','settle',{},'primary');add('Declarar quiebra','bankrupt');}
 }
}
function details(p){
 const content=el('div',undefined,'stack'),stats=p.stats;
 content.append(el('p','Karma '+stats.karma+' · '+stats.games+' partidas · '+(stats.games?Math.round(stats.wins/stats.games*100):0)+'% victorias'));
 if(p.id!==state.me){
  for(const [name,key,set] of [['Amistad','friend',state.friends],['Bloqueo','block',state.blocked]])content.append(button((set.includes(p.id)?'Quitar ':'Activar ')+name.toLowerCase(),async()=>{if(await action(key,{target:p.id}))details(person(p.id));}));
 }
 open(p.name,content);
}
function describe(p,b){
 const items=b.ids.map(i=>state.board[i].name);
 if(b.cash)items.push(money(b.cash));if(b.cards)items.push(b.cards+' salvoconductos');
 return p.name+' · '+(items.join(', ')||'Sin aportes');
}
function trade(q,offer){
 const current=me(), grid=el('div',undefined,'trade-grid');
 function column(p,title,bundle={}){
  const f=el('fieldset',undefined,'stack');f.append(el('legend',title));
  const cash=el('input'), cards=el('input');
  for(const [node,max,value] of [[cash,p.cash,bundle.cash],[cards,p.cards,bundle.cards]]){node.type='number';node.min=0;node.max=max;node.step=1;node.value=value||0;}
  f.append(field('Efectivo en '+state.currency.name,cash),field('Salvoconductos',cards));
  const boxes=[];
  state.assets.forEach((a,i)=>{
   if(a.owner!==p.id)return;
   const box=el('input');box.type='checkbox';box.checked=bundle.ids?.includes(i)||false;
   boxes.push([i,box]);f.append(field(state.board[i].name,box));
  });
  grid.append(f);
  return ()=>({cash:Number(cash.value),cards:Number(cards.value),ids:boxes.filter(([,b])=>b.checked).map(([i])=>i)});
 }
 const give=column(current,'Das',offer?.get),get=column(q,'Pides',offer?.give);
 open('Negociar con '+q.name,grid,button(offer?'Enviar contraoferta':'Enviar oferta',async()=>{
  if(await action('offer',{target:q.id,give:give(),get:get(),counter:offer?.id}))$('dialog').close();
 },'primary'));
}
function roster() {
 $('players').replaceChildren(...state.players.map(p=>{
  const row=el('div',undefined,'player-row');
  if(p.id===state.players[state.turn].id)row.classList.add('active');
  const who=button(p.name,()=>details(p),'name');who.prepend(badge(p));row.append(who,el('strong',money(p.cash,true)));
  row.append(el('small',p.out?'En quiebra':(p.online?'Conectado':'Ausente')+(state.rules.teams?(p.team?' · Noche':' · Alba'):'')+(p.jail?' · Retén':'')+' · '+p.cards+' 🗝','muted'));
  const controls=el('div',undefined,'actions');
  if(p.id!==state.me&&!p.out&&!me().out&&state.phase!=='finished'){
   controls.append(button('Negociar',()=>trade(p)));
   if(p.id===state.players[state.turn].id&&!state.gifts.includes(state.me))controls.append(button('+1 min',()=>action('gift')));
  }
  row.append(controls);
  row.onpointerenter=()=>document.querySelectorAll('.tile').forEach(t=>t.classList.toggle('highlight',t.dataset.owner===p.id));
  row.onpointerleave=()=>document.querySelectorAll('.highlight').forEach(t=>t.classList.remove('highlight'));
  return row;
 }));
 $('offers').replaceChildren(...state.offers.map(o=>{
  const r=el('article',undefined,'offer');r.append(el('p',describe(person(o.from),o.give)),el('p',describe(person(o.to),o.get)));
  const controls=el('div',undefined,'actions');
  if(o.to===state.me)controls.append(button('Aceptar',()=>action('accept',{id:o.id})),button('Rechazar',()=>action('decline',{id:o.id})),button('Contraoferta',()=>trade(person(o.from),o)));
  else controls.append(button('Retirar',()=>action('cancel',{id:o.id})));
  r.append(controls);return r;
 }));
 if(!state.offers.length)$('offers').append(el('p','Sin ofertas pendientes.','muted'));
}
const tabs={history:'historyTab',global:'chatTab',team:'teamTab'};
for(const [mode,id] of Object.entries(tabs))$(id).onclick=()=>{feed=mode;renderFeed(true);};
$('chatForm').onsubmit=async e=>{
 e.preventDefault();const input=$('chatForm').elements.message;
 if(await action('chat',{message:input.value,team:feed==='team'}))input.value='';
};
function renderFeed(force=false) {
 $('teamTab').hidden=!state.rules.teams;$('chatForm').hidden=feed==='history';
 for(const [mode,id] of Object.entries(tabs))$(id).classList.toggle('selected',feed===mode);
 const entries=feed==='history'?state.log:state.chat.filter(m=>feed==='global'?m.team===null:m.team===me().team).map(m=>m.name+' · '+m.message);
 const node=$('feed'), signature=JSON.stringify(entries);
 if(force||node.dataset.sig!==signature) {
  const bottom=node.scrollHeight-node.clientHeight-node.scrollTop<44;
  node.dataset.sig=signature;node.replaceChildren(...entries.map(t=>el('p',t)));
  if(force||bottom)node.scrollTop=node.scrollHeight;
 }
}
let lastMatch='';
function render() {
 $('home').hidden=!!state;$('toolbar').hidden=!state;$('lobby').hidden=state?.phase!=='lobby';$('match').hidden=!state?.board;
 if(!state){lastMatch='';return;}
 if(!state.board){renderLobby();return;}
 const signature=JSON.stringify(state);
 if(lastMatch===signature){updateClock();return;}
 lastMatch=signature;
 drawBoard();moves();roster();renderFeed();
}
setInterval(poll,850);setInterval(updateClock,250);poll();

