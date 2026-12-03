// F-MOV-C1-I01: carrier launches and returns on unchanged Rules; loopback demo only.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const host=process.env.FIRESTORE_EMULATOR_HOST||'';
if(!/^127\.0\.0\.1:[1-9]\d*$/.test(host)){console.error('BLOCKED: FIRESTORE_EMULATOR_HOST must be an IPv4 loopback endpoint.');process.exit(2);}
const projectId='demo-universum-fmov-c1-i01';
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
async function world(label,speed,selection){
 const model=cp(require(path.join(root,'tests/helpers/game.js')).uni(2));
 Object.assign(model,{id:'fmovb_'+label+'_'+runId+'_'+(++serial),serviceRevision:0,emperor:'Pilot',speed,createdAt:Date.now(),lastSeen:Date.now(),specialistBuilt:{}});
 Object.assign(model.researches,{combustionDrive:6,impulseDrive:4,hyperspaceDrive:4,computerTech:10});
 for(const p of model.planets)Object.assign(p,{ownerUid:uid,ownerName:'Pilot',maxTemp:34,fieldsMax:240,lastUpdated:Date.now(),isNpc:false});
 const h=model.planets[0];h.fleet=cp(selection);h.mothershipHangars=[{id:'empty',fighters:0},{id:'loaded',fighters:50}];model.planets[1].coords={g:1,s:1,p:3};
 const base=room(model.id),href=base+'/planets/1_1_2';
 await adminSet(base,{founderUid:uid,ownerUid:uid,name:label,speed,galaxies:3,systemsPerGalaxy:100,passcode:'',createdAt:1,playerCount:1});
 await adminSet(player(model.id),{uid,serviceRevision:0,joinedAt:1,nickname:'Pilot',researches:model.researches,specialistBuilt:{},specialistFlights:[],serviceCheckpoint:Date.now(),researchModelVersion:1,checkpointPlanets:model.planets.map(p=>[p.coords.g,p.coords.s,p.coords.p].join('_'))});
 for(const p of model.planets)await adminSet(base+'/planets/'+[p.coords.g,p.coords.s,p.coords.p].join('_'),p);
 const t=model.planets[1].coords;
 return {model,h,base,href,target:t};
}

