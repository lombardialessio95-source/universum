'use strict';
// Independent diagnostic only. Every game mutation is an authenticated SDK write.
// Admin REST is restricted to fixture seeding/readback on loopback.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=process.env.BTIME_ROOT,mode=process.env.BTIME_EXPECT;
const project='demo-universum-btime-t';
assert.ok(root && ['red','green'].includes(mode));
assert.equal(process.env.GCLOUD_PROJECT,project);
assert.equal(process.env.GOOGLE_CLOUD_PROJECT,project);
const host=process.env.FIRESTORE_EMULATOR_HOST,authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.match(host,/^127\.0\.0\.1:\d+$/);assert.match(authHost,/^127\.0\.0\.1:\d+$/);
const appmod=require('firebase/compat/app'),firebase=appmod.default||appmod;
require('firebase/compat/auth');require('firebase/compat/firestore');
assert.equal(firebase.SDK_VERSION,'10.12.2');
const apps=[],H=3600000,zero={metal:0,crystal:0,deuterium:0};
let serial=0;
function val(v){if(v instanceof Date)return{timestampValue:v.toISOString()};if(v===null)return{nullValue:null};if(typeof v==='boolean')return{booleanValue:v};if(typeof v==='number')return Number.isSafeInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(typeof v==='string')return{stringValue:v};if(Array.isArray(v))return{arrayValue:{values:v.map(val)}};return{mapValue:{fields:fields(v)}}}
function fields(v){return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,val(x)]))}
async function seed(k,d){const r=await fetch('http://'+host+'/v1/projects/'+project+'/databases/(default)/documents/'+k,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:fields(d)}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('seed '+r.status+' '+await r.text())}
const files=[...fs.readFileSync(path.join(root,'app.html'),'utf8').matchAll(/<script\s+src="\.\/([^" ]+\.js)"(?:\s+defer)?\s*><\/script>/g)].map(x=>x[1]).filter(x=>/^modules\/(data|engine|galaxy|online)\//.test(x)||['data.js','engine-core.js','engine-actions.js','galaxy.js','moon-merchant.js','multiplayer.js','missions-core.js','siege-missions.js'].includes(x));
assert(files.includes('modules/online/combat-resolver.js'));
async function client(email,register=true){
 const app=firebase.initializeApp({projectId:project,apiKey:'demo',appId:'demo-btime'},'btime'+(++serial));apps.push(app);
 const auth=app.auth();auth.useEmulator('http://'+authHost,{disableWarnings:true});
 await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
 const password='Demo-only-2026!';
 const res=register?await auth.createUserWithEmailAndPassword(email,password):await auth.signInWithEmailAndPassword(email,password);
 assert.ok(await res.user.getIdToken());const uid=res.user.uid;
 const raw=app.firestore();raw.settings({experimentalForceLongPolling:true});raw.useEmulator('127.0.0.1',Number(host.split(':')[1]));
 const doc={addEventListener(){},getElementById(){return null},querySelectorAll(){return []},createElement(){return {getContext(){return {}}}}},data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
 const W={document:doc,navigator:{},addEventListener(){},matchMedia(){return {matches:false,addListener(){}}},localStorage:storage,fbDB:raw,fbAuth:auth};
 for(const name of files)new Function('window','document','firebase','localStorage','navigator',fs.readFileSync(path.join(root,name),'utf8'))(W,doc,firebase,storage,W.navigator);
 const G=W.__UniversumMPModules;
 W.UniversumUI={state:{isMultiplayerMode:true},installRecoveredOnlineGame(u){this.state.currentUniverse=u}};
 return {app,auth,uid,email,raw,W,G,read:async k=>(await raw.doc(k).get({source:'server'})).data()};
}
let A,B,C;
const cases=[];const test=(n,f)=>cases.push([n,f]);
async function fixture(label,opts={}){
 const u=structuredClone(require(path.join(root,'tests/helpers/game.js')).uni(2));
 const id='bt_'+mode+'_'+label+'_'+(++serial),base='online_universes/'+id;
 const now=Date.now(),D=now-(opts.age??48)*H,R=D+6*H,At=D+3*H;
 Object.assign(u,{id,emperor:'Pilot',createdAt:now,lastSeen:now,serviceRevision:0,specialistBuilt:{},speed:opts.speed||1});
 const [p,q]=u.planets;
 const own=opts.foreign?B.uid:A.uid;
 for(const [pl,uid] of [[p,A.uid],[q,own]])Object.assign(pl,{ownerUid:uid,ownerName:'Test',isNpc:false,lastUpdated:now,resources:{metal:1000,crystal:1000,deuterium:1000},buildings:{},fleet:{},defenses:{},maxTemp:34,fieldsMax:240,mothershipHangars:[]});
 const key=x=>[x.g,x.s,x.p].join('_');
 const h=base+'/planets/'+key(p.coords),t=base+'/planets/'+key(q.coords),f=base+'/fleets/f';
 await seed(base,{founderUid:A.uid,ownerUid:A.uid,name:label,speed:opts.speed||1,galaxies:3,systemsPerGalaxy:100,playerCount:2,passcode:'',createdAt:now});
 for(const c of [A,B,C])await seed(base+'/players/'+c.uid,{uid:c.uid,nickname:'Test',serviceRevision:0,joinedAt:1,researches:u.researches,researchModelVersion:1,specialistBuilt:{},specialistFlights:[],serviceCheckpoint:now,checkpointPlanets:[key(p.coords),key(q.coords)]});
 await seed(h,p);await seed(t,q);
 const fdata={id:'f',schemaVersion:2,mission:'transport',status:'outbound',phase:'IN VIAGGIO',resolved:false,attackerUid:A.uid,attackerName:'Pilot',defenderUid:own,originCoords:p.coords,originKey:key(p.coords),targetCoords:q.coords,targetKey:key(q.coords),departureTime:D,arrivalTime:At,returnTime:R,ships:{smallCargo:2},fleet:{smallCargo:2},cargo:{metal:100,crystal:20,deuterium:5},carrierHangars:[],...opts.fleet};
 if(fdata.status==='returning'&&!opts.fleet?.arrivalTime){fdata.arrivalTime=R;fdata.returnTime=R;fdata.phase='IN RITORNO';fdata.cargo={...zero};}
 if(opts.target)await seed(t,{...q,...opts.target});
 if(opts.home)await seed(h,{...p,...opts.home});
 if(!opts.noFleet)await seed(f,fdata);
 for(const c of [A,B,C])c.W.UniversumUI.state.currentUniverse=structuredClone(u);
 return {id,base,h,t,f,u,R,At,D,fdata};
}
async function resolve(c,x){const snap=await c.raw.doc(x.f).get({source:'server'});assert.equal(snap.metadata.fromCache,false);c.G.getLiveFleetDocs=()=>[snap];await c.G.resolveArrivedOnlineFleets(x.id,1);}
async function stock(x){return {f:await A.read(x.f),h:await A.read(x.h),t:await A.read(x.t)}}
const res=(p,k)=>p.inbox?.resources?.[k]||0;
const ships=(p,k)=>p.inbox?.fleet?.[k]||0;
async function assertCompleted(x,{delivery=true,cargoAtHome=0}={}){const v=await stock(x);assert.equal(v.f.status,'completed');assert.equal(v.f.resolved,true);assert.equal(v.f.returnTime,x.R);assert.equal(ships(v.h,'smallCargo'),2);assert.equal(res(v.h,'metal'),cargoAtHome);if(delivery){assert.equal(res(v.t,'metal'),100);assert.equal(res(v.t,'crystal'),20);assert.equal(res(v.t,'deuterium'),5)}await resolve(A,x);assert.deepEqual(await stock(x),v);return v;}
async function deny(p){await assert.rejects(p,e=>String(e?.code||'').endsWith('permission-denied'))}

