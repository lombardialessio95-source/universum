// F-MOV-B: actual short-flight launches with real SDK and frozen I01F Rules. Isolated loopback demo only.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const host=process.env.FIRESTORE_EMULATOR_HOST||'';
if(!/^127\.0\.0\.1:[1-9]\d*$/.test(host)){console.error('BLOCKED: FIRESTORE_EMULATOR_HOST must be an IPv4 loopback endpoint.');process.exit(2);}
const projectId='demo-universum-fmov-b';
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
 return {G:W.__UniversumMPModules,W,u:cp(model),raw,read:k=>raw.doc(k).get({source:'server'})};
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
async function assertPositive(label,speed,fleet,mission,pct,expectedDuration,expectedFuel){
 const x=await world(label,speed,fleet),a=fullClient(x.model),origin=x.h.coords;
 const dist=a.W.UniversumGalaxy.calculateDistance(origin,x.target),q=a.W.UniversumGalaxy.getFleetSpeedAndFuel(a.u,fleet,dist,pct,{planetaryMission:mission});
 assert.equal(q.durationSec,expectedDuration);assert.equal(q.fuelCost,expectedFuel);
 const preview=a.W.UniversumMissionsCore.getAdjustedFlightStats(a.u,fleet,dist,pct,1,mission,'online');assert.equal(preview.durationSec,expectedDuration);assert.equal(preview.fuelCost,expectedFuel);
 const before=(await a.read(x.href)).data(),profile=(await a.read(player(a.u.id))).data();
 const start=Date.now();const doc=await a.G.launchOnlineFleet(a.u,0,x.target,mission,fleet,{}, {fuelPercent:pct});
 const saved=(await a.read(x.base+'/fleets/'+doc.id)).data(),stock=(await a.read(x.href)).data(),p=(await a.read(player(a.u.id))).data();
 assert.equal(saved.arrivalTime-saved.departureTime,expectedDuration*1000);assert.equal(saved.returnTime-saved.arrivalTime,expectedDuration*1000);
 assert.equal(stock.resources.deuterium,before.resources.deuterium-expectedFuel);
 for(const [id,n] of Object.entries(fleet))assert.equal(stock.fleet[id],before.fleet[id]-n);
 assert.equal(p.serviceRevision,profile.serviceRevision+1);assert.equal(p.ordinaryDispatchReceipt.operationId,doc.id);
 const op=(await a.read(opPath(a.u.id,doc.id))).data();assert.equal(op.proof.resourcesDebit.deuterium,expectedFuel);
 console.log('METRIC '+label+' duration_s='+expectedDuration+' debit_D='+expectedFuel+' elapsed_ms='+(Date.now()-start)+' server_departure='+saved.departureAt.toMillis()+' arrival='+saved.arrivalTime);
}
// With distance 1005, v=160M, speed=1000: min 5 s; 2 probes cost 1 D.
test('five-second spy, actual SDK and atomic receipt',()=>assertPositive('probe5',1000,{espionageProbe:2},'spy',100,5,1));
// 1 light fighter, v=20000 (combustion 6), d=1005, Sm=1000: 5 s and 3 D.
test('five-second fighter, actual SDK and atomic receipt',()=>assertPositive('fighter5',1000,{lightFighter:1},'attack',100,5,3));
// Delay the actual SDK transaction callback AFTER writes have been staged.
// This models a slow real commit without editing a timestamp or weakening Rules.
// The only acceptable outcome is no debit, no fleet, unchanged revision, retained pending.
test('expired five-second quote: real Rules denial, rollback and pending',async()=>{
 const x=await world('expired',1000,{espionageProbe:2}),a=fullClient(x.model);
 const before=(await a.read(x.href)).data(),profile=(await a.read(player(a.u.id))).data();
 const original=a.raw.runTransaction.bind(a.raw);let attempts=0,staged=false,underlying;
 a.raw.runTransaction=async(fn,...args)=>{try{return await original(async tx=>{attempts++;const result=await fn(tx);staged=true;await new Promise(r=>setTimeout(r,5500));return result;},...args);}catch(e){underlying=e;throw e;}};
 await assert.rejects(a.G.launchOnlineFleet(a.u,0,x.target,'spy',{espionageProbe:2},{},{fuelPercent:100}),{code:'ordinary-departure-pending'});
 assert(staged);assert(attempts>=1);assert(String(underlying?.code||'').endsWith('permission-denied'),String(underlying));
 const pending=a.G.ordinaryDepartureStatus(a.u,uid);assert(pending?.operationId);assert.equal(pending.status,'pending');
 assert.deepEqual((await a.read(x.href)).data(),before);assert.deepEqual((await a.read(player(a.u.id))).data(),profile);
 assert.equal((await a.read(x.base+'/fleets/'+pending.operationId)).exists,false);assert.equal((await a.read(opPath(a.u.id,pending.operationId))).exists,false);
 await assert.rejects(a.G.launchOnlineFleet(a.u,0,x.target,'spy',{espionageProbe:2},{},{fuelPercent:100}),{code:'ordinary-departure-pending'});
 console.log('EXPECTED_DENIAL expired arrival; no server changes, original pending blocks redispatch; actual code='+underlying.code+' attempts='+attempts);
});
(async()=>{try{assert((await fetch(`http://${host}/`,{signal:AbortSignal.timeout(5000)})).ok);console.log(`SDK=${firebase.SDK_VERSION}; Rules Git blob=${ruleHash}; project=${projectId}`);let pass=0;for(const [name,fn] of cases){try{await fn();pass++;console.log('PASS '+name);}catch(e){console.error('FAIL '+name+': '+e.stack);process.exitCode=1;break;}}console.log(JSON.stringify({total:cases.length,pass}));}catch(e){console.error(e.stack);process.exitCode=2;}finally{await Promise.allSettled(apps.map(async a=>{await a.firestore().terminate();await a.delete();}));}})();
