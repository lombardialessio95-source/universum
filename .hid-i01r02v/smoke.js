/** H-ID-I01-R02-V — standalone SDK diagnostic, adapted from Profonda R01 and prior SDK harnesses. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(process.env.AT05_ROOT||'/tmp/hidr02v/game');
const projectId='demo-universum-h-id-i01-r02-v',host=process.env.FIRESTORE_EMULATOR_HOST||'',authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST||'';
const cp=x=>JSON.parse(JSON.stringify(x)), sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hash=(x)=>crypto.createHash('sha256').update(x).digest('hex');
const rules=fs.readFileSync(path.join(root,'firestore.rules'));
assert.equal(hash(rules),'788adc753f94db55b92a82ecda10484a66c1d07041bea2aaf2f6113174c9eab2');
const sourcePaths=[...fs.readFileSync(path.join(root,'app.html'),'utf8').matchAll(/<script\s+src="\.\/([^" ]+\.js)"(?:\s+defer)?\s*><\/script>/g)].map(x=>x[1]).filter(x=>/^modules\/(data|engine|galaxy|online)\//.test(x)||['data.js','engine-core.js','engine-actions.js','galaxy.js','moon-merchant.js','multiplayer.js','missions-core.js','siege-missions.js'].includes(x));
const originalGame=require(path.join(root,'tests/helpers/game.js'));
const birthRx=/^mh4_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const materials=['metal','crystal','deuterium'];
const log=(k,v)=>console.log(k,JSON.stringify(v));
let firebase,serial=0; const apps=[],clients=[];
const noop=()=>{};
function makeGame(db,auth,storageMap=new Map()){
 const doc={addEventListener:noop,getElementById(){return null},querySelectorAll(){return []},createElement(){return {getContext(){return {}}}},body:{classList:{add:noop,remove:noop}}};
 const storage={get length(){return storageMap.size},key:i=>[...storageMap.keys()][i]??null,getItem:k=>storageMap.get(k)??null,setItem:(k,v)=>storageMap.set(k,String(v)),removeItem:k=>storageMap.delete(k)};
 const W={document:doc,navigator:{},addEventListener:noop,matchMedia(){return {matches:false,addListener:noop}},localStorage:storage,fbDB:db,fbAuth:auth};
 function load(name){new Function('window','document','firebase','localStorage','navigator',fs.readFileSync(path.join(root,name),'utf8'))(W,doc,firebase,storage,W.navigator);}
 for(const name of sourcePaths)load(name);
 W.UniversumUI={state:{},_ordinaryEntryGeneration:0,toast:(msg)=>console.log('TOAST',msg),stopChatListeners:noop,updateCommBadges:noop,configureGameShellUI:noop,refreshPlanetSelector:noop,updateTopBarNumbers:noop,switchView:noop,updateOrdinaryDeparturePanel:noop,refreshOnlineLobbyState:async()=>{},renderCurrentView:noop,_requestReconcileSync:noop};
 W.UniversumDB={renderLobbyList:async()=>{}};
 load('modules/ui/runtime.js');load('modules/ui/work-orders.js');
 // The renderer, auto-sync and listener scheduling are not under test. Actual runtime session/recovery and game methods remain.
 Object.assign(W.UniversumUI,{startGameLoop:noop,configureGameShellUI:noop,refreshPlanetSelector:noop,updateTopBarNumbers:noop,switchView:noop,updateOrdinaryDeparturePanel:noop,refreshOnlineLobbyState:async()=>{},renderCurrentView:noop,_requestReconcileSync:noop});
 for(const n of ['listenUniverseDeleted','listenIncomingFleets','listenOwnFleets','listenOwnPlanets'])W.UniversumMP[n]=()=>noop;
 return {W,G:W.__UniversumMPModules,E:W.UniversumEngine,H:W.UniversumHangars,UI:W.UniversumUI,storageMap};
}
function model(uid,id,{speed=1000,nanite=20,mothers=0,fighters=12,legacy=false,forge=false,legacyDelay=6000}={}){
 const u=cp(originalGame.uni(2));const now=Date.now();Object.assign(u,{id,serviceRevision:0,emperor:'Pilot',speed,createdAt:now,lastSeen:now,specialistBuilt:forge?{hephaestusForge:1}:{}});
 Object.assign(u.researches,{astrophysics:8,hyperspaceDrive:6,combustionDrive:6,impulseDrive:4,computerTech:12});
 for(const p of u.planets)Object.assign(p,{ownerUid:uid,ownerName:'Pilot',maxTemp:34,fieldsMax:240,lastUpdated:now,isNpc:false,serviceRevision:0,mothershipHangars:[]});
 const p=u.planets[0];p.buildings.naniteFactory=nanite;p.fleet={mothership:mothers,lightFighter:fighters,...(forge?{hephaestusForge:1}:{})};p.mothershipHangars=Array.from({length:mothers},(_,i)=>({id:`A_mother_${i}`,fighters:0}));
 if(legacy)p.shipyardQueue=[{id:'mothership',workId:'legacy-originale',remaining:1,total:1,unitDurationSec:legacyDelay/1000,nextUnitEndTime:now+legacyDelay,endTime:now+legacyDelay}];
 return u;
}
const active=a=>a.UI.state.currentUniverse,home=a=>active(a).planets.find(p=>p.id==='A'),idx=a=>active(a).planets.findIndex(p=>p.id==='A'),mothers=p=>Number(p.fleet?.mothership||0),manifest=p=>cp((p.mothershipHangars||[]).map(h=>[h.id,h.fighters]));
const tick=a=>a.W.__UniversumEngineModules.advanceQueuesAtTimestamp(active(a),Date.now());
const checkManifest=(p,expected)=>{assert.equal(mothers(p),expected.length);assert.deepEqual(manifest(p).sort(),cp(expected).sort());assert.equal(new Set(manifest(p).map(x=>x[0])).size,expected.length);};
function build(a,n=1){const p=home(a),before=cp(p.resources),cost=a.E.getUnitCostAdjusted(p,'mothership');const ret=a.E.buildUnits(active(a),idx(a),'mothership',n);const lot=p.shipyardQueue.at(-1);assert(birthRx.test(lot.workId));assert.equal(ret.workId,lot.workId);assert.equal(lot.total,n);assert.equal(lot.remaining,n);assert.equal(lot.endTime-lot.nextUnitEndTime,(n-1)*lot.unitDurationSec*1000);assert(a.H.isUnconfirmedBirth(p,lot));for(const k of materials)assert.equal(p.resources[k],before[k]-cost[k]*n);return cp(lot);}
const waitDue=async(t)=>{await sleep(Math.max(0,t-Date.now())+120);assert(Date.now()>=t);};
const cpState=a=>a.G.syncPlayerState(active(a),{force:true});
const commit=async a=>assert.equal(await cpState(a),true);
const codeErr=(code,msg)=>Object.assign(Error(msg),{code});
const beforeLoss=()=>{throw codeErr('unavailable','Injected before SDK transaction');};
function gate(){let open;const wait=new Promise(r=>open=r);return{open,wait};}
async function holdCheckpoint(a,action){const ready=gate(),release=gate();let count=0;a.mode.after=async()=>{if(++count===1){ready.open();await release.wait;}};const task=cpState(a).then(value=>({value}),error=>({error}));try{await Promise.race([ready.wait,task.then(v=>{throw Error('Checkpoint completed before barrier: '+(v.error?.stack||v.value));})]);await action();}finally{release.open();delete a.mode.after;}return task;}
function value(v){if(v===null)return{nullValue:null};if(typeof v==='boolean')return{booleanValue:v};if(typeof v==='number')return Number.isSafeInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(typeof v==='string')return{stringValue:v};if(Array.isArray(v))return{arrayValue:{values:v.map(value)}};return{mapValue:{fields:fields(v)}};}
function fields(v){return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,value(x)]));}
async function adminSet(key,data){const res=await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${key}`,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:fields(cp(data))}),signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error(`Emulator fixture ${res.status}: ${await res.text()}`);}
async function client(email,password,create=false,storageMap){
 const app=firebase.initializeApp({apiKey:'demo',projectId,appId:'demo-hid'},'hid-'+(++serial));apps.push(app);
 const auth=app.auth();auth.useEmulator('http://'+authHost,{disableWarnings:true});await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
 const cred=await (create?auth.createUserWithEmailAndPassword(email,password):auth.signInWithEmailAndPassword(email,password));assert.equal(auth.currentUser.uid,cred.user.uid);const token=await cred.user.getIdToken();assert(token); // genuine Auth emulator sign-in, never logged
 const raw=app.firestore();raw.settings({experimentalForceLongPolling:true});raw.useEmulator('127.0.0.1',Number(host.split(':')[1]));
 const mode={};const db={collection:n=>raw.collection(n),runTransaction:async(fn)=>{await mode.before?.();const result=await raw.runTransaction(async tx=>{const r=await fn(tx);await mode.after?.();return r;});if(mode.loseOnce){mode.loseOnce=false;throw codeErr('unavailable','Injected response lost AFTER SDK commit');}return result;}};
 const a={...makeGame(db,auth,storageMap),auth,raw,mode,uid:cred.user.uid,email,password,read:k=>raw.doc(k).get({source:'server'})};clients.push(a);return a;
}
const key=p=>`${p.coords.g}_${p.coords.s}_${p.coords.p}`;
async function world(label,opts={}){
 const id='hid_'+label+'_'+crypto.randomBytes(4).toString('hex'),email=id+'@example.invalid',password='demo-hid-only-123';const a=await client(email,password,true);const u=model(a.uid,id,opts),base='online_universes/'+id;
 if(opts.forge){a.W.UniversumServices.settlePlanet(u,u.planets[0],Date.now());}
 const x={a,u,id,base,href:base+'/planets/1_1_2',dref:base+'/planets/1_2_2',pref:base+'/players/'+a.uid,uid:a.uid,email,password,target:u.planets[1].coords};
 await adminSet(base,{founderUid:a.uid,ownerUid:a.uid,name:label,speed:u.speed,galaxies:3,systemsPerGalaxy:100,passcode:'',createdAt:1,playerCount:1});
 await adminSet(x.pref,{uid:a.uid,nickname:'Pilot',joinedAt:1,serviceRevision:0,researches:u.researches,specialistBuilt:u.specialistBuilt,specialistFlights:[],serviceCheckpoint:u.lastSeen,researchModelVersion:1,checkpointPlanets:u.planets.map(key)});
 for(const p of u.planets)await adminSet(base+'/planets/'+key(p),p);
 await adminSet('users/'+a.uid,{serverIds:[id],serverCount:1});
 await join(a,x);assert.equal(active(a).serviceRevision,0);log('FIXTURE',{label,uid:a.uid,room:id,speed:u.speed,queue:home(a).shipyardQueue});return x;
}
async function join(a,x){const u=await a.G.joinOnlineUniverse(x.id);a.UI.startOnlineGame(u);assert.equal(a.G.isOnlineSessionCurrent(u),true);assert.equal(u.id,x.id);return u;}
async function second(x){const b=await client(x.email,x.password);assert.equal(b.uid,x.uid);await join(b,x);return b;}
const stock=async(a,x)=>(await a.read(x.href)).data(),profile=async(a,x)=>(await a.read(x.pref)).data(),destination=async(a,x)=>(await a.read(x.dref)).data();
const fleets=async(a,x)=>(await a.raw.collection(x.base+'/fleets').where('attackerUid','==',x.uid).get({source:'server'})).docs;
const readFleet=async(a,x,id)=>(await a.read(x.base+'/fleets/'+id)).data();
const ops=async(a,x)=>{const res=await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${x.base}/ordinaryDispatchOps`,{headers:{Authorization:'Bearer owner'},signal:AbortSignal.timeout(10000)});assert(res.ok);return (await res.json()).documents||[];};
const playerStable=p=>{const {lastSeen,nickname,...rest}=p;return rest;};
const snapshot=async(a,x)=>({planet:await stock(a,x),destination:await destination(a,x),profile:playerStable(await profile(a,x)),fleets:(await fleets(a,x)).map(d=>({id:d.id,data:d.data()})).sort((a,b)=>a.id.localeCompare(b.id)),ops:(await ops(a,x)).sort((a,b)=>a.name.localeCompare(b.name))});
async function resolve(a,x){const docs=await fleets(a,x),old=a.G.getLiveFleetDocs;a.G.getLiveFleetDocs=()=>docs;try{await a.G.resolveArrivedOnlineFleets(x.id,x.u.speed);}finally{a.G.getLiveFleetDocs=old;}}
const launch=(a,x,ships,options={})=>a.G.launchOnlineFleet(active(a),idx(a),x.target,'transport',ships,{},options);
async function combat(a,x){const uni=a.raw.doc(x.base),r=a.raw.doc(x.href);return a.raw.runTransaction(async tx=>a.G.combatPlanet(tx,uni,await tx.get(r),x.u.speed,Date.now()));}
async function checkPair(a,x,expected,label){
 const persisted=await stock(a,x), local=home(a);
 if(expected)checkManifest(persisted,expected);
 checkManifest(local,manifest(persisted));
 assert.equal(local.fleet.lightFighter,persisted.fleet.lightFighter);
 assert.equal(active(a).serviceRevision,(await profile(a,x)).serviceRevision);
 log('R02_MANIFEST_PAIR',{label,manifest:manifest(persisted),fighters:persisted.fleet.lightFighter,revision:active(a).serviceRevision});
 return persisted;
}
const cases=[];const test=(name,fn)=>cases.push([name,fn]);
test('new Mother while old Mother in flight; actual return and replay',async()=>{
 const x=await world('birth_return',{speed:200,mothers:1});const a=x.a,old='A_mother_0';assert.equal(await a.G.changeOnlineMothershipHangar(active(a),idx(a),old,12),true);let before=await stock(a,x);checkManifest(before,[[old,12]]);assert.equal(before.fleet.lightFighter,0);
 const flight=await launch(a,x,{mothership:1},{fuelPercent:100,carrierIds:[old]});const outbound=await readFleet(a,x,flight.id);assert.deepEqual(outbound.carrierHangars,[{id:old,fighters:12}]);assert.equal(outbound.resolved,false);assert.equal(mothers(await stock(a,x)),0);assert.equal((await ops(a,x)).length,0);
 const lot=build(a),cost=a.E.getUnitCostAdjusted(home(a),'mothership');await commit(a);const stored=await stock(a,x);assert.deepEqual(stored.shipyardQueue,[lot]);for(const k of materials)assert.equal(stored.resources[k],Math.floor(home(a).resources[k]));
 await waitDue(lot.endTime);tick(a);checkManifest(home(a),[[lot.workId+'_0',0]]);await commit(a);const born=await stock(a,x);checkManifest(born,[[lot.workId+'_0',0]]);assert(Date.now()<outbound.returnTime,'birth must be persisted while original flight still in progress');assert.deepEqual((await readFleet(a,x,flight.id)).carrierHangars,outbound.carrierHangars);assert.equal(born.fleet.lightFighter,0);log('BIRTH_WHILE_IN_FLIGHT',{old,created:lot.workId+'_0',fighters:12,revision:(await profile(a,x)).serviceRevision,cost,flight:flight.id});
 await waitDue(outbound.arrivalTime);await resolve(a,x);let f=await readFleet(a,x,flight.id);if(!f.resolved){assert.equal(f.status,'returning');await waitDue(f.returnTime);await resolve(a,x);f=await readFleet(a,x,flight.id);}assert.equal(f.resolved,true);assert.equal(f.status,'completed');const pending=await stock(a,x);assert.deepEqual(pending.inbox.hangarReturns[flight.id],[{id:old,fighters:12}]);assert.equal(pending.inbox.fleet.mothership,1);await resolve(a,x);assert.deepEqual(await stock(a,x),pending);
 await join(a,x);await commit(a);const expected=[[lot.workId+'_0',0],[old,12]];checkManifest(await stock(a,x),expected);await checkPair(a,x,expected,'g1-return');assert.equal((await stock(a,x)).fleet.lightFighter,0);assert.equal((await stock(a,x)).inbox?.hangarReturns,undefined);await resolve(a,x);await join(a,x);await commit(a);checkManifest(await stock(a,x),expected);assert.equal((await stock(a,x)).fleet.lightFighter,0);assert.equal((await fleets(a,x)).length,1);await checkPair(a,x,expected,'g1-replay');log('RETURN_REPLAY_OK',{expected,flight:flight.id,revision:(await profile(a,x)).serviceRevision});
});
test('legacy and two new lots; partial completion, cancel/requeue and rejoin',async()=>{
 const x=await world('legacy',{mothers:1,nanite:2,legacy:true,legacyDelay:6000});const a=x.a,old=cp(home(a).shipyardQueue[0]);const one=build(a,2),two=build(a,1);assert.notEqual(one.workId,two.workId);assert.deepEqual(home(a).shipyardQueue[0],old);await commit(a);await checkPair(a,x,[['A_mother_0',0]],'g2-orders');assert.deepEqual((await stock(a,x)).shipyardQueue,[old,one,two]);assert.equal(a.H.isUnconfirmedBirth(home(a),home(a).shipyardQueue[1]),false);
 await waitDue(one.nextUnitEndTime);tick(a);assert.equal(mothers(home(a)),3);assert.equal(home(a).shipyardQueue[0].remaining,1);await commit(a);const partial=await stock(a,x);const partialM=manifest(partial);await checkPair(a,x,[['A_mother_0',0],[one.workId+'_0',0],['A_mother_2',0]],'g2-partial');assert.equal(partialM.length,3);assert(partialM.some(h=>h[0]==='A_mother_0'));assert(partialM.some(h=>h[0]===one.workId+'_0'));assert.equal(partialM.filter(h=>h[0].startsWith('mh4_')).length,1);assert.equal(partial.fleet.lightFighter,12);assert.equal(new Set(partialM.map(h=>h[0])).size,3);
 a.UI.changeWorkOrder(active(a),home(a),one.workId,'cancel',Date.now());assert.equal(home(a).shipyardQueue[0].workId,two.workId);assert(home(a).shipyardQueue[0].endTime<two.endTime);const revised=cp(home(a).shipyardQueue[0]);const third=build(a,1);assert(![one.workId,two.workId].includes(third.workId));await commit(a);await checkPair(a,x,partialM,'g2-cancel-requeue');assert.deepEqual((await stock(a,x)).shipyardQueue,[revised,third]);await waitDue(third.endTime);tick(a);await commit(a);const expected=partialM.concat([[two.workId+'_0',0],[third.workId+'_0',0]]);checkManifest(await stock(a,x),expected);await checkPair(a,x,expected,'g2-final');assert.equal((await stock(a,x)).fleet.lightFighter,12);assert.equal((await stock(a,x)).shipyardQueue.length,0);await join(a,x);tick(a);checkManifest(home(a),expected);await commit(a);checkManifest(await stock(a,x),expected);await checkPair(a,x,expected,'g2-rejoin');log('LEGACY_NEW_OK',{legacy:old.workId,tokens:[one.workId,two.workId,third.workId],expected});
});
test('precommit failure, actual lost ACK, two authenticated clients and stale revision',async()=>{
 const x=await world('lost_order');const a=x.a,b=await second(x),before=await snapshot(a,x),lot=build(a,2);await waitDue(lot.endTime);tick(a);assert.equal(mothers(home(a)),0);assert.equal(home(a).shipyardQueue[0].remaining,2);assert.throws(()=>a.H.select(home(a),1),/insufficiente/);assert.equal(mothers(await combat(a,x)),0);
 a.mode.before=beforeLoss;try{await assert.rejects(()=>cpState(a),{code:'unavailable'});}finally{delete a.mode.before;}assert.deepEqual(await snapshot(a,x),before);tick(a);assert.equal(mothers(home(a)),0);
 a.mode.loseOnce=true;await assert.rejects(()=>cpState(a),{code:'unavailable'});const committed=await stock(a,x);assert.deepEqual(committed.shipyardQueue,[lot]);assert.equal(mothers(committed),0);assert.equal((await profile(a,x)).serviceRevision,1);for(const k of materials)assert.equal(committed.resources[k],Math.floor(home(a).resources[k]));tick(a);assert.equal(mothers(home(a)),0);
 await assert.rejects(()=>cpState(b),{code:'service-conflict'});assert.deepEqual(await stock(a,x),committed);assert.equal((await profile(a,x)).serviceRevision,1);await join(b,x);tick(b);const expected=[[lot.workId+'_0',0],[lot.workId+'_1',0]];checkManifest(home(b),expected);await assert.rejects(()=>cpState(a),{code:'service-conflict'});assert.deepEqual(await stock(b,x),committed);await commit(b);checkManifest(await stock(b,x),expected);const fresh=await second(x);tick(fresh);checkManifest(home(fresh),expected);const next=build(fresh);assert.notEqual(next.workId,lot.workId);await commit(fresh);await waitDue(next.endTime);tick(fresh);await commit(fresh);checkManifest(await stock(fresh,x),expected.concat([[next.workId+'_0',0]]));assert.equal((await stock(fresh,x)).fleet.lightFighter,12);log('LOST_ORDER_CAS_OK',{original:lot.workId,next:next.workId,revision:(await profile(fresh,x)).serviceRevision});
});
for(const replaceLot of [false,true])test('checkpoint ACK matches written ETA'+(replaceLot?' (clone)':' (same object)'),async()=>{
 const x=await world(replaceLot?'eta_clone':'eta_same',{legacy:true,legacyDelay:30000});const a=x.a,original=build(a);let revised;
 const result=await holdCheckpoint(a,async()=>{a.UI.changeWorkOrder(active(a),home(a),'legacy-originale','cancel',Date.now());assert.equal(home(a).shipyardQueue.length,1);assert(home(a).shipyardQueue[0].endTime<original.endTime);if(replaceLot)home(a).shipyardQueue[0]=cp(home(a).shipyardQueue[0]);revised=cp(home(a).shipyardQueue[0]);});
 assert.equal(result.value,true,result.error?.stack);assert.equal((await stock(a,x)).shipyardQueue[1].endTime,original.endTime);assert(a.H.isUnconfirmedBirth(home(a),home(a).shipyardQueue[0]));await waitDue(revised.endTime);tick(a);assert.equal(mothers(home(a)),0);await commit(a);assert.deepEqual((await stock(a,x)).shipyardQueue,[revised]);tick(a);checkManifest(home(a),[[original.workId+'_0',0]]);await commit(a);checkManifest(await stock(a,x),[[original.workId+'_0',0]]);log('ETA_SNAPSHOT_OK',{replaceLot,original:original.endTime,revised:revised.endTime,token:original.workId});
});
test('new order during held transaction, old session callback not active',async()=>{
 const x=await world('session_switch'),a=x.a,first=build(a),old=active(a),p=home(a);let next;
 const result=await holdCheckpoint(a,async()=>{next=build(a);await a.UI.exitToLobbyAfterServerRemoval();assert.equal(active(a),null);});assert.equal(result.error?.code,'ordinary-departure-pending');const saved=await stock(a,x);assert.deepEqual(saved.shipyardQueue,[first]);assert.equal((await profile(a,x)).serviceRevision,1);assert(a.H.isUnconfirmedBirth(p,p.shipyardQueue[0]));assert(a.H.isUnconfirmedBirth(p,p.shipyardQueue[1]));await waitDue(next.endTime);a.W.__UniversumEngineModules.advanceQueuesAtTimestamp(old,Date.now());assert.equal(mothers(p),0);await join(a,x);tick(a);checkManifest(home(a),[[first.workId+'_0',0]]);await commit(a);checkManifest(await stock(a,x),[[first.workId+'_0',0]]);assert.equal((await stock(a,x)).shipyardQueue.length,0);log('SESSION_FENCE_OK',{first:first.workId,unwritten:next.workId,revision:(await profile(a,x)).serviceRevision});
});
test('AT05 ordinary departure lost ACK with unconfirmed birth order in same checkpoint',async()=>{
 const x=await world('at05_order',{fighters:12}),a=x.a,old=await stock(a,x),lot=build(a);a.mode.loseOnce=true;await assert.rejects(()=>launch(a,x,{lightFighter:1},{fuelPercent:100}),{code:'ordinary-departure-pending'});const pending=a.G.ordinaryDepartureStatus(active(a),x.uid);assert(pending?.operationId);const f=await readFleet(a,x,pending.operationId);assert.equal(f.ships.lightFighter,1);const saved=await stock(a,x);assert.deepEqual(saved.shipyardQueue,[lot]);assert.equal(saved.fleet.lightFighter,11);const pr=await profile(a,x);assert.equal(pr.serviceRevision,1);assert.equal(pr.ordinaryDispatchReceipt.operationId,pending.operationId);assert.equal(pr.ordinaryDispatchReceipt.status,'committed');const ledger=await ops(a,x);assert.equal(ledger.length,1);const op=(await a.read(x.base+'/ordinaryDispatchOps/'+pending.operationId)).data();assert.equal(op.receipt.operationId,pending.operationId);assert.equal(op.proof.shipsBefore.lightFighter,old.fleet.lightFighter);for(const k of materials)assert.equal(saved.resources[k],op.proof.resourcesBefore[k]-op.proof.resourcesDebit[k]);assert.equal(await cpState(a),false);assert.deepEqual(await stock(a,x),saved);
 await waitDue(lot.endTime);tick(a);assert.equal(mothers(home(a)),0);const rec=await a.G.verifyOrdinaryDeparture(active(a));assert.equal(rec.status,'committed');assert.equal(rec.operationId,pending.operationId);assert.equal((await fleets(a,x)).length,1);assert.equal((await ops(a,x)).length,1);tick(a);checkManifest(home(a),[[lot.workId+'_0',0]]);await commit(a);checkManifest(await stock(a,x),[[lot.workId+'_0',0]]);assert.equal((await stock(a,x)).fleet.lightFighter,11);assert.deepEqual(await readFleet(a,x,pending.operationId),f);const next=build(a);assert.notEqual(next.workId,lot.workId);await commit(a);await waitDue(next.endTime);tick(a);await commit(a);checkManifest(await stock(a,x),[[lot.workId+'_0',0],[next.workId+'_0',0]]);assert.equal((await fleets(a,x)).length,1);assert.equal((await ops(a,x)).length,1);log('AT05_BIRTH_RECOVERY_OK',{operation:pending.operationId,token:lot.workId,next:next.workId,receipt:pr.ordinaryDispatchReceipt,proof:op.proof,revision:(await profile(a,x)).serviceRevision});
});
// Preserve original numbering in the output, execute the previous failure first.
const originalCases=cases.splice(0,7);assert.equal(originalCases.length,7);
for(const i of [1,0,2,3,4,5,6]) cases.push(['G'+(i+1)+' '+originalCases[i][0],originalCases[i][1]]);
// R02-A: same legacy/UUID gap as Profonda, actual SDK checkpoint held after payload staging.
test('R02-A legacy checkpoints and newer birth/load during ACK',async()=>{
 const x=await world('r02_ack',{mothers:1,nanite:2,legacy:true,legacyDelay:6000}),a=x.a;
 const old=cp(home(a).shipyardQueue[0]),lot=build(a);await commit(a);
 await waitDue(old.endTime);tick(a);assert.equal(mothers(home(a)),2);assert.deepEqual(manifest(home(a)),[['A_mother_0',0]]);
 const held=await holdCheckpoint(a,async()=>{
   // Local mutation only at diagnostic barrier, as in Profonda; persisted via next real checkpoint.
   a.H.changeLoad(home(a),'A_mother_0',5);
   await waitDue(lot.endTime);tick(a);
 });
 assert.equal(held.value,true,held.error?.stack);checkManifest(await stock(a,x),[['A_mother_0',0],['A_mother_1',0]]);
 const expected=[['A_mother_0',5],['A_mother_1',0],[lot.workId+'_0',0]];
 checkManifest(home(a),expected);assert.equal(home(a).fleet.lightFighter,7);
 await commit(a);await checkPair(a,x,expected,'r02-ack-next');await commit(a);await checkPair(a,x,expected,'r02-consecutive');
 await join(a,x);await checkPair(a,x,expected,'r02-ack-rejoin');assert.equal((await stock(a,x)).fleet.lightFighter,7);log('R02_ACK_MERGE_OK',{expected});
});
test('R02-B incompatible local ACK, recovery without repeating committed state',async()=>{
 const x=await world('r02_conflict',{mothers:1,legacy:true,legacyDelay:6000}),a=x.a;
 await waitDue(home(a).shipyardQueue[0].endTime);tick(a);assert.equal(mothers(home(a)),2);const old=active(a);
 const held=await holdCheckpoint(a,async()=>{home(a).mothershipHangars=[{id:'altro-id-locale',fighters:0}];});
 assert.equal(held.error?.code,'service-conflict',held.error?.stack);assert.notEqual(active(a),old);
 const expected=[['A_mother_0',0],['A_mother_1',0]];
 await checkPair(a,x,expected,'r02-postcommit-recovery');assert.equal((await profile(a,x)).serviceRevision,1);
 await commit(a);await checkPair(a,x,expected,'r02-postcommit-next');assert.equal((await stock(a,x)).fleet.lightFighter,12);
 assert.equal((await fleets(a,x)).length,0);assert.equal((await ops(a,x)).length,0);log('R02_POSTCOMMIT_RECOVERY_OK',{expected});
});
test('R02-C AT05 ordinary lost ACK with legacy gap and new birth order',async()=>{
 const x=await world('at05_legacy',{fighters:12,mothers:1,legacy:true,legacyDelay:6000}),a=x.a;await waitDue(home(a).shipyardQueue[0].endTime);tick(a);assert.equal(mothers(home(a)),2);assert.deepEqual(manifest(home(a)),[['A_mother_0',0]]);const old=await stock(a,x),lot=build(a),legacy=[['A_mother_0',0],['A_mother_1',0]];a.mode.loseOnce=true;await assert.rejects(()=>launch(a,x,{lightFighter:1},{fuelPercent:100}),{code:'ordinary-departure-pending'});const pending=a.G.ordinaryDepartureStatus(active(a),x.uid);assert(pending?.operationId);const f=await readFleet(a,x,pending.operationId);assert.equal(f.ships.lightFighter,1);const saved=await stock(a,x);assert.deepEqual(saved.shipyardQueue,[lot]);assert.equal(saved.fleet.lightFighter,11);checkManifest(saved,legacy);const pr=await profile(a,x);assert.equal(pr.serviceRevision,1);assert.equal(pr.ordinaryDispatchReceipt.operationId,pending.operationId);assert.equal(pr.ordinaryDispatchReceipt.status,'committed');const ledger=await ops(a,x);assert.equal(ledger.length,1);const op=(await a.read(x.base+'/ordinaryDispatchOps/'+pending.operationId)).data();assert.equal(op.receipt.operationId,pending.operationId);assert.equal(op.proof.shipsBefore.lightFighter,old.fleet.lightFighter);for(const k of materials)assert.equal(saved.resources[k],op.proof.resourcesBefore[k]-op.proof.resourcesDebit[k]);assert.equal(await cpState(a),false);assert.deepEqual(await stock(a,x),saved);
 await waitDue(lot.endTime);tick(a);assert.equal(mothers(home(a)),2);const rec=await a.G.verifyOrdinaryDeparture(active(a));assert.equal(rec.status,'committed');assert.equal(rec.operationId,pending.operationId);assert.equal((await fleets(a,x)).length,1);assert.equal((await ops(a,x)).length,1);tick(a);checkManifest(home(a),legacy.concat([[lot.workId+'_0',0]]));await commit(a);checkManifest(await stock(a,x),legacy.concat([[lot.workId+'_0',0]]));assert.equal((await stock(a,x)).fleet.lightFighter,11);assert.deepEqual(await readFleet(a,x,pending.operationId),f);const next=build(a);assert.notEqual(next.workId,lot.workId);await commit(a);await waitDue(next.endTime);tick(a);await commit(a);checkManifest(await stock(a,x),legacy.concat([[lot.workId+'_0',0],[next.workId+'_0',0]]));assert.equal((await fleets(a,x)).length,1);assert.equal((await ops(a,x)).length,1);await checkPair(a,x,legacy.concat([[lot.workId+'_0',0],[next.workId+'_0',0]]),'r02-at05-legacy');log('R02_AT05_LEGACY_OK',{operation:pending.operationId,token:lot.workId,next:next.workId,receipt:pr.ordinaryDispatchReceipt,proof:op.proof,revision:(await profile(a,x)).serviceRevision});
});
function preflight(){
 const a=makeGame({}, {currentUser:{uid:'preflight',email:'preflight@example.invalid'}});for(const opts of [{speed:200,mothers:1},{mothers:1,nanite:2,legacy:true,legacyDelay:6000},{},{legacy:true,legacyDelay:30000}]){const u=model('preflight','preflight',opts);a.UI.startOnlineGame(u);const p=home(a);const lot=build(a,2);assert(a.H.isUnconfirmedBirth(p,p.shipyardQueue.at(-1)));const stored=a.H.snapshotBirthQueue(p);assert.deepEqual(stored.lots,[lot]);const r=a.E.getSingleUnitTime(u,p,'mothership');assert.equal(r,lot.unitDurationSec);assert(r>=1);const q=a.W.UniversumGalaxy.getFleetSpeedAndFuel(u,{mothership:1},a.W.UniversumGalaxy.calculateDistance(p.coords,u.planets[1].coords),100,{planetaryMission:'transport'});log('PREFLIGHT_FIXTURE',{opts,duration:r,travel:q.durationSec,fuel:q.fuelCost,lot:lot.workId,legacy:opts.legacy||false});}
 log('PREFLIGHT_OK',{cases:cases.length,modules:sourcePaths.length,crypto:typeof globalThis.crypto?.randomUUID,mode:'syntax+fixture+loader; no SDK'});
}
async function main(){if(process.argv.includes('--preflight'))return preflight();assert(/^127\.0\.0\.1:[1-9]\d*$/.test(host));assert(/^127\.0\.0\.1:[1-9]\d*$/.test(authHost));assert.equal(process.env.GCLOUD_PROJECT,projectId);assert.equal(process.env.GOOGLE_CLOUD_PROJECT,projectId);const app=require('firebase/compat/app');firebase=app.default||app;require('firebase/compat/auth');require('firebase/compat/firestore');log('SDK',{version:firebase.SDK_VERSION,projectId,host,authHost,rules:hash(rules),clock:'Date.now (real)'});let pass=0,originalPass=0,extraPass=0;log('PLAN',cases.map(c=>c[0]));try{for(const [n,f] of cases){console.log('BEGIN',n);await f();pass++;if(n.startsWith('G'))originalPass++;else extraPass++;console.log('PASS',n);}log('SUMMARY',{total:cases.length,pass,fail:0,originalPass,extraPass});}catch(e){console.error('FIRST_UNEXPECTED_ERROR',e.stack);log('SUMMARY',{total:cases.length,pass,fail:1,originalPass,extraPass});process.exitCode=1;}finally{for(const c of clients){c.UI.cleanupMultiplayerListeners();}await Promise.allSettled(apps.map(app=>app.delete()));}}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
