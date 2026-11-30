// C3-I01A-V: ordinary expeditions only. Real SDK, frozen Rules, isolated demo.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const host=process.env.FIRESTORE_EMULATOR_HOST||'';
if(!/^127\.0\.0\.1:[1-9]\d*$/.test(host)){console.error('BLOCKED: FIRESTORE_EMULATOR_HOST must be an IPv4 loopback endpoint.');process.exit(2);}
const projectId='demo-universum-fmov-c3-i01av';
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
 W.UniversumUI={state:{currentUniverse:u,isMultiplayerMode:true},toast(){},startOnlineGame(fresh){this.state.currentUniverse=fresh;},installRecoveredOnlineGame(fresh){this.state.currentUniverse=fresh;this.state.isMultiplayerMode=true;}};
 return {G:W.__UniversumMPModules,W,u,raw,storage,read:k=>raw.doc(k).get({source:'server'})};
}

assert.equal(ruleHash,'1285ecbee7b2e9e6cb415c521367f3b72282481f');
async function world(label,speed,selection,deuterium=1e11){
 const model=cp(require(path.join(root,'tests/helpers/game.js')).uni(2));
 Object.assign(model,{id:'fmovc3_' +label+'_'+runId+'_'+(++serial),serviceRevision:0,emperor:'Pilot',speed,createdAt:Date.now(),lastSeen:Date.now(),specialistBuilt:{}});
 Object.assign(model.researches,{combustionDrive:6,impulseDrive:4,hyperspaceDrive:4,computerTech:10,expeditionTech:6});
 for(const p of model.planets)Object.assign(p,{ownerUid:uid,ownerName:'Pilot',maxTemp:34,fieldsMax:240,lastUpdated:Date.now(),isNpc:false});
 const h=model.planets[0];h.fleet=cp(selection);h.mothershipHangars=[];h.resources.deuterium=deuterium;
 const base=room(model.id),href=base+'/planets/1_1_2';
 await adminSet(base,{founderUid:uid,ownerUid:uid,name:label,speed,galaxies:3,systemsPerGalaxy:100,passcode:'',createdAt:1,playerCount:1});
 await adminSet(player(model.id),{uid,serviceRevision:0,joinedAt:1,nickname:'Pilot',researches:model.researches,specialistBuilt:{},specialistFlights:[],serviceCheckpoint:Date.now(),researchModelVersion:1,checkpointPlanets:model.planets.map(p=>[p.coords.g,p.coords.s,p.coords.p].join('_'))});
 for(const p of model.planets)await adminSet(base+'/planets/'+[p.coords.g,p.coords.s,p.coords.p].join('_'),p);
 const t={g:1,s:2,p:16};
 return {model,h,base,href,target:t,dref:base+'/planets/1_2_2'};
}
const cases=[],test=(n,f)=>cases.push([n,f]),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const f={smallCargo:10},stocked={smallCargo:20},active=a=>a.W.UniversumUI.state.currentUniverse;
const stock=async(a,x)=>(await a.read(x.href)).data(),profile=async(a,x)=>(await a.read(player(x.model.id))).data();
const readFleet=async(a,x,id)=>(await a.read(x.base+'/fleets/'+id)).data();
const fleetDocs=async(a,x)=>(await a.raw.collection(x.base+'/fleets').where('attackerUid','==',uid).get({source:'server'})).docs;
const ops=async(a,x)=>{const res=await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${x.base}/ordinaryDispatchOps`,{headers:{Authorization:'Bearer owner'},signal:AbortSignal.timeout(10000)});assert(res.ok);return (await res.json()).documents||[];};
const snapshot=async(a,x)=>({origin:await stock(a,x),destination:(await a.read(x.dref)).data(),player:await profile(a,x),fleets:(await fleetDocs(a,x)).map(d=>({id:d.id,data:d.data()})).sort((a,b)=>a.id.localeCompare(b.id)),ops:(await ops(a,x)).sort((a,b)=>a.name.localeCompare(b.name))});
function quote(a,x,pct,hours,mission='explore'){
 const u=active(a),d=a.W.UniversumGalaxy.calculateDistance(u.planets[0].coords,x.target);assert.equal(d,2795);
 const q=a.W.UniversumMissionsCore.getAdjustedFlightStats(u,f,d,pct,hours,mission,'online');
 const ref=require(path.join(root,'tests/helpers/fmov_a_model.js')),r=ref.proposed(ref.specsFromCatalog(a.W.UniversumData,f,u.researches),d,pct/100,a.W.UniversumEngine.getEffectiveMilitarySpeed(u));
 const h=Math.min(7,Math.max(1,Math.floor(Number(hours)||1))),H=Math.max(15,Math.floor(h*3600/Math.sqrt(u.speed)));
 assert.equal(q.ordinary,true);assert.deepEqual([q.fuelCost,q.holdFuelCost,q.durationSec,q.holdDurationSec,q.exploreHours,q.capacity],[r.robust,Math.ceil(r.robust*.25*(h-1)),Math.max(10,r.round),H,h,50000]);return q;
}
const launch=(a,x,pct,hours,mission='explore',cargo={},fee=false,q=quote(a,x,pct,hours,mission))=>a.G.launchOnlineFleet(active(a),0,x.target,mission,f,cargo,{fuelPercent:pct,...(mission==='expedition'?{expeditionHours:hours}:{exploreHours:hours}),blackHole:fee,expectedFlightStats:q});
async function verify(a,x,b,p0,doc,q,cargo={},fee=false){
 const s=await readFleet(a,x,doc.id),h=await stock(a,x),p=await profile(a,x),op=(await a.read(opPath(x.model.id,doc.id))).data();const debit={metal:cargo.metal||0,crystal:cargo.crystal||0,deuterium:(cargo.deuterium||0)+q.fuelCost+q.holdFuelCost+(fee?50000:0)};
 assert.equal(s.mission,'expedition');assert.equal(s.expeditionHours,q.exploreHours);assert.equal(s.blackHole,fee);assert.equal(s.status,'outbound');assert.equal(s.resolved,false);assert.deepEqual(s.ships,f);assert.deepEqual(s.carrierHangars,[]);assert.deepEqual(s.cargo,{metal:cargo.metal||0,crystal:cargo.crystal||0,deuterium:cargo.deuterium||0});
 assert.equal(s.zoneArrivalTime-s.departureTime,q.durationSec*1000);assert.equal(s.explorationEndTime-s.zoneArrivalTime,q.holdDurationSec*1000);assert.equal(s.arrivalTime,s.explorationEndTime);assert.equal(s.returnTime-s.arrivalTime,q.durationSec*1000);assert.equal(s.travelDurationMs,q.durationSec*1000);assert.equal(s.returnTravelDurationMs,q.durationSec*1000);assert.equal(s.explorationHoldMs,q.holdDurationSec*1000);
 for(const k of Object.keys(debit))assert.equal(h.resources[k],b.resources[k]-debit[k],k);assert.deepEqual(h.fleet,{...b.fleet,smallCargo:b.fleet.smallCargo-10});assert.deepEqual(h.mothershipHangars,[]);assert.equal(p.serviceRevision,p0.serviceRevision+1);assert.equal(h.serviceRevision,p.serviceRevision);assert.equal(p.ordinaryDispatchReceipt.operationId,doc.id);assert.equal(p.ordinaryDispatchReceipt.status,'committed');assert.equal(op.uid,uid);assert.deepEqual(op.receipt,p.ordinaryDispatchReceipt);assert.deepEqual(op.proof.resourcesDebit,debit);assert.deepEqual(op.proof.resourcesBefore,b.resources);assert.deepEqual(op.proof.shipsBefore,{smallCargo:b.fleet.smallCargo});assert.equal(op.receipt.expectedRevision,p0.serviceRevision);assert.equal(op.receipt.terminalRevision,p.serviceRevision);assert.equal(s.expectedFlightStats,undefined);assert.equal(s.holdFuelCost,undefined);
 console.log('DEBIT_TIMELINE',JSON.stringify({id:doc.id,F:q.fuelCost,S:q.holdFuelCost,fee:fee?50000:0,debit,T:q.durationSec,H:q.holdDurationSec,h:q.exploreHours,revision:p.serviceRevision}));return s;
}
async function positive(label,speed,pct,hours,mission='explore',cargo={metal:100,crystal:21,deuterium:7},fee=false,available=1e11){
 const x=await world(label,speed,stocked,available),a=fullClient(x.model),q=quote(a,x,pct,hours,mission),b=await stock(a,x),p0=await profile(a,x),doc=await launch(a,x,pct,hours,mission,cargo,fee,q);await verify(a,x,b,p0,doc,q,cargo,fee);assert.equal((await fleetDocs(a,x)).length,1);assert.equal((await ops(a,x)).length,1);assert.equal(a.G.ordinaryDepartureStatus(active(a),uid),null);return {a,x,q,b,p0,doc};
}
async function reject(a,x,fn,pattern){const before=await snapshot(a,x),local=cp(active(a));await assert.rejects(fn,pattern);assert.deepEqual(await snapshot(a,x),before);assert.deepEqual(active(a),local);assert.equal(a.G.ordinaryDepartureStatus(active(a),uid),null);}
// Start with reference example, then a targeted 27-row matrix, not C2 repetitions.
test('reference F19 S15 fee separate, exact proof',async()=>{const {q}=await positive('reference',5,50,4,'explore',{metal:100,crystal:21,deuterium:7},true);assert.deepEqual([q.fuelCost,q.holdFuelCost,q.capacity-q.fuelCost-q.holdFuelCost],[19,15,49966]);});
for(const speed of [1,5,10])for(const pct of [10,50,100])for(const h of [1,4,7])test(`matrix ${speed}x ${pct}% ${h}h`,()=>positive('matrix',speed,pct,h,h===7?'expedition':'explore'));
for(const [raw,h] of [[4.9,4],[99,7],[-2,1],[0,1],[NaN,1],['bad',1],[Infinity,7],[undefined,1]])test('normalize '+String(raw),async()=>{const {q}=await positive('normalize',5,50,raw,'expedition');assert.equal(q.exploreHours,h);});
for(const fee of [false,true])for(const kind of ['capacity','D'])for(const delta of [-1,0,1])test(`boundary ${kind} ${delta} fee ${fee}`,async()=>{
 const x=await world('boundary',5,stocked,kind==='D'?34+(fee?50000:0)+7+delta:1e11),a=fullClient(x.model),q=quote(a,x,50,4);assert.equal(q.fuelCost+q.holdFuelCost,34);const cargo=kind==='capacity'?{metal:49966+delta}:{deuterium:7};
 if(kind==='capacity'?delta>0:delta<0)await reject(a,x,()=>launch(a,x,50,4,'explore',cargo,fee,q),kind==='capacity'?/Capacità/:/insufficienti/);else {const b=await stock(a,x),p0=await profile(a,x),doc=await launch(a,x,50,4,'explore',cargo,fee,q);await verify(a,x,b,p0,doc,q,cargo,fee);assert.equal((await fleetDocs(a,x)).length,1);assert.equal((await ops(a,x)).length,1);}
});
test('stale F S H T capacity no mutation',async()=>{const x=await world('stale',5,stocked),a=fullClient(x.model),q=quote(a,x,50,4);for(const change of [{fuelCost:q.fuelCost+1},{holdFuelCost:0},{holdDurationSec:1},{durationSec:1},{capacity:1}])await reject(a,x,()=>launch(a,x,50,4,'explore',{},false,{...q,...change}),{code:'flight-quote-changed'});console.log('STALE_QUOTES_REJECTED');});
async function resolve(a,x){const docs=await fleetDocs(a,x),old=a.G.getLiveFleetDocs;a.G.getLiveFleetDocs=()=>docs.filter(d=>!d.data().resolved);try{await a.G.resolveArrivedOnlineFleets(x.model.id,active(a).speed);}finally{a.G.getLiveFleetDocs=old;}}
async function waitAt(t){await sleep(Math.max(0,t-Date.now())+350);}
async function completeReturn(a,x,id,b,q,cargo,fee,expectedCargo,expectedShips){
 const before=(await stock(a,x));const returning=await readFleet(a,x,id);assert.equal(returning.status,'returning');await waitAt(returning.arrivalTime);await resolve(a,x);const finished=await readFleet(a,x,id);assert.equal(finished.status,'completed');assert.equal(finished.resolved,true);const credited=await stock(a,x);
 assert.deepEqual(credited.inbox.resources,expectedCargo);assert.deepEqual(credited.inbox.fleet,expectedShips);await resolve(a,x);assert.deepEqual(await stock(a,x),credited);assert.deepEqual(await readFleet(a,x,id),finished);
 for(let k=0;k<2;k++){await a.G.syncPlayerState(active(a),{force:true});const home=await stock(a,x);for(const res of ['metal','crystal','deuterium'])assert.equal(home.resources[res],before.resources[res]+(expectedCargo[res]||0));for(const ship of Object.keys(expectedShips))assert.equal(home.fleet[ship],(before.fleet[ship]||0)+expectedShips[ship]);assert.equal(home.inbox,undefined);}
 assert.equal((await ops(a,x)).length,1);console.log('RETURN_ONCE',JSON.stringify({id,cargo:expectedCargo,ships:expectedShips}));
}
test('recall during real hold, stored T and exact return once',async()=>{const cargo={metal:100,crystal:21,deuterium:7};const {a,x,q,b,doc}=await positive('recall',10000,50,4,'explore',cargo,true);const s=await readFleet(a,x,doc.id);assert.equal(q.durationSec,10);await waitAt(s.zoneArrivalTime);assert(Date.now()<s.explorationEndTime);await resolve(a,x);assert.deepEqual(await readFleet(a,x,doc.id),s);const begin=Date.now();await a.G.recallOnlineFleet(active(a),doc.id);const r=await readFleet(a,x,doc.id);assert.equal(r.mission,'recall');assert.equal(r.arrivalTime,r.returnTime);assert(r.arrivalTime>=begin+10000&&r.arrivalTime<=Date.now()+10000);assert.equal(r.explorationHoldMs,s.explorationHoldMs);assert.equal(r.travelDurationMs,s.travelDurationMs);await completeReturn(a,x,doc.id,b,q,cargo,true,cargo,f);assert.deepEqual((await stock(a,x)).resources,{...b.resources,deuterium:b.resources.deuterium-q.fuelCost-q.holdFuelCost-50000});console.log('RECALL_HOLD_OK');});
test('natural expedition: original return ETA and replay, observed reward unchanged by test',async()=>{const cargo={metal:100,crystal:21,deuterium:7};const {a,x,q,b,doc}=await positive('natural',57600,50,1,'expedition',cargo);const s=await readFleet(a,x,doc.id);assert.equal(q.durationSec,10);assert.equal(q.holdDurationSec,15);await waitAt(s.zoneArrivalTime);assert(Date.now()<s.explorationEndTime);await resolve(a,x);assert.deepEqual(await readFleet(a,x,doc.id),s);await waitAt(s.explorationEndTime);await resolve(a,x);const r=await readFleet(a,x,doc.id);assert.equal(r.status,'returning');assert.equal(r.arrivalTime,s.returnTime);assert.equal(r.returnTime,s.returnTime);assert.equal(r.ships.smallCargo,10);await completeReturn(a,x,doc.id,b,q,cargo,false,r.cargo,r.ships);console.log('NATURAL_RETURN_OK');});
test('lost response after real commit, AT05 same ID, recovery and next distinct',async()=>{
 const x=await world('lost',5,stocked),a=fullClient(x.model),b=await stock(a,x),p0=await profile(a,x),q=quote(a,x,50,4),cargo={metal:100,crystal:21,deuterium:7},original=a.raw.runTransaction.bind(a.raw);let commits=0;
 a.raw.runTransaction=async(fn,...args)=>{await original(fn,...args);commits++;throw Object.assign(Error('simulated lost response after real commit'),{code:'unavailable'});};try{await assert.rejects(launch(a,x,50,4,'explore',cargo,true,q),{code:'ordinary-departure-pending'});}finally{a.raw.runTransaction=original;}assert.equal(commits,1);
 const pending=a.G.ordinaryDepartureStatus(active(a),uid),id=pending.operationId;assert.equal(pending.status,'pending');const stored=await verify(a,x,b,p0,{id},q,cargo,true);const before=await snapshot(a,x);assert.equal(before.fleets.length,1);assert.equal(before.ops.length,1);assert.deepEqual(active(a).planets[0].resources,b.resources);assert.deepEqual(active(a).planets[0].fleet,b.fleet);
 await assert.rejects(launch(a,x,50,4,'explore',cargo,true,q),{code:'ordinary-departure-pending'});assert.deepEqual(await snapshot(a,x),before);assert.equal(a.G.ordinaryDepartureStatus(active(a),uid).operationId,id);
 const result=await a.G.verifyOrdinaryDeparture(active(a));assert.deepEqual(result,{status:'committed',operationId:id});assert.deepEqual(await snapshot(a,x),before);assert.equal(a.G.ordinaryDepartureStatus(active(a),uid),null);assert.equal(active(a).serviceRevision,before.player.serviceRevision);assert.deepEqual(active(a).planets[0].resources,before.origin.resources);assert.deepEqual(active(a).planets[0].fleet,before.origin.fleet);assert.equal(active(a).fleetsInFlight.filter(d=>d.id===id).length,1);
 const nextq=quote(a,x,50,1,'expedition'),next=await launch(a,x,50,1,'expedition',{},false,nextq);assert.notEqual(next.id,id);await verify(a,x,before.origin,before.player,next,nextq);assert.equal((await fleetDocs(a,x)).length,2);assert.equal((await ops(a,x)).length,2);assert.deepEqual(await readFleet(a,x,id),stored);assert.deepEqual((await a.read(opPath(x.model.id,id))).data().receipt,before.player.ordinaryDispatchReceipt);console.log('AT05_RECOVERY_OK',JSON.stringify({original:id,next:next.id}));
});
(async()=>{try{assert((await fetch(`http://${host}/`,{signal:AbortSignal.timeout(5000)})).ok);assert.equal(firebase.SDK_VERSION,'10.12.2');console.log(`SDK=${firebase.SDK_VERSION}; Rules Git blob=${ruleHash}; project=${projectId}`);let pass=0;for(const [name,fn] of cases){try{await fn();pass++;console.log('PASS '+name);}catch(e){console.error('FAIL '+name+': '+e.stack);process.exitCode=1;break;}}console.log(JSON.stringify({total:cases.length,pass}));}catch(e){console.error(e.stack);process.exitCode=2;}finally{await Promise.allSettled(apps.map(async a=>{await a.firestore().terminate();await a.delete();}));}})();