test('fractional server-aligned ETA preserved, both phases already expired',async()=>{
 const x=await fixture('fraction',{fleet:{arrivalTime:Date.now()-45*H+0.5,returnTime:Date.now()-42*H+0.5}});
 x.R=x.fdata.returnTime;await resolve(A,x);await assertCompleted(x);
});
test('active embargo 20D, terminal from actual exhaustion, cargo and fleet exactly once',async()=>{
 const at=Date.now()-7*24*H,cargo={metal:10,crystal:5,deuterium:20};
 const x=await fixture('active_embargo',{foreign:true,age:171,fleet:{mission:'embargo',status:'embargo',phase:'IN EMBARGO',ships:{smallCargo:1},fleet:{smallCargo:1},cargo,siegeDeuterium:20,siegeStartedAt:at,lastSiegeTickAt:at},target:{embargo:{fleetId:'f',attackerUid:A.uid,startedAt:at,deuterium:20}}});
 const duration=Math.max(5,A.W.UniversumGalaxy.getFleetSpeedAndFuel({speed:1,researches:{}},x.fdata.ships,A.W.UniversumGalaxy.calculateDistance(x.fdata.targetCoords,x.fdata.originCoords)).durationSec||60)*1000;
 await resolve(A,x);const v=await stock(x);
 assert.equal(v.f.status,'completed');assert.equal(v.f.returnTime,at+H/2+duration);
 assert.equal(v.t.embargo,null);assert.equal(v.f.siegeDeuterium,0);
 assert.equal(res(v.h,'metal'),10);assert.equal(res(v.h,'crystal'),5);assert.equal(res(v.h,'deuterium'),0);assert.equal(ships(v.h,'smallCargo'),1);
 await resolve(A,x);assert.deepEqual(await stock(x),v);
});
async function occupied(label,forfeit){
 const at=Date.now()-48*H,cargo={metal:10,crystal:5,deuterium:100};
 const x=await fixture(label,{foreign:true,age:51,noFleet:true,fleet:{mission:'occupy',status:'occupy',phase:'IN OCCUPAZIONE',occupationRulesVersion:2,ships:{smallCargo:1},fleet:{smallCargo:1},cargo,siegeStartedAt:at,lastSiegeTickAt:at}});
 const target=await A.read(x.t),O=A.W.UniversumOccupation;
 const terms={...O.start(x.fdata.ships,cargo,at),capacity:O.fleetStats(x.fdata.ships).capacity,epoch:'f',targetId:target.id};
 x.fdata.occupationTermsV2=terms;
 await seed(x.f,x.fdata);
 const slot={fleetId:'f',epoch:'f',targetId:target.id,ownerUid:B.uid,endAt:terms.endAt,forfeitedAt:null};
 if(forfeit){
   await seed(x.t,{...target,ownerUid:C.uid,occupation:null});
   await seed(x.base+'/occupationForfeitures/f',{...slot,targetKey:x.fdata.targetKey,forfeitedAt:new Date(terms.endAt+100)});
 }else{
   await seed(x.t,{...target,occupation:{version:2,fleetId:'f',epoch:'f',occupierUid:A.uid,startedAt:at,endAt:terms.endAt}});
   await seed(x.base+'/occupationSlots/'+x.fdata.targetKey,slot);
 }
 const expected=O.settle({terms,ships:x.fdata.ships,cargo,resources:forfeit?zero:target.resources,now:terms.endAt});
 await resolve(A,x);const v=await stock(x);
 assert.equal(v.f.status,'completed');assert.equal(v.f.returnTime,terms.endAt+(x.fdata.returnTime-x.fdata.arrivalTime));
 assert.equal(v.t.occupation,null);assert.equal(ships(v.h,'smallCargo'),1);
 for(const k of Object.keys(zero)){assert.equal(res(v.h,k),expected.cargo[k]);assert.equal(res(v.t,k),-expected.loot[k]||0);}
 if(!forfeit)for(const resource of Object.keys(zero)){
 const key=x.base+'/occupationBookings/f~'+resource;
 await deny(A.raw.doc(key).get({source:'server'}));
 const response=await fetch('http://'+host+'/v1/projects/'+project+'/databases/(default)/documents/'+key,{headers:{Authorization:'Bearer owner'},signal:AbortSignal.timeout(10000)});
 assert.equal(response.status,200);const b=(await response.json()).fields;
 assert.equal(b.resource.stringValue,resource);assert.equal(b.fleetId.stringValue,'f');
}
 await resolve(A,x);assert.deepEqual(await stock(x),v);
}
test('Occupation V2 expiry with booked settlement, both phases, real Rules',()=>occupied('v2_booked',false));
test('Occupation V2 forfeited target, no loot from new owner, real Rules',()=>occupied('v2_forfeit',true));
test('stationary Galattica returns carrier and manifest exactly once',async()=>{
 const manifest=[{id:'mother_gal',fighters:22}],key=A.uid+'~gal';
 const x=await fixture('gal_static',{fleet:{originGalatticaId:'gal',originGalatticaKey:key,ships:{mothership:1},fleet:{mothership:1},carrierHangars:manifest}});
 const ref=x.base+'/galattiche/'+key,origin=x.fdata.originCoords;
 await seed(ref,{ownerUid:A.uid,ownerName:'Pilot',version:2,destroyed:false,coordKey:[origin.g,origin.s,origin.p].join('_'),systemKey:[origin.g,origin.s].join('_'),updatedAt:Date.now(),state:{id:'gal',name:'Galattica',coords:origin,resources:{...zero},defenses:{},orbitingFleet:{},mothershipHangars:[]}});
 await resolve(A,x);const v=await stock(x),g=await A.read(ref);
 assert.equal(v.f.status,'completed');assert.equal(v.f.returnTime,x.R);
 assert.equal(g.version,3);assert.equal(g.state.orbitingFleet.mothership,1);assert.deepEqual(g.state.mothershipHangars,manifest);
 assert.equal(res(v.t,'metal'),100);assert.equal(ships(v.h,'mothership'),0);
 await resolve(A,x);assert.deepEqual(await A.read(ref),g);assert.deepEqual(await stock(x),v);
});
test('moved Galattica: a real new diversion is not backdated or credited early',async()=>{
 const key=A.uid+'~gal';
 const x=await fixture('gal_moved',{fleet:{originGalatticaId:'gal',originGalatticaKey:key}});
 const ref=x.base+'/galattiche/'+key,to={g:1,s:5,p:2};
 await seed(ref,{ownerUid:A.uid,version:2,destroyed:false,state:{id:'gal',coords:to,resources:{...zero},orbitingFleet:{},mothershipHangars:[]}});
 const before=Date.now(),dur=Math.max(1,A.W.UniversumGalaxy.getFleetSpeedAndFuel({speed:1,researches:{}},x.fdata.ships,A.W.UniversumGalaxy.calculateDistance(x.fdata.targetCoords,to)).durationSec)*20000;
 await resolve(A,x);const v=await stock(x),g=await A.read(ref);
 assert.equal(v.f.status,'returning');assert.equal(v.f.galatticaReturn,true);
 assert.ok(v.f.returnTime>=before+dur && v.f.returnTime<=Date.now()+dur);
 assert.equal(v.f.returnTime,v.f.arrivalTime);assert.equal(g.version,2);assert.equal(ships(v.h,'smallCargo'),0);assert.equal(res(v.t,'metal'),100);
 await resolve(A,x);assert.deepEqual(await stock(x),v);assert.deepEqual(await A.read(ref),g);
});
test('actual AT05 dispatch, reject overcapacity then genuine timed short return with permanent receipt',async()=>{
 const x=await fixture('dispatch_complete',{noFleet:true,speed:1000,home:{fleet:{smallCargo:5},resources:{metal:100000,crystal:100000,deuterium:100000}}});
 const u=A.W.UniversumUI.state.currentUniverse;u.planets[0]=await A.read(x.h);u.planets[1]=await A.read(x.t);
 const before=await A.read(x.h),profile=x.base+'/players/'+A.uid,p0=await A.read(profile);
 await assert.rejects(A.G.launchOnlineFleet(u,0,u.planets[1].coords,'transport',{smallCargo:1},{metal:50000,crystal:0,deuterium:0},{fuelPercent:100}));
 assert.deepEqual(await A.read(x.h),before);assert.deepEqual(await A.read(profile),p0);
 assert.equal((await A.raw.collection(x.base+'/fleets').get({source:'server'})).size,0);
 const launched=await A.G.launchOnlineFleet(u,0,u.planets[1].coords,'transport',{smallCargo:2},{metal:100,crystal:20,deuterium:5},{fuelPercent:100});
 x.f=x.base+'/fleets/'+launched.id;const op=x.base+'/ordinaryDispatchOps/'+launched.id,r=await A.read(op),f=await A.read(x.f),after=await A.read(x.h);
 assert.equal(r.receipt.status,'committed');assert.equal(after.fleet.smallCargo,3);
 assert.equal(before.resources.metal-after.resources.metal,100);assert.equal(before.resources.crystal-after.resources.crystal,20);
 x.R=f.returnTime;const wait=x.R-Date.now()+500;assert.ok(wait<45000,'short flight unexpectedly long');
 if(wait>0)await new Promise(r=>setTimeout(r,wait));
 await resolve(A,x);await assertCompleted(x);assert.deepEqual(await A.read(op),r);
});
(async()=>{let passed=0;try{
 A=await client(mode+'a2@example.invalid');B=await client(mode+'b2@example.invalid');C=await client(mode+'c2@example.invalid');
 console.log('SDK '+firebase.SDK_VERSION+' Auth real emulator sessions, extension '+mode+' root='+root);
 const selected=cases.filter(([n])=>n.startsWith('Occupation V2 expiry')||n.startsWith('stationary Galattica'));assert.equal(selected.length,2);
 for(const [name,fn] of selected){try{await fn();passed++;console.log('PASS '+name)}catch(e){console.error('FAIL '+name+' '+e.stack);process.exitCode=1;}}
 console.log('RESULT extension '+passed+'/'+selected.length);
}catch(e){console.error(e.stack);process.exitCode=2}finally{await Promise.allSettled(apps.map(async a=>{await a.firestore().terminate();await a.delete()}))}})();
