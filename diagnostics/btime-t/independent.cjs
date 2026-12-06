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
function val(v){if(v===null)return{nullValue:null};if(typeof v==='boolean')return{booleanValue:v};if(typeof v==='number')return Number.isSafeInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(typeof v==='string')return{stringValue:v};if(Array.isArray(v))return{arrayValue:{values:v.map(val)}};return{mapValue:{fields:fields(v)}}}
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
 Object.assign(u,{id,emperor:'Pilot',createdAt:now,lastSeen:now,serviceRevision:0,specialistBuilt:{}});
 const [p,q]=u.planets;
 const own=opts.foreign?B.uid:A.uid;
 for(const [pl,uid] of [[p,A.uid],[q,own]])Object.assign(pl,{ownerUid:uid,ownerName:'Test',isNpc:false,lastUpdated:now,resources:{metal:1000,crystal:1000,deuterium:1000},buildings:{},fleet:{},defenses:{},maxTemp:34,fieldsMax:240,mothershipHangars:[]});
 const key=x=>[x.g,x.s,x.p].join('_');
 const h=base+'/planets/'+key(p.coords),t=base+'/planets/'+key(q.coords),f=base+'/fleets/f';
 await seed(base,{founderUid:A.uid,ownerUid:A.uid,name:label,speed:1,galaxies:3,systemsPerGalaxy:100,playerCount:2,passcode:'',createdAt:now});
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
test('3h+3h, 48h absence, actual SDK transaction',async()=>{const x=await fixture('48h');await resolve(A,x);const v=await stock(x);if(mode==='red'){assert.equal(v.f.status,'returning');assert.ok(v.f.returnTime>Date.now()+2*H);assert.equal(res(v.t,'metal'),100);assert.equal(ships(v.h,'smallCargo'),0);console.log('RED_REPRODUCED original '+JSON.stringify({expected:x.R,actual:v.f.returnTime}));}else await assertCompleted(x)});
if(mode==='green'){
test('outbound elapsed only, retains future planned return',async()=>{const x=await fixture('outbound_only',{age:4});await resolve(A,x);const v=await stock(x);assert.equal(v.f.status,'returning');assert.equal(v.f.returnTime,x.R);assert.equal(res(v.t,'metal'),100);assert.equal(ships(v.h,'smallCargo'),0);await resolve(A,x);assert.deepEqual(await stock(x),v)});
test('returning already committed before absence, no duplicate delivery',async()=>{const x=await fixture('returning',{fleet:{status:'returning'}});await resolve(A,x);await assertCompleted(x,{delivery:false});assert.equal(res((await stock(x)).t,'metal'),0)});
test('historical future returning ETA stays intact',async()=>{const x=await fixture('future_return',{age:4,fleet:{status:'returning'}});const before=await stock(x);await resolve(A,x);assert.deepEqual(await stock(x),before)});
test('two actual authenticated users resolve same foreign transport concurrently',async()=>{const x=await fixture('race',{foreign:true,age:168});await Promise.all([resolve(A,x),resolve(B,x)]);await resolve(A,x);await assertCompleted(x)});
test('ACK lost after committed arrival, fresh session resumes once',async()=>{const x=await fixture('ack');const original=A.raw.runTransaction.bind(A.raw);let lost=false;A.raw.runTransaction=async(...args)=>{const v=await original(...args);if(!lost){lost=true;throw Error('diagnostic lost ACK after real commit')}return v};try{await resolve(A,x)}finally{A.raw.runTransaction=original}assert.ok(lost);assert.equal((await stock(x)).f.status,'returning');const rejoined=await client(A.email,false);assert.equal(rejoined.uid,A.uid);rejoined.W.UniversumUI.state.currentUniverse=structuredClone(x.u);await resolve(rejoined,x);await assertCompleted(x)});
test('AT04 early completion and unrelated actor denied by Rules',async()=>{const x=await fixture('early',{age:1});const before=await stock(x);await deny(A.raw.doc(x.f).update({status:'completed',phase:'COMPLETATA',resolved:true,completedAt:Date.now()}));await deny(C.raw.doc(x.f).update({status:'returning',phase:'IN RITORNO',arrivalTime:x.R,returnTime:x.R}));await resolve(A,x);assert.deepEqual(await stock(x),before)});
test('AT05 ordinary creation without checkpoint receipt denied',async()=>{const x=await fixture('forged',{noFleet:true,age:0});await deny(A.raw.doc(x.f).set({...x.fdata,departureTime:Date.now(),arrivalTime:Date.now()+10000,returnTime:Date.now()+20000}));assert.equal((await A.raw.doc(x.f).get({source:'server'})).exists,false)});
test('AT03/AT05 real ordinary dispatch, receipt unchanged during resolution',async()=>{const x=await fixture('dispatch',{noFleet:true,home:{fleet:{smallCargo:5},resources:{metal:10000,crystal:10000,deuterium:10000}}});const model=A.W.UniversumUI.state.currentUniverse;model.planets[0]=await A.read(x.h);model.planets[1]=await A.read(x.t);model.speed=1000;const before=await A.read(x.h);const launched=await A.G.launchOnlineFleet(model,0,model.planets[1].coords,'transport',{smallCargo:2},{metal:100,crystal:20,deuterium:5},{fuelPercent:100});const fk=x.base+'/fleets/'+launched.id,op=x.base+'/ordinaryDispatchOps/'+launched.id;const r=await A.read(op),f=await A.read(fk),after=await A.read(x.h);assert.ok(r?.receipt);assert.equal(after.fleet.smallCargo,3);assert.equal(before.resources.metal-after.resources.metal,100);assert.equal(before.resources.crystal-after.resources.crystal,20);assert.equal(f.returnTime-f.arrivalTime,f.arrivalTime-f.departureTime);assert.deepEqual(await A.read(op),r);assert.equal(f.status,'outbound');});
test('embargo rejects late transport without restarting return',async()=>{const x=await fixture('block',{foreign:true,target:{embargo:{attackerUid:B.uid,attackerName:'Other'}}});await resolve(A,x);await assertCompleted(x,{delivery:false,cargoAtHome:100});assert.equal(res((await stock(x)).t,'metal'),0)});
test('return with carrier manifest and Bacino receipt, replay',async()=>{const manifest=[{id:'mother_btime',fighters:44}];const x=await fixture('special',{fleet:{originPlanetId:'A',birthBacinoAt:123,ships:{invictus:1,crepuscolo:1,mothership:1,lightFighter:2},fleet:{invictus:1,crepuscolo:1,mothership:1,lightFighter:2},carrierHangars:manifest}});await resolve(A,x);const v=await stock(x);assert.equal(v.f.status,'completed');assert.equal(v.f.returnTime,x.R);assert.deepEqual(v.h.inbox.dockReturns.f.ships,{invictus:1,crepuscolo:1});assert.equal(v.h.inbox.dockReturns.f.birthBacinoAt,123);assert.deepEqual(v.h.inbox.hangarReturns.f,manifest);assert.equal(ships(v.h,'mothership'),1);assert.equal(ships(v.h,'lightFighter'),2);assert.equal(res(v.t,'metal'),100);await resolve(A,x);assert.deepEqual(await stock(x),v)});
}
(async()=>{let passed=0;try{
 A=await client(mode+'a@example.invalid');B=await client(mode+'b@example.invalid');C=await client(mode+'c@example.invalid');
 console.log('SDK '+firebase.SDK_VERSION+' Auth real emulator sessions '+[A.uid,B.uid,C.uid].join(',')+' mode='+mode+' root='+root);
 for(const [name,fn] of cases){try{await fn();passed++;console.log('PASS '+name)}catch(e){console.error('FAIL '+name+' '+e.stack);process.exitCode=1;}}
 console.log('RESULT '+mode+' '+passed+'/'+cases.length);
}catch(e){console.error(e.stack);process.exitCode=2}finally{await Promise.allSettled(apps.map(async a=>{await a.firestore().terminate();await a.delete()}))}})();
