// F-MOV-B1: actual short-flight launches and terminal recovery with real SDK and frozen I01F Rules. Isolated loopback demo only.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const host=process.env.FIRESTORE_EMULATOR_HOST||'';
if(!/^127\.0\.0\.1:[1-9]\d*$/.test(host)){console.error('BLOCKED: FIRESTORE_EMULATOR_HOST must be an IPv4 loopback endpoint.');process.exit(2);}
const projectId='demo-universum-fmov-b1';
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
 W.UniversumUI={state:{currentUniverse:u,isMultiplayerMode:true},installRecoveredOnlineGame(fresh){this.state.currentUniverse=fresh;this.state.isMultiplayerMode=true;}};
 return {G:W.__UniversumMPModules,W,u,raw,storage,read:k=>raw.doc(k).get({source:'server'})};
}

assert.equal(ruleHash,'1285ecbee7b2e9e6cb415c521367f3b72282481f');
async function world(label,speed,selection){
 const model=cp(require(path.join(root,'tests/helpers/game.js')).uni(2));
 Object.assign(model,{id:'fmovb_'+label+'_'+runId+'_'+(++serial),serviceRevision:0,emperor:'Pilot',speed,createdAt:Date.now(),lastSeen:Date.now(),specialistBuilt:{}});
 Object.assign(model.researches,{combustionDrive:6,impulseDrive:4,hyperspaceDrive:4,computerTech:10});
 for(const p of model.planets)Object.assign(p,{ownerUid:uid,ownerName:'Pilot',maxTemp:34,fieldsMax:240,lastUpdated:Date.now(),isNpc:false});
 const h=model.planets[0];h.fleet=cp(selection);h.mothershipHangars=[];
 const base=room(model.id),href=base+'/planets/1_1_2';
 await adminSet(base,{founderUid:uid,ownerUid:uid,name:label,speed,galaxies:3,systemsPerGalaxy:100,passcode:'',createdAt:1,playerCount:1});
 await adminSet(player(model.id),{uid,serviceRevision:0,joinedAt:1,nickname:'Pilot',researches:model.researches,specialistBuilt:{},specialistFlights:[],serviceCheckpoint:Date.now(),researchModelVersion:1,checkpointPlanets:model.planets.map(p=>[p.coords.g,p.coords.s,p.coords.p].join('_'))});
 for(const p of model.planets)await adminSet(base+'/planets/'+[p.coords.g,p.coords.s,p.coords.p].join('_'),p);
 const t={g:1,s:1,p:3};await adminSet(base+'/planets/1_1_3',{id:'enemy',ownerUid:'enemy',coords:t});
 return {model,h,base,href,target:t};
}
const cases=[];const test=(n,f)=>cases.push([n,f]);
async function assertPositive(label,speed,fleet,mission,pct,expectedDuration,expectedFuel,delay=0){
 const x=await world(label,speed,fleet),a=fullClient(x.model),origin=x.h.coords;
 const dist=a.W.UniversumGalaxy.calculateDistance(origin,x.target),q=a.W.UniversumGalaxy.getFleetSpeedAndFuel(a.u,fleet,dist,pct,{planetaryMission:mission});
 assert.equal(q.durationSec,expectedDuration);assert.equal(q.fuelCost,expectedFuel);
 const preview=a.W.UniversumMissionsCore.getAdjustedFlightStats(a.u,fleet,dist,pct,1,mission,'online');assert.equal(preview.durationSec,expectedDuration);assert.equal(preview.fuelCost,expectedFuel);
 const before=(await a.read(x.href)).data(),profile=(await a.read(player(a.u.id))).data();
 const original=a.raw.runTransaction.bind(a.raw);let attempts=0,staged=0;
 if(delay)a.raw.runTransaction=(fn,...args)=>original(async tx=>{attempts++;const result=await fn(tx);staged++;await new Promise(r=>setTimeout(r,delay));return result;},...args);
 const start=Date.now();let doc;
 try{doc=await a.G.launchOnlineFleet(a.u,0,x.target,mission,fleet,{}, {fuelPercent:pct});}finally{a.raw.runTransaction=original;}
 if(delay){assert.equal(attempts,1);assert.equal(staged,1);assert(Date.now()-start>=delay);}
 const saved=(await a.read(x.base+'/fleets/'+doc.id)).data(),stock=(await a.read(x.href)).data(),p=(await a.read(player(a.u.id))).data();
 assert.equal(saved.arrivalTime-saved.departureTime,expectedDuration*1000);assert.equal(saved.returnTime-saved.arrivalTime,expectedDuration*1000);
 assert.equal(stock.resources.deuterium,before.resources.deuterium-expectedFuel);
 for(const [id,n] of Object.entries(fleet))assert.equal(stock.fleet[id],before.fleet[id]-n);
 assert.equal(p.serviceRevision,profile.serviceRevision+1);assert.equal(p.ordinaryDispatchReceipt.operationId,doc.id);
 const op=(await a.read(opPath(a.u.id,doc.id))).data();assert.equal(op.proof.resourcesDebit.deuterium,expectedFuel);
 console.log('METRIC '+label+' duration_s='+expectedDuration+' debit_D='+expectedFuel+' injected_delay_ms='+delay+' elapsed_ms='+(Date.now()-start)+' server_departure='+saved.departureAt.toMillis()+' arrival='+saved.arrivalTime);
}
// Same coordinates, fleets, and transaction injection point as the B diagnostic.
test('ten-second spy, actual SDK and atomic receipt',()=>assertPositive('probe10',1000,{espionageProbe:2},'spy',100,10,1));
test('ten-second fighter, actual SDK and atomic receipt',()=>assertPositive('fighter10',1000,{lightFighter:1},'attack',100,10,3));
test('previous 5500 ms delayed commit accepted',()=>assertPositive('probe-delay5500',1000,{espionageProbe:2},'spy',100,10,1,5500));
const stock=async(a,x)=>(await a.read(x.href)).data();
const profile=async(a)=>(await a.read(player(a.u.id))).data();
const fleets=async(a,x)=>(await a.raw.collection(x.base+'/fleets').where('attackerUid','==',uid).get({source:'server'})).docs.map(d=>d.id).sort();
const active=a=>a.W.UniversumUI.state.currentUniverse;
const originIndex=(u,x)=>u.planets.findIndex(p=>p.id===x.h.id);
async function assertNextLaunch(a,x,priorOp,priorRevision,priorDeuterium,priorShipCount){
 const fresh=active(a),idx=originIndex(fresh,x);assert(idx>=0);assert.equal(a.G.ordinaryDepartureStatus(fresh,uid),null);
 const next=await a.G.launchOnlineFleet(fresh,idx,x.target,'spy',{espionageProbe:2},{},{fuelPercent:100});
 assert.notEqual(next.id,priorOp);const after=await stock(a,x),p=await profile(a);
 assert.equal(after.fleet.espionageProbe,priorShipCount-2);assert.equal(after.resources.deuterium,priorDeuterium-1);
 assert.equal(p.serviceRevision,priorRevision+1);assert.equal(p.ordinaryDispatchReceipt.operationId,next.id);
 const saved=(await a.read(x.base+'/fleets/'+next.id)).data();assert.equal(saved.arrivalTime-saved.departureTime,10000);
 const op=(await a.read(opPath(a.u.id,next.id))).data();assert.equal(op.receipt.status,'committed');assert.equal(op.proof.resourcesDebit.deuterium,1);
 return next.id;
}
// Delayed before commit, same previous injection point, >10 s. Explicit original
// AT05 cancellation barrier + server-only recovery + fresh dispatch, not fake unlock.
test('expired 11500 ms commit: denial, terminal cancellation, fresh dispatch',async()=>{
 const x=await world('expired',1000,{espionageProbe:2}),a=fullClient(x.model);
 const before=await stock(a,x),p0=await profile(a),original=a.raw.runTransaction.bind(a.raw);let attempts=0,staged=false,underlying;
 a.raw.runTransaction=async(fn,...args)=>{try{return await original(async tx=>{attempts++;const result=await fn(tx);staged=true;await new Promise(r=>setTimeout(r,11500));return result;},...args);}catch(e){underlying=e;throw e;}};
 try{await assert.rejects(a.G.launchOnlineFleet(a.u,0,x.target,'spy',{espionageProbe:2},{},{fuelPercent:100}),{code:'ordinary-departure-pending'});}finally{a.raw.runTransaction=original;}
 assert(staged);assert.equal(attempts,1);assert(String(underlying?.code||'').endsWith('permission-denied'),String(underlying));
 const pending=a.G.ordinaryDepartureStatus(a.u,uid);assert(pending?.operationId);assert.equal(pending.status,'pending');const id=pending.operationId;
 assert.deepEqual(await stock(a,x),before);assert.deepEqual(await profile(a),p0);
 assert.equal((await a.read(x.base+'/fleets/'+id)).exists,false);assert.equal((await a.read(opPath(a.u.id,id))).exists,false);assert.deepEqual(await fleets(a,x),[]);
 await assert.rejects(a.G.launchOnlineFleet(a.u,0,x.target,'spy',{espionageProbe:2},{},{fuelPercent:100}),{code:'ordinary-departure-pending'});
 // No cancellation inferred from absence. Verify alone must keep pending.
 await assert.rejects(a.G.verifyOrdinaryDeparture(a.u),{code:'ordinary-departure-pending'});assert.equal(a.G.ordinaryDepartureStatus(a.u,uid).operationId,id);
 console.log('EXPECTED_DENIAL expired arrival delay_ms=11500; no server changes, original pending blocks redispatch; actual code='+underlying.code+' attempts='+attempts);
 const result=await a.G.verifyOrdinaryDeparture(a.u,{cancel:true});assert.deepEqual(result,{status:'cancelled',operationId:id});
 assert.deepEqual(await stock(a,x),before);const p1=await profile(a);assert.equal(p1.serviceRevision,p0.serviceRevision+1);assert.equal(p1.ordinaryDispatchReceipt.status,'cancelled');
 assert.equal(p1.ordinaryDispatchReceipt.operationId,id);const terminal=(await a.read(opPath(a.u.id,id))).data();assert.equal(terminal.receipt.status,'cancelled');assert.equal(terminal.receipt.operationId,id);
 assert.equal((await a.read(x.base+'/fleets/'+id)).exists,false);assert.equal(a.G.ordinaryDepartureStatus(active(a),uid),null);
 const next=await assertNextLaunch(a,x,id,p1.serviceRevision,before.resources.deuterium,before.fleet.espionageProbe);
 assert.deepEqual(await fleets(a,x),[next]);assert.equal((await a.read(opPath(a.u.id,id))).data().receipt.status,'cancelled');
 console.log('RECOVERY_CANCELLED original='+id+' new='+next+' stock unchanged by cancellation, next dispatch debited once');
});
// Commit first; lose acknowledgement after 11.5 s. Receipt, not absence or ETA,
// is used by actual AT05 verify. No cancellation or second debit of original.
test('committed response lost after 11500 ms: positive recovery and new dispatch',async()=>{
 const x=await world('lostresponse',1000,{espionageProbe:4}),a=fullClient(x.model),before=await stock(a,x),p0=await profile(a);
 const original=a.raw.runTransaction.bind(a.raw);let commits=0;
 a.raw.runTransaction=async(fn,...args)=>{const result=await original(fn,...args);commits++;await new Promise(r=>setTimeout(r,11500));throw Object.assign(Error('simulated lost response after real commit'),{code:'unavailable'});};
 try{await assert.rejects(a.G.launchOnlineFleet(a.u,0,x.target,'spy',{espionageProbe:2},{},{fuelPercent:100}),{code:'ordinary-departure-pending'});}finally{a.raw.runTransaction=original;}
 assert.equal(commits,1);const pending=a.G.ordinaryDepartureStatus(a.u,uid),id=pending.operationId;assert.equal(pending.status,'pending');
 const after=await stock(a,x),p1=await profile(a);assert.equal(after.fleet.espionageProbe,2);assert.equal(after.resources.deuterium,before.resources.deuterium-1);assert.equal(p1.serviceRevision,p0.serviceRevision+1);
 const originalFleet=(await a.read(x.base+'/fleets/'+id)).data();assert.equal(originalFleet.arrivalTime-originalFleet.departureTime,10000);assert(Date.now()>originalFleet.arrivalTime);
 assert.equal((await a.read(opPath(a.u.id,id))).data().receipt.status,'committed');
 await assert.rejects(a.G.launchOnlineFleet(a.u,0,x.target,'spy',{espionageProbe:2},{},{fuelPercent:100}),{code:'ordinary-departure-pending'});
 const result=await a.G.verifyOrdinaryDeparture(a.u);assert.deepEqual(result,{status:'committed',operationId:id});assert.deepEqual(await stock(a,x),after);assert.deepEqual(await profile(a),p1);
 assert.equal(a.G.ordinaryDepartureStatus(active(a),uid),null);
 const next=await assertNextLaunch(a,x,id,p1.serviceRevision,after.resources.deuterium,after.fleet.espionageProbe);
 assert.deepEqual(await fleets(a,x),[id,next].sort());assert.deepEqual((await a.read(x.base+'/fleets/'+id)).data(),originalFleet);
 assert.equal((await a.read(opPath(a.u.id,id))).data().receipt.status,'committed');
 console.log('RECOVERY_COMMITTED original='+id+' new='+next+' original debited once, recovered without mutation, subsequent dispatch once');
});
(async()=>{try{assert((await fetch(`http://${host}/`,{signal:AbortSignal.timeout(5000)})).ok);console.log(`SDK=${firebase.SDK_VERSION}; Rules Git blob=${ruleHash}; project=${projectId}`);let pass=0;for(const [name,fn] of cases){try{await fn();pass++;console.log('PASS '+name);}catch(e){console.error('FAIL '+name+': '+e.stack);process.exitCode=1;break;}}console.log(JSON.stringify({total:cases.length,pass}));}catch(e){console.error(e.stack);process.exitCode=2;}finally{await Promise.allSettled(apps.map(async a=>{await a.firestore().terminate();await a.delete();}));}})();
