// F-MOV-C2-I01V: dock fleet launches and returns on unchanged Rules; loopback demo only.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const host=process.env.FIRESTORE_EMULATOR_HOST||'';
if(!/^127\.0\.0\.1:[1-9]\d*$/.test(host)){console.error('BLOCKED: FIRESTORE_EMULATOR_HOST must be an IPv4 loopback endpoint.');process.exit(2);}
const projectId='demo-universum-fmov-c2-i01v';
assert.equal(process.env.GCLOUD_PROJECT,projectId);assert.equal(process.env.GOOGLE_CLOUD_PROJECT,projectId);
const root=path.resolve(process.env.AT05_ROOT||path.join(__dirname,'..'));
const rules=fs.readFileSync(path.join(root,'firestore.rules'));
const ruleHash=crypto.createHash('sha1').update(`blob ${rules.length}\0`).update(rules).digest('hex');
// Rules under test are the local checkpoint, loaded by the isolated emulator.
let firebase;try{const app=require('firebase/compat/app');firebase=app.default||app;require('firebase/compat/firestore');}catch(e){console.error('BLOCKED: Firebase Web SDK 10.12.2 not installed:',e.message);process.exit(2);}
const cp=structuredClone,apps=[];let serial=0;const runId=crypto.randomBytes(4).toString('hex');
const uid='pilot',origin={g:1,s:1,p:1},target={g:1,s:1,p:3};
const localKey=id=>'universum:ordinary-departure:v1:'+JSON.stringify([uid,id]);
function value(v){if(v===null)return{nullValue:null};if(typeof v==='boolean')return{booleanValue:v};if(typeof v==='number')return Number.isSafeInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(typeof v==='string')return{stringValue:v};if(Array.isArray(v))return{arrayValue:{values:v.map(value)}};return{mapValue:{fields:fields(v)}};}
function fields(v){return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,value(x)]));}
async function adminSet(key,data){const res=await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${key}`,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:fields(data)}),signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error(`Emulator seed ${res.status}: ${await res.text()}`);}
const room=id=>'online_universes/'+id;
const player=id=>room(id)+'/players/'+uid;
const opPath=(id,op)=>room(id)+'/ordinaryDispatchOps/'+op;
function fullClient(model){
 const app=firebase.initializeApp({apiKey:'demo',projectId,appId:'demo-at05'},'at05-'+(++serial));apps.push(app);const raw=app.firestore();raw.settings({experimentalForceLongPolling:true});raw.useEmulator('127.0.0.1',Number(host.split(':')[1]),{mockUserToken:{sub:uid}});
 const doc={addEventListener(){},getElementById(){return null},querySelectorAll(){return []},createElement(){return {getContext(){return {}}}}};const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
 const W={document:doc,navigator:{},addEventListener(){},matchMedia(){return {matches:false,addListener(){}}},localStorage:storage,fbDB:raw,fbAuth:{currentUser:{uid,displayName:'Pilot',email:'pilot@example.invalid'}}};
 const paths=[...fs.readFileSync(path.join(root,'app.html'),'utf8').matchAll(/<script\s+src="\.\/([^" ]+\.js)"(?:\s+defer)?\s*><\/script>/g)].map(x=>x[1]).filter(x=>/^modules\/(data|engine|galaxy|online)\//.test(x)||['data.js','engine-core.js','engine-actions.js','galaxy.js','moon-merchant.js','multiplayer.js','missions-core.js','siege-missions.js'].includes(x));
 for(const name of paths)new Function('window','document','firebase','localStorage','navigator',fs.readFileSync(path.join(root,name),'utf8'))(W,doc,firebase,storage,W.navigator);
 const u=cp(model);
 // Only the presentation install is stubbed. All terminal evidence, reads, and writes use actual SDK and production modules.
 W.UniversumUI={state:{currentUniverse:u,isMultiplayerMode:true},toast(){},async exitToLobbyAfterServerRemoval(){this.state.currentUniverse=null;},startOnlineGame(fresh){this.state.currentUniverse=fresh;},installRecoveredOnlineGame(fresh){this.state.currentUniverse=fresh;this.state.isMultiplayerMode=true;}};
 return {G:W.__UniversumMPModules,W,u,raw,storage,read:k=>raw.doc(k).get({source:'server'})};
}

assert.equal(ruleHash,'1285ecbee7b2e9e6cb415c521367f3b72282481f');
async function world(label,speed,selection,deuterium=1e11){
 const model=cp(require(path.join(root,'tests/helpers/game.js')).uni(2));
 Object.assign(model,{id:'fmovc2v_'+label+'_'+runId+'_'+(++serial),serviceRevision:0,emperor:'Pilot',speed,createdAt:Date.now(),lastSeen:Date.now(),specialistBuilt:{}});
 Object.assign(model.researches,{combustionDrive:6,impulseDrive:4,hyperspaceDrive:4,computerTech:10});
 for(const p of model.planets)Object.assign(p,{ownerUid:uid,ownerName:'Pilot',maxTemp:34,fieldsMax:240,lastUpdated:Date.now(),isNpc:false});
 const h=model.planets[0];h.fleet=cp(selection);h.mothershipHangars=[{id:'empty',fighters:0},{id:'loaded',fighters:50}];h.bacinoSpaziale={status:'active',startedAt:123,invictusActive:4,invictusConstructions:[],crepuscolo:{status:'active'}};h.resources.deuterium=deuterium;model.planets[1].coords={g:1,s:2,p:2};
 const base=room(model.id),href=base+'/planets/1_1_2';
 await adminSet(base,{founderUid:uid,ownerUid:uid,name:label,speed,galaxies:3,systemsPerGalaxy:100,passcode:'',createdAt:1,playerCount:1});
 await adminSet(player(model.id),{uid,serviceRevision:0,joinedAt:1,nickname:'Pilot',researches:model.researches,specialistBuilt:{},specialistFlights:[],serviceCheckpoint:Date.now(),researchModelVersion:1,checkpointPlanets:model.planets.map(p=>[p.coords.g,p.coords.s,p.coords.p].join('_'))});
 for(const p of model.planets)await adminSet(base+'/planets/'+[p.coords.g,p.coords.s,p.coords.p].join('_'),p);
 const t=model.planets[1].coords;
 return {model,h,base,href,target:t,dref:base+'/planets/1_2_2'};
}

const cases=[],test=(n,f)=>cases.push([n,f]),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const stocked={mothership:2,lightFighter:12}, inv={invictus:1}, crep={crepuscolo:1}, mixed={invictus:1,crepuscolo:1,mothership:1,lightFighter:3}, speedy=10000;
const stock=async(a,x)=>(await a.read(x.href)).data(), dest=async(a,x)=>(await a.read(x.dref)).data(),profile=async(a,x)=>(await a.read(player(x.model.id))).data();
const fleetDocs=async(a,x)=>(await a.raw.collection(x.base+'/fleets').where('attackerUid','==',uid).get({source:'server'})).docs;
const ledgers=async(a,x)=>{const res=await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${x.base}/ordinaryDispatchOps`,{headers:{Authorization:'Bearer owner'},signal:AbortSignal.timeout(10000)});assert(res.ok);return (await res.json()).documents||[];};
const active=a=>a.W.UniversumUI.state.currentUniverse;
const index=(u,x)=>u.planets.findIndex(p=>p.id===x.h.id);
const quote=(a,x,f,mission='transport',target=x.target,pct=100)=>{
 const u=active(a),origin=u.planets[index(u,x)].coords,d=a.W.UniversumGalaxy.calculateDistance(origin,target),q=a.W.UniversumGalaxy.getFleetSpeedAndFuel(u,f,d,pct,{planetaryMission:mission});
 const model=require(path.join(root,'tests/helpers/fmov_a_model.js')),ref=model.proposed(model.specsFromCatalog(a.W.UniversumData,f,u.researches),d,pct/100,a.W.UniversumEngine.getEffectiveMilitarySpeed(u));
 assert.equal(q.ordinary,true);assert.equal(q.durationSec,Math.max(10,ref.round));assert.equal(q.fuelCost,ref.robust);assert.equal(q.capacity,Object.entries(f).reduce((n,[id,c])=>n+c*a.W.UniversumData.SHIPS[id].cargo,0));
 const preview=a.W.UniversumMissionsCore.getAdjustedFlightStats(u,f,d,pct,1,mission,'online');assert.equal(preview.durationSec,q.durationSec);assert.equal(preview.fuelCost,q.fuelCost);assert.equal(preview.capacity,q.capacity);
 const J=5000*(f.invictus||0)*Math.ceil(Math.abs(origin.s-target.s)/3);assert.equal(a.W.UniversumGalaxy.getInvictusJumpCost(origin,target,f.invictus||1),5000*(f.invictus||1)*Math.ceil(Math.abs(origin.s-target.s)/3));return {...preview,jumpFuel:J};
};
const launch=(a,x,f,cargo={},m='transport',q=quote(a,x,f,m),target=x.target,pct=100,id='loaded')=>a.G.launchOnlineFleet(active(a),index(active(a),x),target,m,f,cargo,{fuelPercent:pct,...(f.mothership?{carrierIds:[id]}:{}),expectedFlightStats:q});
const readFleet=async(a,x,id)=>(await a.read(x.base+'/fleets/'+id)).data();
const count=(p,k)=>p.fleet[k]||0;
const sorted=p=>(p.mothershipHangars||[]).slice().sort((a,b)=>a.id.localeCompare(b.id));
async function noLedger(a,x){assert.equal((await profile(a,x)).ordinaryDispatchReceipt,undefined);assert.equal((await ledgers(a,x)).length,0);assert.equal(a.G.ordinaryDepartureStatus(active(a),uid),null);}
async function verifyLaunch(a,x,b,p0,doc,f,q,cargo={},id='loaded'){
 const saved=await readFleet(a,x,doc.id),p=await stock(a,x),pr=await profile(a,x);
 assert.equal(saved.arrivalTime-saved.departureTime,q.durationSec*1000);assert.equal(saved.returnTime-saved.arrivalTime,q.durationSec*1000);assert.equal(saved.originPlanetId,b.id);assert.equal(saved.birthBacinoAt,123);assert.deepEqual(saved.ships,f);
 assert.deepEqual(saved.carrierHangars,f.mothership?b.mothershipHangars.filter(h=>h.id===id):[]);assert.deepEqual(sorted(p),sorted(b).filter(h=>!f.mothership||h.id!==id));
 assert.equal(p.bacinoSpaziale.invictusActive,b.bacinoSpaziale.invictusActive-(f.invictus||0));assert.equal(p.bacinoSpaziale.crepuscolo.status,f.crepuscolo?'inMission':b.bacinoSpaziale.crepuscolo.status);
 for(const k of ['mothership','lightFighter'])assert.equal(count(p,k),count(b,k)-(f[k]||0));for(const k of ['invictus','crepuscolo'])assert.equal(count(p,k),0);
 for(const k of ['metal','crystal','deuterium'])assert.equal(p.resources[k],b.resources[k]-(cargo[k]||0)-(k==='deuterium'?q.fuelCost+q.jumpFuel:0),k);
 assert.equal(pr.serviceRevision,p0.serviceRevision+1);await noLedger(a,x);assert.equal(saved.expectedFlightStats,undefined);assert.equal(saved.jumpFuel,undefined);
 console.log('DEBIT',JSON.stringify({id:doc.id,f,seconds:q.durationSec,F:q.fuelCost,J:q.jumpFuel,cargo}));return saved;
}
async function reconnect(x){const a=fullClient(x.model);const u=await a.G.joinOnlineUniverse(x.model.id,'');a.W.UniversumUI.state.currentUniverse=u;assert(index(u,x)>=0);return a;}
async function resolve(a,x){const docs=await fleetDocs(a,x),old=a.G.getLiveFleetDocs;a.G.getLiveFleetDocs=()=>docs.filter(d=>!d.data().resolved);try{await a.G.resolveArrivedOnlineFleets(x.model.id,active(a).speed);}finally{a.G.getLiveFleetDocs=old;}}
async function waitDue(doc){await sleep(Math.max(0,doc.arrivalTime-Date.now())+350);}
async function denied(a,x,fn,pattern,{allowRejoinLastSeen=false}={}){const b=await stock(a,x),d=await dest(a,x),p=await profile(a,x),ids=(await fleetDocs(a,x)).map(d=>d.id).sort();await assert.rejects(fn,pattern);assert.deepEqual(await stock(a,x),b);assert.deepEqual(await dest(a,x),d);const now=await profile(a,x);if(allowRejoinLastSeen){const {lastSeen:before,...expected}=p,{lastSeen:after,...actual}=now;assert(Number.isSafeInteger(before)&&before>=0);assert(Number.isSafeInteger(after)&&after>=before&&after<=Date.now());assert.deepEqual(actual,expected);console.log('REJOIN_LASTSEEN_ONLY',JSON.stringify({before,after}));}else assert.deepEqual(now,p);assert.deepEqual((await fleetDocs(a,x)).map(d=>d.id).sort(),ids);await noLedger(a,x);}
// R02 helpers: fixture-specific expectations, independent from normalizePlanet.
// Keep the raw snapshot intact. Only the eleven observed, absent defaults may be added.
function r02CanonicalDock(raw){
 assert(raw && typeof raw==='object' && !Array.isArray(raw),'expected dock object');
 assert(raw.crepuscolo && typeof raw.crepuscolo==='object' && !Array.isArray(raw.crepuscolo),'expected Crepuscolo object');
 assert(Number.isSafeInteger(raw.invictusActive)&&raw.invictusActive>=0,'invalid Invictus fixture');
 assert(Array.isArray(raw.invictusConstructions),'invalid construction fixture');
 const dock=cp(raw),c=dock.crepuscolo;
 const add=(o,k,v)=>{if(!Object.hasOwn(o,k))o[k]=v;};
 const paid=()=>({metal:0,crystal:0,deuterium:0});
 add(dock,'daysPaid',0);add(dock,'nextPaymentAt',0);add(dock,'paid',paid());
 add(dock,'everUsed',dock.invictusActive>0||dock.invictusConstructions.length>0||!!dock.crepuscolo);
 add(dock,'galatticaConstruction',null);
 add(c,'daysPaid',0);add(c,'daysTotal',100);add(c,'nextPaymentAt',0);add(c,'paid',paid());
 add(c,'repairKind',null);add(c,'projectKind',c.status==='repairing'?(c.repairKind||'battle'):'build');
 return dock;
}
function r02AssertHydrated(raw,actual){assert.deepEqual(actual,r02CanonicalDock(raw),'hydrated dock differs beyond explicit defaults');}
function r02AssertPresence(before,after,now=Date.now()){
 const {lastSeen:b,...expected}=before,{lastSeen:a,...actual}=after;
 assert(Number.isSafeInteger(b)&&b>=0);assert(Number.isSafeInteger(a)&&a>=b&&a<=now);
 assert.deepEqual(actual,expected,'profile changed beyond lastSeen');
}
function r02AssertServerPlanet(before,after,{allowDockDefaults=false}={}){
 if(!allowDockDefaults||before.bacinoSpaziale==null){assert.deepEqual(after,before,'server planet changed');return false;}
 const expected=cp(before);expected.bacinoSpaziale=r02CanonicalDock(before.bacinoSpaziale);
 if(require('node:util').isDeepStrictEqual(after,before))return false;
 assert.deepEqual(after,expected,'server planet changed beyond exact dock defaults');
 return true;
}
function r02AssertLocalPlanet(raw,local){
 assert.equal(local.id,raw.id);assert.deepEqual(local.coords,raw.coords);
 // The two residual fixtures have empty queues, no fuel-burning fusion or specialists,
 // and resources already above storage caps. Do not waive resource equality.
 assert.deepEqual(local.resources,raw.resources,'unexpected progress/resource delta at join');
 assert.deepEqual(local.fleet,raw.fleet,'local orbital stock');
 assert.deepEqual(sorted(local),sorted(raw),'local hangars');
 if(raw.bacinoSpaziale==null)assert.equal(local.bacinoSpaziale,raw.bacinoSpaziale);
 else r02AssertHydrated(raw.bacinoSpaziale,local.bacinoSpaziale);
}
function r02AssertFleetList(before,after){
 const ids=a=>a.map(x=>x.id);
 assert.equal(new Set(ids(before)).size,before.length);assert.equal(new Set(ids(after)).size,after.length);
 assert.deepEqual(after,before,'server fleet documents changed');
}
function r02AssertLocalFleets(server,local){
 const ids=local.map(f=>f.id).sort();assert.equal(new Set(ids).size,ids.length);
 assert.deepEqual(ids,server.map(f=>f.id).sort(),'local fleet IDs');
 for(const row of server){const f=local.find(q=>q.id===row.id);for(const k of ['ships','carrierHangars','cargo','originPlanetId','birthBacinoAt','departureTime','arrivalTime','returnTime','status','mission','resolved'])assert.deepEqual(f[k],row.data[k],`local fleet ${row.id} ${k}`);}
}
function r02AssertAfterDock(raw,ships,actual){
 const expected=r02CanonicalDock(raw);
 assert(expected.invictusActive>=(ships.invictus||0));expected.invictusActive-=ships.invictus||0;
 if(ships.crepuscolo){assert.equal(ships.crepuscolo,1);assert.equal(expected.crepuscolo.status,'active');expected.crepuscolo.status='inMission';}
 assert.deepEqual(actual,expected,'persisted dock after launch');
}
async function r02Snapshot(a,x){
 const origin=await stock(a,x),destination=await dest(a,x),player=await profile(a,x);
 const fleets=(await fleetDocs(a,x)).map(d=>({id:d.id,data:d.data()})).sort((a,b)=>a.id.localeCompare(b.id));
 return cp({origin,destination,player,fleets});
}
function r02AssertUnchanged(before,after,{rejoin=false,allowDockDefaults=false}={}){
 const materialized=r02AssertServerPlanet(before.origin,after.origin,{allowDockDefaults});
 r02AssertServerPlanet(before.destination,after.destination);
 if(rejoin)r02AssertPresence(before.player,after.player);else assert.deepEqual(after.player,before.player);
 r02AssertFleetList(before.fleets,after.fleets);
 return materialized;
}
async function r02VerifyJoin(fresh,x,before){
 const u=active(fresh);assert.equal(fresh.W.UniversumData.CREPUSCOLO.buildDays,100);
 const after=await r02Snapshot(fresh,x);
 const materialized=r02AssertUnchanged(before,after,{rejoin:true,allowDockDefaults:true});
 const added={};if(materialized){const raw=before.origin.bacinoSpaziale,normalized=after.origin.bacinoSpaziale;for(const k of Object.keys(normalized))if(!Object.hasOwn(raw,k))added[k]=normalized[k];for(const k of Object.keys(normalized.crepuscolo))if(!Object.hasOwn(raw.crepuscolo,k))added['crepuscolo.'+k]=normalized.crepuscolo[k];}
 console.log('R02_JOIN_SERVER_DOCK',JSON.stringify({state:materialized?'exact-defaults-persisted':'raw-unchanged',added}));
 assert.equal(u.serviceRevision,after.player.serviceRevision);
 r02AssertLocalPlanet(before.origin,u.planets[index(u,x)]);
 const d=u.planets.find(p=>p.id===before.destination.id);assert(d,'destination missing from join');r02AssertLocalPlanet(before.destination,d);
 r02AssertLocalFleets(before.fleets,u.fleetsInFlight);await noLedger(fresh,x);
 return after;
}
async function r02VerifyNext(fresh,x,before,next,ships,q){
 await verifyLaunch(fresh,x,before.origin,before.player,next,ships,q);
 const after=await r02Snapshot(fresh,x);
 r02AssertAfterDock(before.origin.bacinoSpaziale,ships,after.origin.bacinoSpaziale);
 const expectedFleet=cp(before.origin.fleet);for(const [id,n] of Object.entries(ships))if(id!=='invictus'&&id!=='crepuscolo'){assert((expectedFleet[id]||0)>=n);expectedFleet[id]-=n;}
 assert.deepEqual(after.origin.fleet,expectedFleet,'full orbital stock after launch');
 assert.deepEqual(after.origin.defenses,before.origin.defenses,'origin defenses');
 for(const k of ['researches','researchQueue','specialistBuilt','specialistFlights','checkpointPlanets'])assert.deepEqual(after.player[k],before.player[k],`profile ${k} changed during launch`);
 assert.equal(after.origin.serviceRevision,before.player.serviceRevision+1);
 assert.equal(after.destination.serviceRevision,before.player.serviceRevision+1);
 for(const k of ['resources','fleet','mothershipHangars','bacinoSpaziale','defenses'])assert.deepEqual(after.destination[k],before.destination[k],`destination ${k} changed during launch`);
 assert.equal(after.fleets.length,before.fleets.length+1);
 assert(!before.fleets.some(f=>f.id===next.id));
 const previous=after.fleets.filter(f=>f.id!==next.id);r02AssertFleetList(before.fleets,previous);
 await noLedger(fresh,x);
 console.log('R02_POST_LAUNCH_INTEGRITY',JSON.stringify({next:next.id,previous:before.fleets.map(f=>f.id),revision:after.player.serviceRevision}));
}
// end R02 helpers
async function cycle(f,m,delay=0,pct=100){
 const x=await world(m+'_'+Object.keys(f).join('_'),speedy,stocked),a=fullClient(x.model),b=await stock(a,x),d0=await dest(a,x),p0=await profile(a,x),q=quote(a,x,f,m,x.target,pct),cargo={metal:100,crystal:21,deuterium:7};assert.equal(q.durationSec,10);
 const original=a.raw.runTransaction.bind(a.raw);let staged=0;const start=Date.now();if(delay)a.raw.runTransaction=(fn,...args)=>original(async tx=>{const r=await fn(tx);staged++;await sleep(delay);return r;},...args);
 let doc;try{doc=await launch(a,x,f,cargo,m,q,x.target,pct);}finally{a.raw.runTransaction=original;}if(delay){assert.equal(staged,1);assert(Date.now()-start>=delay);console.log('METRIC delay5500 accepted elapsed='+ (Date.now()-start));}
 let saved=await verifyLaunch(a,x,b,p0,doc,f,q,cargo);await waitDue(saved);await resolve(a,x);saved=await readFleet(a,x,doc.id);assert.equal(saved.status,'returning');assert.equal(saved.arrivalTime,saved.returnTime);
 const special=Object.fromEntries(Object.entries(f).filter(([id])=>['invictus','crepuscolo'].includes(id)));assert.deepEqual(saved.ships,m==='deploy'?special:f);assert.deepEqual(saved.cargo,{metal:0,crystal:0,deuterium:0});
 const d1=await dest(a,x);for(const [k,n] of Object.entries(cargo))assert.equal(d1.inbox.resources[k],n);if(m==='deploy'&&f.mothership)assert.deepEqual(d1.inbox.hangarReturns[doc.id],[{id:'loaded',fighters:50}]);
 await resolve(a,x);assert.deepEqual(await dest(a,x),d1);await waitDue(saved);await resolve(a,x);assert.equal((await readFleet(a,x,doc.id)).status,'completed');
 const home1=await stock(a,x),receipt=home1.inbox.dockReturns[doc.id];assert.equal(receipt.originPlanetId,b.id);assert.equal(receipt.birthBacinoAt,123);assert.deepEqual(receipt.ships,{invictus:f.invictus||0,crepuscolo:f.crepuscolo||0});if(m==='transport'&&f.mothership)assert.deepEqual(home1.inbox.hangarReturns[doc.id],[{id:'loaded',fighters:50}]);await resolve(a,x);assert.deepEqual(await stock(a,x),home1);assert.deepEqual(await dest(a,x),d1);
 for(let k=0;k<2;k++){
  await a.G.syncPlayerState(active(a),{force:true});const h=await stock(a,x),d=await dest(a,x);assert.equal(h.bacinoSpaziale.invictusActive,4);assert.equal(h.bacinoSpaziale.crepuscolo.status,'active');assert.equal(h.inbox,undefined);assert.equal(d.inbox,undefined);
  for(const key of ['mothership','lightFighter']){const n=m==='deploy'?(f[key]||0):0;assert.equal(count(h,key),count(b,key)-n);assert.equal(count(d,key),count(d0,key)+n);}
  for(const key of ['invictus','crepuscolo']){assert.equal(count(h,key),0);assert.equal(count(d,key),0);}
  for(const key of ['metal','crystal','deuterium']){assert.equal(h.resources[key],b.resources[key]-cargo[key]-(key==='deuterium'?q.fuelCost+q.jumpFuel:0));assert.equal(d.resources[key],d0.resources[key]+cargo[key]);}
  assert.deepEqual(sorted(h),sorted(b).filter(h=>m!=='deploy'||!f.mothership||h.id!=='loaded'));assert.deepEqual(sorted(d),m==='deploy'&&f.mothership?[{id:'loaded',fighters:50}]:[]);await noLedger(a,x);
 }
 console.log('RETURN_AND_DELIVERY_ONCE',m,JSON.stringify(f));
}
test('Invictus single real transport',()=>cycle(inv,'transport'));
test('Crepuscolo single real transport',()=>cycle(crep,'transport',0,50));
test('mixed Madre transport with 5500ms before commit',()=>cycle(mixed,'transport',5500,50));
test('mixed Madre Schiera with dock return',()=>cycle(mixed,'deploy'));
for(const f of [inv,crep,mixed])for(const kind of ['stiva','deuterio'])for(const delta of [-1,0,1])test('boundary '+kind+' '+delta+' '+JSON.stringify(f),async()=>{
 // A deterministic independent calculation of the exact debit is made using the real quote in an unseeded client before creating the test world.
 const sample=cp(require(path.join(root,'tests/helpers/game.js')).uni(2));sample.speed=speedy;Object.assign(sample.researches,{combustionDrive:6,impulseDrive:4,hyperspaceDrive:4,computerTech:10});const tmp=fullClient(sample),q0=quote(tmp,{h:sample.planets[0],target:{g:1,s:2,p:2}},f);const fuel=q0.fuelCost+q0.jumpFuel;
 const load=kind==='stiva'?q0.capacity-fuel+delta:7;const x=await world(kind+'_'+(delta+1),speedy,stocked,kind==='deuterio'?fuel+load+delta:1e11),a=fullClient(x.model),q=quote(a,x,f),b=await stock(a,x),p0=await profile(a,x);assert.equal(q.fuelCost+q.jumpFuel,fuel);
 const fn=()=>launch(a,x,f,{deuterium:load},'transport',q);if(kind==='stiva'?delta>0:delta<0)await denied(a,x,fn,/Capacità|insufficienti/);else {const doc=await fn();await verifyLaunch(a,x,b,p0,doc,f,q,{deuterium:load});}
});
test('stale F/J/time/capacity and intergalactic Invictus: no mutation',async()=>{
 const x=await world('stale',speedy,stocked),a=fullClient(x.model),q=quote(a,x,mixed);for(const change of [{jumpFuel:q.jumpFuel+1},{fuelCost:q.fuelCost+1},{durationSec:q.durationSec+1},{capacity:q.capacity-1}])await denied(a,x,()=>launch(a,x,mixed,{},'transport',{...q,...change}),{code:'flight-quote-changed'});
 for(const f of [inv,mixed])await denied(a,x,()=>launch(a,x,f,{},'transport',q,{g:2,s:2,p:2}),/galassie/);
});
test('11500ms before commit: atomic rejection then fresh launch',async()=>{
 const x=await world('expired',speedy,stocked),a=fullClient(x.model),b=await stock(a,x),p0=await profile(a,x),q=quote(a,x,mixed),original=a.raw.runTransaction.bind(a.raw);let staged=0;
 a.raw.runTransaction=(fn,...args)=>original(async tx=>{const r=await fn(tx);staged++;await sleep(11500);return r;},...args);
 try{await denied(a,x,()=>launch(a,x,mixed,{},'transport',q),e=>String(e.code).endsWith('permission-denied'));}finally{a.raw.runTransaction=original;}assert.equal(staged,1);
 const doc=await launch(a,x,mixed,{},'transport',q);await verifyLaunch(a,x,b,p0,doc,mixed,q);console.log('EXPECTED_DENIAL expired dock fleet; next launch succeeded');
});
test('lost response after commit, stale retry, real join, new distinct dispatch',async()=>{
 const x=await world('lost',speedy,stocked),a=fullClient(x.model),b=await stock(a,x),p0=await profile(a,x),q=quote(a,x,mixed),original=a.raw.runTransaction.bind(a.raw);let commits=0;
 a.raw.runTransaction=async(fn,...args)=>{await original(fn,...args);commits++;throw Object.assign(Error('simulated lost response'),{code:'unavailable'});};try{await assert.rejects(launch(a,x,mixed,{},'transport',q),/lost response/);}finally{a.raw.runTransaction=original;}assert.equal(commits,1);
 const docs=await fleetDocs(a,x);assert.equal(docs.length,1);const f=docs[0],stored=await verifyLaunch(a,x,b,p0,f,mixed,q);const beforeRetry=await r02Snapshot(a,x);await denied(a,x,()=>launch(a,x,mixed,{},'transport',q),undefined,{allowRejoinLastSeen:true});
 const beforeJoin=await r02Snapshot(a,x);r02AssertUnchanged(beforeRetry,beforeJoin,{rejoin:true});const fresh=await reconnect(x),u=active(fresh);const joined=await r02VerifyJoin(fresh,x,beforeJoin);assert.equal(u.serviceRevision,beforeJoin.player.serviceRevision);assert.equal(u.fleetsInFlight.filter(d=>d.id===f.id).length,1);assert.deepEqual(u.fleetsInFlight.find(d=>d.id===f.id).carrierHangars,stored.carrierHangars);
 const q2=quote(fresh,x,inv),next=await launch(fresh,x,inv,{},'transport',q2);assert.notEqual(next.id,f.id);await r02VerifyNext(fresh,x,joined,next,inv,q2);assert.equal((await fleetDocs(fresh,x)).length,2);assert.deepEqual(await readFleet(fresh,x,f.id),stored);console.log('LOST_RESPONSE real commit once; fresh login and distinct next dispatch');
});
test('legitimate hangar conflict, stale revision, real join',async()=>{
 const x=await world('conflict',speedy,stocked),a=fullClient(x.model),b=fullClient(x.model),p0=await profile(a,x);await b.G.changeOnlineMothershipHangar(b.u,0,'loaded',-1);const after=await stock(a,x),p1=await profile(a,x);assert.equal(after.mothershipHangars.find(h=>h.id==='loaded').fighters,49);assert.equal(after.fleet.lightFighter,13);assert(p1.serviceRevision>p0.serviceRevision);
 const beforeRetry=await r02Snapshot(a,x),stale=active(a);assert.deepEqual(beforeRetry.origin,after);assert.deepEqual(beforeRetry.player,p1);assert.equal(stale.serviceRevision,p0.serviceRevision);assert(p1.serviceRevision>stale.serviceRevision);await assert.rejects(launch(a,x,mixed));assert.deepEqual(await stock(a,x),after);assert.equal((await fleetDocs(a,x)).length,0);const beforeJoin=await r02Snapshot(a,x);r02AssertUnchanged(beforeRetry,beforeJoin,{rejoin:active(a)!==stale});await noLedger(a,x);
 const fresh=await reconnect(x);const joined=await r02VerifyJoin(fresh,x,beforeJoin);assert.equal(active(fresh).serviceRevision,p1.serviceRevision);const q=quote(fresh,x,mixed),doc=await launch(fresh,x,mixed,{},'transport',q);await r02VerifyNext(fresh,x,joined,doc,mixed,q);assert.deepEqual((await readFleet(fresh,x,doc.id)).carrierHangars,[{id:'loaded',fighters:49}]);console.log('CONFLICT stale rejected, real rejoin and fresh manifest 49');
});
// R01: select only the original groups 25 and 26; do not execute the 24 historical PASS groups.
assert.equal(cases.length,26);assert.equal(cases[24][0],'lost response after commit, stale retry, real join, new distinct dispatch');assert.equal(cases[25][0],'legitimate hangar conflict, stale revision, real join');cases.splice(0,24);
(async()=>{try{assert((await fetch(`http://${host}/`,{signal:AbortSignal.timeout(5000)})).ok);assert.equal(firebase.SDK_VERSION,'10.12.2');console.log(`SDK=${firebase.SDK_VERSION}; Rules Git blob=${ruleHash}; project=${projectId}`);let pass=0;for(const [name,fn] of cases){try{await fn();pass++;console.log('PASS '+name);}catch(e){console.error('FAIL '+name+': '+e.stack);process.exitCode=1;break;}}console.log(JSON.stringify({total:cases.length,pass}));}catch(e){console.error(e.stack);process.exitCode=2;}finally{await Promise.allSettled(apps.map(async a=>{await a.firestore().terminate();await a.delete();}));}})();
