'use strict';
const {randomInt}=require('node:crypto');

// Arcade edition: glasses, hat, facial hair, smile, red/blond hair, red/blue shirt.
const traits=[
 '10010010','00011001','11100000','01010000','10111000',
 '00000100','11100001','00010110','10010000','01000000',
 '00110100','11001000','00010000','10100010','11010101',
 '00001010','10000000','01110001','10000101','00100000',
 '01000001','11111000','01011000','00100110','10010001'
];
const origins=new Set([
 'https://arcade-gtvq.onrender.com',
 'https://nocturnalkens80s-arcade.onrender.com',
 'https://https-nocturnal-arcade-onrender-com.onrender.com',
 'https://nocturnal-guess-who.onrender.com'
]);
const rooms=new Map(), seats=new Map();
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode=()=>Array.from({length:7},()=>alphabet[randomInt(alphabet.length)]).join('');
const idle=30*60*1000;
function remove(r){
 rooms.delete(r.code);
 r.players.forEach(p=>seats.delete(p.token));
}
setInterval(()=>{
 const now=Date.now();
 for(const r of rooms.values()){
  if(now-r.updated>idle || r.players.every(p=>now-p.seen>5*60*1000))remove(r);
 }
},30000).unref();
function requireThat(condition,status,message){
 if(!condition)throw Object.assign(new Error(message),{status});
}
function reset(r){
 r.winner=null;
 r.turn=(r.round-1)%2;
 r.log=[];
 for(const p of r.players){
  p.secret=null;
  p.again=false;
  p.answers={};
  p.left=traits.map((_,i)=>i);
 }
}
function snapshot(r,i){
 const p=r.players[i],other=r.players[1-i];
 return {
  code:r.code,version:r.version,public:r.public,round:r.round,seat:i,
  names:r.players.map(x=>x.name),ready:r.players.map(x=>x.secret!==null),
  online:!!other&&Date.now()-other.seen<25000,
  turn:r.turn,secret:p.secret,left:p.left,answers:p.answers,log:r.log,
  winner:r.winner,reveal:r.winner===null?null:other.secret,
  again:p.again,requested:!!other?.again
 };
}
function enter(a,now){
 // The browser generates a fresh 128-bit seat key on entry. Repeated requests
 // after a lost response return the same seat without admitting another player.
 let r=seats.get(a.token);
 if(r)return snapshot(r,r.players.findIndex(p=>p.token===a.token));
 let name=typeof a.name==='string'?a.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,18):'';
 requireThat(name,400,'Enter your name.');
 if(a.action==='create'){
  requireThat(rooms.size<1000,503,'All rooms are busy. Try again shortly.');
  let code=makeCode();
  while(rooms.has(code))code=makeCode();
  r={code,public:a.public===true,players:[],round:1,version:0};
  rooms.set(code,r);
 }else{
  r=rooms.get(a.code);
  requireThat(r,404,'Room not found. Check the code or ask for a new link.');
  requireThat(r.players.length===1,409,'That room already has two players.');
  if(name===r.players[0].name)name+=' (2)';
 }
 r.players.push({name,token:a.token,seen:now});
 seats.set(a.token,r);
 reset(r);
 r.version++;
 r.updated=now;
 return snapshot(r,r.players.length-1);
}
function move(a){
 const now=Date.now();
 if(a.action==='list'){
  return {rooms:[...rooms.values()].filter(r=>r.public&&r.players.length===1&&now-r.players[0].seen<25000)
   .slice(-30).map(r=>({code:r.code,name:r.players[0].name}))};
 }
 requireThat(typeof a.token==='string'&&/^[0-9a-f]{32}$/.test(a.token),400,'Invalid session.');
 if(a.action==='create'||a.action==='join')return enter(a,now);
 const r=rooms.get(a.code);
 requireThat(r&&seats.get(a.token)===r,410,'The room closed or expired. Start a new room to play again.');
 const i=r.players.findIndex(x=>x.token===a.token),p=r.players[i],other=r.players[1-i];
 p.seen=now;
 if(a.action==='state')return snapshot(r,i);
 if(a.action==='leave'){remove(r);return {closed:true}}
 requireThat(other&&a.round===r.round,409,'The round changed. Updating your board.');
 const id=a.id,valid=Number.isInteger(id)&&id>=0;
 if(a.action==='select'){
  requireThat(p.secret===null&&valid&&id<traits.length,409,'Choose one secret face.');
  p.secret=id;
 }else if(a.action==='again'){
  requireThat(r.winner!==null,409,'Finish this round first.');
  p.again=true;
  if(other.again){r.round++;reset(r)}
 }else{
  requireThat(r.winner===null&&p.secret!==null&&other.secret!==null&&r.turn===i&&a.version===r.version,
   409,'The turn changed. Updating your board.');
  if(a.action==='ask'){
   requireThat(valid&&id<traits[0].length,400,'Choose a question.');
   const value=traits[other.secret][id];
   const left=p.left.filter(n=>traits[n][id]===value);
   requireThat(left.length<p.left.length,409,'That question is already answered.');
   p.left=left;
   p.answers[id]=value==='1'?'Yes':'No';
   r.log.unshift({seat:i,q:id,answer:p.answers[id],remaining:left.length});
  }else if(a.action==='guess'){
   requireThat(valid&&p.left.includes(id),409,'Choose a remaining face.');
   if(id===other.secret)r.winner=i;
   else p.left=p.left.filter(n=>n!==id);
   r.log.unshift({seat:i,guess:id,correct:i===r.winner,remaining:p.left.length});
  }else requireThat(false,400,'Unknown move.');
  if(r.winner===null)r.turn=1-i;
 }
 r.updated=now;
 r.version++;
 return snapshot(r,i);
}
module.exports=async function arcadeRooms(req,res){
 const origin=req.headers.origin;
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Vary','Origin');
 res.setHeader('Content-Type','application/json');
 if(origin&&!origins.has(origin)){res.writeHead(403);res.end('{}');return}
 if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
 if(req.method==='OPTIONS'){
  res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'});
  res.end();return;
 }
 try{
  requireThat(req.method==='POST',405,'POST required.');
  let data='';
  req.setEncoding('utf8');
  for await(const part of req){
   data+=part;
   requireThat(data.length<=2048,413,'Message too long.');
  }
  const input=JSON.parse(data);
  requireThat(input&&typeof input.action==='string',400,'Invalid request.');
  res.end(JSON.stringify(move(input)));
 }catch(e){
  res.statusCode=e.status||400;
  res.end(JSON.stringify({error:e.status?e.message:'Invalid request.'}));
 }
};
