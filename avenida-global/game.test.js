const {test,after,before}=require('node:test');
const assert=require('node:assert/strict');
const game=require('./game');
const boards=require('./board');
const server=require('./server');
let root;
before(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));root='http://127.0.0.1:'+server.address().port;});
after(()=>new Promise(resolve=>server.close(resolve)));
const stats=()=>({games:0,wins:0,karma:0});
function match(rules={}) {
 const r=game.room('PLAY');
 const p=game.add(r,'a',{name:'Ada',color:game.colors[0]},stats());
 const q=game.add(r,'b',{name:'Leo',color:game.colors[1],team:1},stats());
 game.act(r,p,{action:'rules',...rules});
 game.act(r,p,{action:'start'});
 return {r,p,q};
}
test('Classic and wonders boards have the expected size and property counts',()=>{
 assert.deepEqual(Object.values(boards).map(b=>b.length),[40,12]);
 for(const [type,count] of [['city',22],['hub',4],['service',2],['tax',2]])
  assert.equal(boards.classic.filter(t=>t.type===type).length,count);
 assert.equal(boards.wonders.filter(t=>t.type==='city').length,7);
 const locations=boards.classic.filter(t=>t.type==='city');
 assert.deepEqual([...new Set(locations.map(t=>t.group))],[0,1,2,3,4,5,6,7]);
 assert.ok(locations.every(t=>t.country&&t.history&&t.era));
 for(const country of ['Bolivia','Colombia','Chile','Argentina']) assert.ok(locations.some(t=>t.country===country));
});
test('Network room shares state between clients, restricts actions, and serves frontend',async()=>{
 const call=async(path,data,token)=>{
  const res=await fetch(root+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:token}:{})},body:data?JSON.stringify(data):undefined});
  return [res.status,await res.json()];
 };
 const html=await fetch(root+'/');assert.match(await html.text(),/Avenida Global/);
 const [created,a]=await call('/api/join',{create:true,name:'Ada',color:game.colors[0]});
 assert.equal(created,200);
 const [joined,b]=await call('/api/join',{code:a.code,name:'Leo',color:game.colors[1],team:1});
 assert.equal(joined,200);
 const path='/api/room?code='+a.code;
 assert.equal((await call(path))[0],401);
 assert.equal((await call(path,{action:'start'},b.token))[0],400);
 await call(path,{action:'rules',teams:true,map:'wonders'},a.token);
 const [started,state]=await call(path,{action:'start'},a.token);
 assert.equal(started,200);assert.equal(state.board.length,12);assert.equal(state.players.length,2);
 assert.deepEqual(state.currency,{name:'OMGACoin',symbol:'OGC'});
 assert.equal((await call(path,{action:'roll'},b.token))[0],400);
 const [rolled,next]=await call(path,{action:'roll'},a.token);
 assert.equal(rolled,200);assert.equal(next.dice.length,2);
 await call(path,{action:'chat',team:true,message:'solo Alba'},a.token);
 assert.equal((await call(path,undefined,b.token))[1].chat.length,0);
 assert.equal((await call(path,undefined,a.token))[1].chat.length,1);
 assert.equal((await call(path,undefined,b.token))[1].dice.length,2);
});
test('Uniform construction, mortgage, and live auction',()=>{
 const {r,p,q}=match();
 r.assets[1].owner=r.assets[3].owner=p.id;
 game.act(r,p,{action:'build',i:1});
 assert.throws(()=>game.act(r,p,{action:'build',i:1}),/uniforme/);
 assert.throws(()=>game.act(r,p,{action:'mortgage',i:3}),/mejoras/);
 game.act(r,p,{action:'sell',i:1});
 game.act(r,p,{action:'mortgage',i:3});
 assert.equal(game.rent(r,3,7),0);
 game.act(r,p,{action:'redeem',i:3});
 assert.equal(r.assets[3].mortgage,false);
 p.pos=5;r.phase='buy';
 game.act(r,p,{action:'auction'});
 game.act(r,q,{action:'bid',amount:25});
 game.tick(r,r.auction.until);
 assert.equal(r.assets[5].owner,q.id);assert.equal(q.cash,1475);
 assert.match(r.log.at(-1),/25 OMGACoin/);
});
test('Offers revalidate ownership and exchange cash, titles and release cards',()=>{
 const {r,p,q}=match();
 r.assets[1].owner=p.id;q.cards=1;
 game.act(r,p,{action:'offer',target:q.id,give:{ids:[1]},get:{cash:50,cards:1}});
 const [offer]=r.offers;
 game.act(r,q,{action:'accept',id:offer.id});
 assert.equal(r.assets[1].owner,q.id);assert.equal(p.cash,1550);assert.equal(p.cards,1);
 assert.equal(r.offers.length,0);
});
test('Clock expiry, reserved time, team inheritance and victory',()=>{
 const {r,p,q}=match();
 game.act(r,q,{action:'gift'});
 assert.equal(r.gifts[0],q.id);
 game.tick(r,r.deadline);assert.equal(r.turn,1);
 const team=game.room('TEAM');
 const a=game.add(team,'a',{name:'A',color:game.colors[0]},stats());
 const b=game.add(team,'b',{name:'B',color:game.colors[1]},stats());
 const c=game.add(team,'c',{name:'C',color:game.colors[2],team:1},stats());
 game.act(team,a,{action:'rules',teams:true});game.act(team,a,{action:'start'});
 team.assets[1].owner=a.id;team.phase='debt';team.debt={amount:2000};
 game.act(team,a,{action:'bankrupt'});
 assert.equal(team.assets[1].owner,b.id);assert.equal(team.turn,1);
 game.tick(team,team.deadline);assert.equal(team.players[team.turn],c);
 team.phase='debt';team.debt={amount:2000};
 game.act(team,c,{action:'bankrupt'});
 assert.equal(team.phase,'finished');assert.deepEqual(team.winners,[b.id]);
});
