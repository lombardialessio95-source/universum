// Local Firestore emulator only. Start with the published rules on 127.0.0.1:8181.
// FIRESTORE_EMULATOR_HOST=127.0.0.1:8181 node tests/smoke_missiles_emulator.js
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const host=process.env.FIRESTORE_EMULATOR_HOST||'';
if(!/^127\.0\.0\.1:[1-9]\d*$/.test(host)){console.error('BLOCKED: FIRESTORE_EMULATOR_HOST must be an IPv4 loopback endpoint.');process.exit(2);}
const projectId='demo-universum-at05';
const root=path.resolve(process.env.MISSILE_ROOT||path.join(__dirname,'..'));
let firebase;try{const app=require('firebase/compat/app');firebase=app.default||app;require('firebase/compat/firestore');}catch(e){console.error('BLOCKED: Firebase Web SDK 10.14.1 not installed:',e.message);process.exit(2);}
const cp=structuredClone,apps=[];let serial=0;const runId=crypto.randomBytes(4).toString('hex');
const uid='pilot',origin={g:1,s:1,p:1},target={g:1,s:1,p:3};
function value(v){if(v===null)return{nullValue:null};if(typeof v==='boolean')return{booleanValue:v};if(typeof v==='number')return Number.isSafeInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(typeof v==='string')return{stringValue:v};if(Array.isArray(v))return{arrayValue:{values:v.map(value)}};return{mapValue:{fields:fields(v)}};}
function fields(v){return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,value(x)]));}
async function adminSet(key,data){const res=await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${key}`,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:fields(data)}),signal:AbortSignal.timeout(60000)});if(!res.ok)throw Error(`Emulator seed ${res.status}: ${await res.text()}`);}
const room=id=>'online_universes/'+id;
const player=id=>room(id)+'/players/'+uid;
const home=id=>room(id)+'/planets/1_1_1';
async function seed(label,{legacy=false}={}){
 const id=label+'_'+runId+'_'+(++serial),p={id:'p1',name:'home',ownerUid:uid,coords:origin,fleet:{lightFighter:10},resources:{metal:1000,crystal:1000,deuterium:100000},buildings:{},defenses:{},shipyardQueue:[],buildQueue:[],defenseQueue:[],mothershipHangars:[],lastUpdated:Date.now(),...(legacy?{}:{serviceRevision:2})};
 await adminSet(room(id),{name:id,speed:1,founderUid:uid,ownerUid:uid,passcode:'',createdAt:1,playerCount:1});
 await adminSet(player(id),{uid,joinedAt:1,researches:{},specialistFlights:[],...(legacy?{}:{serviceRevision:2})});
 await adminSet(home(id),p);await adminSet(room(id)+'/planets/1_1_3',{id:'enemy',ownerUid:'enemy',coords:target});
 return {id,speed:1,emperor:'Pilot',planets:[cp(p)],fleetsInFlight:[],researches:{},...(legacy?{}:{serviceRevision:2})};
}
const sb=global,win=global.window={document:{addEventListener(){}},addEventListener(){}};
sb.localStorage={getItem(){return null},setItem(){},removeItem(){}};
for(const [,file] of fs.readFileSync(root+'/app.html','utf8').matchAll(/<script src="\.\/([^"]+\.js)"/g)){
 if(/^(modules\/(engine|online|data|galaxy)\/|data.js|engine-actions.js|engine-core.js|galaxy.js|multiplayer.js|missions-core.js|siege-missions.js)/.test(file))require(root+'/'+file);
}
const app=firebase.initializeApp({apiKey:'demo',projectId,appId:'demo-test'});
const db=app.firestore();db.useEmulator('127.0.0.1',8181,{mockUserToken:{sub:uid}});
win.localStorage=sb.localStorage;
win.fbDB=db;win.fbAuth={currentUser:{uid}};sb.firebase=win.firebase=firebase;sb.structuredClone=structuredClone;
const M=win.UniversumMissiles,G=win.__UniversumMPModules;
(async()=>{
 await adminSet('online_control/release',{open:true,protocol:1});
 const u=await seed('strike'),p=u.planets[0];
 p.buildings.missileSilo=4;p.defenses={[M.IP]:6};u.researches={impulseDrive:1,weaponsTech:0};p.isNpc=false;
 await adminSet(home(u.id),p);await adminSet(player(u.id),{uid,serviceRevision:2,joinedAt:1,researches:u.researches,specialistFlights:[]});
 const r=room(u.id),t=r+'/planets/1_1_3';
 await adminSet(r+'/players/enemy',{uid:'enemy',researches:{armourTech:0}});
 await adminSet(t,{id:'enemy',ownerUid:'enemy',isNpc:false,coords:target,defenses:{antiBallisticMissile:1,rocketLauncher:20},resources:{metal:10},fleet:{lightFighter:7}});
 const order={id:M.IP,qty:2,priority:'rocketLauncher',owner:'enemy',planetId:'enemy',to:target};
 await M.online(u,p,order);
 const read=async k=>(await db.doc(k).get({source:'server'})).data();
 let a=await read(home(u.id)),b=await read(t);
 assert.equal(a.defenses[M.IP],4);assert.equal(b.inbox.defenses.rocketLauncher,-6);assert.equal(b.inbox.defenses[M.AB],-1);
 assert.equal(b.resources.metal,10);assert.equal(b.fleet.lightFighter,7);
 console.log('PASS strike');
 await assert.rejects(M.online(u,p,{...order,owner:'stranger'}),/Bersaglio/);
 assert.equal((await read(home(u.id))).defenses[M.IP],4);
 await M.online(u,p,order);
 assert.equal((await read(t)).inbox.defenses.rocketLauncher,-18);
 assert.equal((await read(home(u.id))).defenses[M.IP],2);
 const messages=await db.collection(r+'/messages').where('recipientUid','==',uid).get();
 assert.equal(messages.size,2);
 console.log('PASS stale target, second salvo, reports');
 const parallel=await Promise.allSettled([M.online(u,p,order),M.online(u,p,order)]);
 assert.equal(parallel.filter(x=>x.status==='fulfilled').length,1);
 assert.match(parallel.find(x=>x.status==='rejected').reason.message,/già in corso/);
 assert.equal((await read(home(u.id))).defenses[M.IP],0);
 assert.equal((await read(t)).inbox.defenses.rocketLauncher,-20);

 const extra=await seed('npc'),np=extra.planets[0];
 np.buildings.missileSilo=4;np.defenses={[M.IP]:2};np.isNpc=false;extra.researches={impulseDrive:1};
 await adminSet(home(extra.id),np);
 await adminSet(player(extra.id),{uid,serviceRevision:2,joinedAt:1,researches:extra.researches,specialistFlights:[]});
 const npc=room(extra.id)+'/planets/1_1_4';
 await adminSet(npc,{id:'npc',ownerUid:null,isNpc:true,coords:{g:1,s:1,p:4},defenses:{rocketLauncher:20}});
 await M.online(extra,np,{...order,owner:null,planetId:'npc',to:{g:1,s:1,p:4},qty:1});
 assert.equal((await read(npc)).inbox.defenses.rocketLauncher,-6);
 await M.online(extra,np,{id:M.IP,qty:1});
 assert.equal((await read(home(extra.id))).defenses[M.IP],0);
 console.log('PASS NPC and dismantling');
 const app2=firebase.initializeApp({apiKey:'demo',projectId,appId:'demo-defender'},'defender');
 try {
   const other=app2.firestore();
   other.useEmulator('127.0.0.1',8181,{mockUserToken:{sub:'enemy'}});
   const reports=await other.collection(r+'/messages').where('recipientUid','==','enemy').get();
   assert.equal(reports.size,3);
   assert.ok(reports.docs.every(d=>d.data().type==='missile'));
   const current=G._effectivePlanetView((await other.doc(t).get()).data(),1);
   assert.equal(current.defenses.rocketLauncher,0);
   assert.equal(current.defenses[M.AB],0);
   console.log('PASS concurrent launch, defender reports and inventory');
 } finally {await app2.delete();}

})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>app.delete());