const cases=[];const test=(n,f)=>cases.push([n,f]);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const stocked={mothership:2,lightFighter:12};const single={mothership:1},mixed={mothership:1,lightFighter:3};
const stock=async(a,x)=>(await a.read(x.href)).data(),profile=async(a,x)=>(await a.read(player(x.model.id))).data();
const fleetDocs=async(a,x)=>(await a.raw.collection(x.base+'/fleets').where('attackerUid','==',uid).get({source:'server'})).docs;
// Rules intentionally forbid listing the ledger; diagnostic-only read on the isolated emulator.
const ledgers=async(a,x)=>{const res=await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${x.base}/ordinaryDispatchOps`,{headers:{Authorization:'Bearer owner'},signal:AbortSignal.timeout(10000)});assert(res.ok);return (await res.json()).documents||[];};
const active=a=>a.W.UniversumUI.state.currentUniverse;
const index=(u,x)=>u.planets.findIndex(p=>p.id===x.h.id);
const quote=(a,x,f)=>{
 const u=active(a),d=a.W.UniversumGalaxy.calculateDistance(u.planets[index(u,x)].coords,x.target);
 const q=a.W.UniversumGalaxy.getFleetSpeedAndFuel(u,f,d,100,{planetaryMission:'transport'});
 const model=require(path.join(root,'tests/helpers/fmov_a_model.js')),ref=model.proposed(model.specsFromCatalog(a.W.UniversumData,f,u.researches),d,1,1000);
 assert.equal(q.ordinary,true);assert.equal(q.durationSec,10);assert.equal(q.fuelCost,ref.robust);assert.equal(q.capacity,Object.entries(f).reduce((n,[id,c])=>n+c*a.W.UniversumData.SHIPS[id].cargo,0));
 const preview=a.W.UniversumMissionsCore.getAdjustedFlightStats(u,f,d,100,1,'transport','online');assert.equal(preview.durationSec,10);assert.equal(preview.fuelCost,q.fuelCost);assert.equal(preview.capacity,q.capacity);return preview;
};
const launch=(a,x,f,id,cargo={},q=quote(a,x,f))=>a.G.launchOnlineFleet(active(a),index(active(a),x),x.target,'transport',f,cargo,{fuelPercent:100,carrierIds:[id],expectedFlightStats:q});
async function verifyLaunch(a,x,b,p0,doc,f,id,q,cargo={}){
 const saved=(await a.read(x.base+'/fleets/'+doc.id)).data(),p=await stock(a,x),pr=await profile(a,x);
 assert.equal(saved.arrivalTime-saved.departureTime,10000);assert.equal(saved.returnTime-saved.arrivalTime,10000);
 assert.deepEqual(saved.carrierHangars,b.mothershipHangars.filter(h=>h.id===id));assert.deepEqual(p.mothershipHangars,b.mothershipHangars.filter(h=>h.id!==id));
 for(const [k,n] of Object.entries(f))assert.equal(p.fleet[k],(b.fleet[k]||0)-n);
 assert.equal(p.resources.deuterium,b.resources.deuterium-q.fuelCost-(cargo.deuterium||0));assert.equal(p.resources.metal,b.resources.metal-(cargo.metal||0));
 assert.equal(pr.serviceRevision,p0.serviceRevision+1);assert.equal(pr.ordinaryDispatchReceipt,undefined);assert.equal((await ledgers(a,x)).length,0);assert.equal(a.G.ordinaryDepartureStatus(active(a),uid),null);return saved;
}
async function reconnect(x){const a=fullClient(x.model);const u=await a.G.joinOnlineUniverse(x.model.id,'');a.W.UniversumUI.state.currentUniverse=u;assert(index(u,x)>=0);return a;}
async function resolve(a,x){const docs=await fleetDocs(a,x),old=a.G.getLiveFleetDocs;a.G.getLiveFleetDocs=()=>docs.filter(d=>!d.data().resolved);try{await a.G.resolveArrivedOnlineFleets(x.model.id,1000);}finally{a.G.getLiveFleetDocs=old;}}
async function waitDue(doc){await sleep(Math.max(0,doc.arrivalTime-Date.now())+350);}
// Immediate launch, actual recall, matured resolver and one-time inbox application.
test('empty carrier 10s, recall and real return',async()=>{
 const x=await world('empty',1000,stocked),a=fullClient(x.model),b=await stock(a,x),p0=await profile(a,x),q=quote(a,x,single);
 const doc=await launch(a,x,single,'empty',{},q);await verifyLaunch(a,x,b,p0,doc,single,'empty',q);
 await a.G.recallOnlineFleet(active(a),doc.id);let saved=(await a.read(x.base+'/fleets/'+doc.id)).data();assert.equal(saved.status,'returning');assert.deepEqual(saved.carrierHangars,[{id:'empty',fighters:0}]);await waitDue(saved);await resolve(a,x);
 saved=(await a.read(x.base+'/fleets/'+doc.id)).data();assert.equal(saved.status,'completed');let home=await stock(a,x);assert.deepEqual(home.inbox.hangarReturns[doc.id],[{id:'empty',fighters:0}]);assert.equal(home.inbox.fleet.mothership,1);const ib=cp(home.inbox);await resolve(a,x);assert.deepEqual((await stock(a,x)).inbox,ib);
 await a.G.syncPlayerState(active(a),{force:true});home=await stock(a,x);assert.equal(home.fleet.mothership,2);assert.equal(home.fleet.lightFighter,12);assert.deepEqual(home.mothershipHangars.slice().sort((a,b)=>a.id.localeCompare(b.id)),b.mothershipHangars);assert.equal(home.inbox,undefined);await a.G.syncPlayerState(active(a),{force:true});assert.equal((await stock(a,x)).fleet.mothership,2);console.log('METRIC empty carrier fuel='+q.fuelCost+' returned once');
});
test('loaded mixed carrier 5500ms accepted, real transport and return',async()=>{
 const x=await world('delay5500',1000,stocked),a=fullClient(x.model),b=await stock(a,x),p0=await profile(a,x),q=quote(a,x,mixed),cargo={metal:100};
 const original=a.raw.runTransaction.bind(a.raw);let attempts=0,staged=0;const start=Date.now();a.raw.runTransaction=(fn,...args)=>original(async tx=>{attempts++;const result=await fn(tx);staged++;await sleep(5500);return result;},...args);
 let doc;try{doc=await launch(a,x,mixed,'loaded',cargo,q);}finally{a.raw.runTransaction=original;}assert.equal(attempts,1);assert.equal(staged,1);assert(Date.now()-start>=5500);let saved=await verifyLaunch(a,x,b,p0,doc,mixed,'loaded',q,cargo);console.log('METRIC delay5500 accepted elapsed='+ (Date.now()-start)+' fuel='+q.fuelCost);
 await waitDue(saved);await resolve(a,x);saved=(await a.read(x.base+'/fleets/'+doc.id)).data();assert.equal(saved.status,'returning');assert.deepEqual(saved.carrierHangars,[{id:'loaded',fighters:50}]);await waitDue(saved);await resolve(a,x);assert.equal((await a.read(x.base+'/fleets/'+doc.id)).data().status,'completed');
 const before=(await stock(a,x)).inbox;assert.deepEqual(before.hangarReturns[doc.id],[{id:'loaded',fighters:50}]);assert.equal(before.fleet.mothership,1);assert.equal(before.fleet.lightFighter,3);await resolve(a,x);assert.deepEqual((await stock(a,x)).inbox,before);await a.G.syncPlayerState(active(a),{force:true});const home=await stock(a,x);assert.equal(home.fleet.mothership,2);assert.equal(home.fleet.lightFighter,12);assert.deepEqual(home.mothershipHangars.slice().sort((a,b)=>a.id.localeCompare(b.id)),b.mothershipHangars);
});
test('manifest absent module or invalid selection blocked',async()=>{
 const x=await world('missing',1000,stocked),a=fullClient(x.model),b=await stock(a,x),p0=await profile(a,x);const H=a.W.UniversumHangars;
 try{a.W.UniversumHangars=undefined;await assert.rejects(a.G.launchOnlineFleet(a.u,0,x.target,'transport',single,{}, {carrierIds:['empty']}),/manifesti/i);}finally{a.W.UniversumHangars=H;}
 await assert.rejects(launch(a,x,single,'absent'),/Nave Madre/i);assert.deepEqual(await stock(a,x),b);assert.deepEqual(await profile(a,x),p0);assert.equal((await fleetDocs(a,x)).length,0);
});
test('11500ms expired commit denied, unchanged stock and subsequent launch',async()=>{
 const x=await world('expired',1000,stocked),a=fullClient(x.model),b=await stock(a,x),p0=await profile(a,x),q=quote(a,x,mixed),original=a.raw.runTransaction.bind(a.raw);let staged=0;
 a.raw.runTransaction=(fn,...args)=>original(async tx=>{const r=await fn(tx);staged++;await sleep(11500);return r;},...args);
 try{await assert.rejects(launch(a,x,mixed,'loaded',{},q),e=>String(e.code).endsWith('permission-denied'));}finally{a.raw.runTransaction=original;}assert.equal(staged,1);assert.deepEqual(await stock(a,x),b);assert.deepEqual(await profile(a,x),p0);assert.equal((await fleetDocs(a,x)).length,0);assert.equal((await ledgers(a,x)).length,0);assert.equal(a.G.ordinaryDepartureStatus(a.u,uid),null);
 const doc=await launch(a,x,mixed,'loaded',{},q);await verifyLaunch(a,x,b,p0,doc,mixed,'loaded',q);console.log('EXPECTED_DENIAL expired carrier arrival; next launch succeeded');
});
test('lost response after commit, stale retry rejected, real reconnect',async()=>{
 const x=await world('lost',1000,stocked),a=fullClient(x.model),b=await stock(a,x),p0=await profile(a,x),q=quote(a,x,mixed),original=a.raw.runTransaction.bind(a.raw);let commits=0;
 a.raw.runTransaction=async(fn,...args)=>{await original(fn,...args);commits++;await sleep(11500);throw Object.assign(Error('simulated lost response'),{code:'unavailable'});};try{await assert.rejects(launch(a,x,mixed,'loaded',{},q),/lost response/);}finally{a.raw.runTransaction=original;}assert.equal(commits,1);
 const docs=await fleetDocs(a,x);assert.equal(docs.length,1);const f=docs[0],stored=f.data();assert.deepEqual(stored.carrierHangars,[{id:'loaded',fighters:50}]);const after=await stock(a,x),p1=await profile(a,x);assert.equal(after.fleet.mothership,1);assert.equal(after.fleet.lightFighter,9);assert.equal(after.resources.deuterium,b.resources.deuterium-q.fuelCost);assert.deepEqual(after.mothershipHangars,[{id:'empty',fighters:0}]);assert.equal(p1.serviceRevision,p0.serviceRevision+1);assert.equal(p1.ordinaryDispatchReceipt,undefined);assert.equal((await ledgers(a,x)).length,0);
 await assert.rejects(launch(a,x,mixed,'loaded',{},q));assert.deepEqual(await stock(a,x),after);assert.equal((await fleetDocs(a,x)).length,1);
 const fresh=await reconnect(x),u=active(fresh);assert.equal(u.serviceRevision,p1.serviceRevision);assert.equal(u.fleetsInFlight.filter(d=>d.id===f.id).length,1);assert.deepEqual(u.fleetsInFlight.find(d=>d.id===f.id).carrierHangars,stored.carrierHangars);assert.deepEqual(u.planets[index(u,x)].mothershipHangars,after.mothershipHangars);assert.equal(u.planets[index(u,x)].fleet.mothership,1);
 const next=await launch(fresh,x,single,'empty');assert.notEqual(next.id,f.id);assert.equal((await fleetDocs(fresh,x)).length,2);assert.equal((await stock(fresh,x)).fleet.mothership,0);assert.equal((await profile(fresh,x)).serviceRevision,p1.serviceRevision+1);assert.deepEqual((await fresh.read(x.base+'/fleets/'+f.id)).data(),stored);console.log('LOST_RESPONSE real commit once; fresh login and distinct next dispatch');
});
test('legitimate hangar conflict, stale revision, reconnect preserves manifest',async()=>{
 const x=await world('conflict',1000,stocked),a=fullClient(x.model),b=fullClient(x.model),p0=await profile(a,x);await b.G.changeOnlineMothershipHangar(b.u,0,'loaded',-1);const after=await stock(a,x),p1=await profile(a,x);assert.equal(after.mothershipHangars.find(h=>h.id==='loaded').fighters,49);assert.equal(after.fleet.lightFighter,13);assert(p1.serviceRevision>p0.serviceRevision);
 await assert.rejects(launch(a,x,mixed,'loaded'));assert.deepEqual(await stock(a,x),after);assert.equal((await fleetDocs(a,x)).length,0);const fresh=await reconnect(x);assert.equal(active(fresh).serviceRevision,p1.serviceRevision);const q=quote(fresh,x,mixed),doc=await launch(fresh,x,mixed,'loaded',{},q);await verifyLaunch(fresh,x,after,p1,doc,mixed,'loaded',q);console.log('CONFLICT stale rejected, real rejoin and fresh manifest 49');
});
(async()=>{try{assert((await fetch(`http://${host}/`,{signal:AbortSignal.timeout(5000)})).ok);console.log(`SDK=${firebase.SDK_VERSION}; Rules Git blob=${ruleHash}; project=${projectId}`);let pass=0;for(const [name,fn] of cases){try{await fn();pass++;console.log('PASS '+name);}catch(e){console.error('FAIL '+name+': '+e.stack);process.exitCode=1;break;}}console.log(JSON.stringify({total:cases.length,pass}));}catch(e){console.error(e.stack);process.exitCode=2;}finally{await Promise.allSettled(apps.map(async a=>{await a.firestore().terminate();await a.delete();}));}})();
