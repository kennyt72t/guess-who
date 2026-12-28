const http=require('http'),fs=require('fs'),crypto=require('crypto');
const arcadeRooms=require('./arcade-rooms');
const rooms=new Map(), names='Alex Bella Chris Dana Eddie Fiona George Hana Ivan Jade Kenny Lola Max Nina Oscar Penny Quinn Rosa Sam Tina Uma Victor Wendy Xavier Zoe'.split(' ');
const traits=names.map((n,i)=>[i%2===0,i%3===0,i%5<2,i%4<2,i%7<3]);
const pick=()=>Math.floor(Math.random()*25);
http.createServer(async(req,res)=>{try{
if(req.url==='/arcade/rooms')return await arcadeRooms(req,res);
if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end(fs.readFileSync('index.html'))}
if(req.url==='/health'){return res.end('ok')}
if(req.url!='/api'||req.method!=='POST'){res.statusCode=404;return res.end()}
let raw='';for await(const c of req){raw+=c;if(raw.length>8192)throw Error('Too large')}const a=JSON.parse(raw),send=x=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(x))};
let r=rooms.get(a.code),p;
if(a.action==='list')return send([...rooms].filter(([k,v])=>v.public&&v.players.length===1&&!v.bot).map(([code,v])=>({code,name:v.players[0].name})));
if(a.action==='create'||a.action==='join'){if(a.action==='create'){a.code=crypto.randomBytes(3).toString('hex');r={players:[],public:!!a.public,bot:!!a.bot,turn:0,log:[],winner:null,round:1};rooms.set(a.code,r)}if(!r||r.players.length>=2)throw Error('Room unavailable');p={token:crypto.randomUUID(),name:String(a.name||'Player').slice(0,30),secret:null,again:false};r.players.push(p);if(r.bot)r.players.push({name:'Computer',secret:pick(),again:true,candidates:names.map((_,i)=>i)});return send({code:a.code,token:p.token})}
if(!r)throw Error('Room expired');let i=r.players.findIndex(x=>x.token===a.token);if(i<0)throw Error('Invalid player');p=r.players[i];let o=r.players[1-i];
if(a.action==='select'&&p.secret===null&&Number.isInteger(a.id)&&a.id>=0&&a.id<25)p.secret=a.id;
if(['ask','guess'].includes(a.action)&&o&&p.secret!==null&&o.secret!==null&&r.turn===i&&r.winner===null){
if(a.action==='ask'&&Number.isInteger(a.id)&&a.id>=0&&a.id<5){r.log.push(p.name+': '+['Glasses','Hat','Dark hair','Mustache','Earrings'][a.id]+'? '+(traits[o.secret][a.id]?'Yes':'No'));r.turn=1-i}
if(a.action==='guess'&&Number.isInteger(a.id)&&a.id>=0&&a.id<25){r.log.push(p.name+' guessed '+names[a.id]);r.winner=a.id===o.secret?i:1-i}
if(r.bot&&r.turn===1&&r.winner===null){let b=o,c=b.candidates;if(c.length<=2){let g=c[0];r.log.push('Computer guessed '+names[g]);r.winner=g===p.secret?1:0}else{let q=[0,1,2,3,4].sort((x,y)=>Math.abs(c.filter(j=>traits[j][x]).length-c.length/2)-Math.abs(c.filter(j=>traits[j][y]).length-c.length/2))[0];let yes=traits[p.secret][q];b.candidates=c.filter(j=>traits[j][q]===yes);r.log.push('Computer: '+['Glasses','Hat','Dark hair','Mustache','Earrings'][q]+'? '+(yes?'Yes':'No'));r.turn=0}}
}
if(a.action==='again'&&r.winner!==null){p.again=true;if(r.players.every(x=>x.again)){r.round++;r.turn=0;r.winner=null;r.log=[];r.players.forEach(x=>{x.secret=null;x.again=false});if(r.bot){o.secret=pick();o.again=true;o.candidates=names.map((_,j)=>j)}}}
send({i,players:r.players.map(x=>({name:x.name,ready:x.secret!==null})),secret:p.secret,turn:r.turn,winner:r.winner,log:r.log,round:r.round,again:p.again,reveal:r.winner!==null?o?.secret:null});
}catch(e){res.statusCode=400;res.end(JSON.stringify({error:e.message}))}}).listen(process.env.PORT||3000,'0.0.0.0');
