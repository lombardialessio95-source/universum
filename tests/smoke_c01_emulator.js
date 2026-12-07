'use strict';
// C01: dual-version, same account; only local Auth and Firestore emulators.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const project='demo-universum-mbatch';
const host=process.env.FIRESTORE_EMULATOR_HOST;
const authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.match(host||'',/^127\.0\.0\.1:[1-9]\d*$/);
assert.match(authHost||'',/^127\.0\.0\.1:[1-9]\d*$/);
const appmod=require('firebase/compat/app'),firebase=appmod.default||appmod;
require('firebase/compat/auth');
require('firebase/compat/firestore');
assert.equal(firebase.SDK_VERSION,'10.12.2');
const game=require('./helpers/game');
const {randomUUID}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const legacyRoot=path.resolve(process.env.C01_LEGACY_TREE||'.');
assert.notEqual(legacyRoot,root,'Indicare C01_LEGACY_TREE (checkout main precedente)');
assert.ok(process.env.C01_RULES,'Indicare C01_RULES');
const files=tree=>[...fs.readFileSync(path.join(tree,'app.html'),'utf8').matchAll(/<script\s+src="\.\/([^" ]+\.js)"(?:\s+defer)?\s*><\/script>/g)]
  .map(x=>x[1]).filter(x=>/^modules\/(data|engine|galaxy|online)\//.test(x)||
    ['data.js','engine-core.js','engine-actions.js','galaxy.js','moon-merchant.js','multiplayer.js','missions-core.js','siege-missions.js'].includes(x));
const run=randomUUID(),apps=[];
const zero={metal:0,crystal:0,deuterium:0};
let counter=0;
function fields(v){return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,value(x)]));}
function value(v){
  if(v instanceof Date)return {timestampValue:v.toISOString()};
  if(v===null)return {nullValue:null};
  if(typeof v==='number')return Number.isSafeInteger(v)?{integerValue:String(v)}:{doubleValue:v};
  if(typeof v==='string')return {stringValue:v};
  if(typeof v==='boolean')return {booleanValue:v};
  if(Array.isArray(v))return {arrayValue:{values:v.map(value)}};
  return {mapValue:{fields:fields(v)}};
}
async function seed(k,d){
  const r=await fetch('http://'+host+'/v1/projects/'+project+'/databases/(default)/documents/'+k,{method:'PATCH',
    headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:fields(d)}),
    signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('seed '+r.status+' '+await r.text());
}
async function client(signUp,tree=root,nextProtocol=null){
  const app=firebase.initializeApp({projectId:project,apiKey:'demo',appId:'demo-utr-mbatch'},run+(++counter));apps.push(app);
  const auth=app.auth();auth.useEmulator('http://'+authHost,{disableWarnings:true});
  await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
  const email=run+'@example.invalid',pw='synthetic-emulator-only-99';
  const user=(signUp ? await auth.createUserWithEmailAndPassword(email,pw) : await auth.signInWithEmailAndPassword(email,pw)).user;
  assert.ok(await user.getIdToken());
  const raw=app.firestore();raw.settings({experimentalForceLongPolling:true});raw.useEmulator('127.0.0.1',Number(host.split(':')[1]));
  const doc={addEventListener(){},getElementById(){return null},querySelectorAll(){return []},createElement(){return {getContext(){return {}}};}};
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
  const W={document:doc,navigator:{},addEventListener(){},matchMedia(){return {matches:false,addListener(){}};},localStorage:storage,fbDB:raw,fbAuth:auth};
  for (const name of files(tree)) {
    let source=fs.readFileSync(path.join(tree,name),'utf8');
    if (nextProtocol && name.endsWith('/release-gate.js')) {
      assert.match(source,/const protocol = 1;/);
      source=source.replace('const protocol = 1;','const protocol = '+nextProtocol+';');
    }
    new Function('window','document','firebase','localStorage','navigator',source)(W,doc,firebase,storage,W.navigator);
  }
  const G=W.__UniversumMPModules;
  return {uid:user.uid,W,G,raw,read:async k=>(await raw.doc(k).get({source:'server'})).data()};
}
let A;
const key=c=>[c.g,c.s,c.p].join('_');
async function fixture(label,{inbox}={}){
  const u=structuredClone(game.uni(2)),id='mb_'+label+'_'+run;
  const base='online_universes/'+id,since=Date.now()-3600000;
  Object.assign(u,{id,emperor:'Pilot',createdAt:since,lastSeen:since,serviceRevision:0,specialistBuilt:{},speed:1});
  const [p,q]=u.planets;
  for(const pl of [p,q])Object.assign(pl,{ownerUid:A.uid,ownerName:'Pilot',isNpc:false,lastUpdated:since,
    resources:{metal:1000,crystal:1000,deuterium:1000},buildings:{metalMine:12,crystalMine:8,deuteriumSynth:4,solarPlant:15},
    fleet:{},defenses:{},maxTemp:34,fieldsMax:240,mothershipHangars:[],serviceRevision:0});
  if(inbox){p.inbox={resources:{...zero,...inbox}};}
  const h=base+'/planets/'+key(p.coords),other=base+'/planets/'+key(q.coords),profile=base+'/players/'+A.uid;
  await seed(base,{founderUid:A.uid,ownerUid:A.uid,name:label,speed:1,galaxies:3,systemsPerGalaxy:100,playerCount:1,
    passcode:'',createdAt:since,fleetLaunchEnabled:true});
  await seed(profile,{uid:A.uid,nickname:'Pilot',serviceRevision:0,joinedAt:since,lastSeen:since,researches:u.researches,
    researchModelVersion:1,specialistBuilt:{},specialistFlights:[],serviceCheckpoint:since,checkpointPlanets:[key(p.coords),key(q.coords)]});
  await seed(h,p);await seed(other,q);
  return {id,h,other,profile,since};
}
function at(u,p,patch){return {...patch,planetId:p.id,at:Date.now()};}
function checkpoint(c,u,economy){return c.G.syncPlayerState(u,{force:true,economy});}
async function rules(file) {
  const res=await fetch('http://'+host+'/emulator/v1/projects/'+project+':securityRules',{
    method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({rules:{files:[{name:'firestore.rules',content:fs.readFileSync(file,'utf8')}]}}),
    signal:AbortSignal.timeout(20000)
  });
  const result=await res.json();
  assert.ok(res.ok,JSON.stringify(result));assert.ok(!result.issues?.some(x=>x.severity==='ERROR'),JSON.stringify(result));
}
const policy=(protocol,open)=>seed('online_control/release',{protocol,open});
const isDenied=err=>err?.code==='permission-denied';
async function runs(){
  await rules(path.join(legacyRoot,'firestore.rules'));
  const old=await client(true,legacyRoot); A=old;
  const newer=await client(false), rollback=await client(false,root,2);
  assert.equal(old.uid,newer.uid);assert.equal(old.uid,rollback.uid);
  const f=await fixture('cutover');
  const oldUniverse=await old.G.joinOnlineUniverse(f.id); // la vecchia sessione rimane aperta
  await old.raw.doc(f.profile).update({nickname:'prima del cutover'});
  await policy(1,false);
  await rules(process.env.C01_RULES);
  await assert.rejects(old.raw.doc(f.profile).update({nickname:'non deve arrivare'}),isDenied);
  await assert.rejects(newer.W.UniversumOnlineRelease.requireCurrent(),e=>e.code==='online-release-maintenance');
  assert.equal((await old.read(f.profile)).nickname,'prima del cutover');
  console.log('PASS 1: Rules originali→C01, manutenzione, vecchia partita aperta, saldo non riscritto');

  await policy(1,true);
  await assert.rejects(checkpoint(old,oldUniverse,undefined),isDenied);
  const newUniverse=await newer.G.joinOnlineUniverse(f.id);
  const p=newUniverse.planets.find(p=>f.h.endsWith('/'+key(p.coords)));
  await checkpoint(newer,newUniverse,at(newUniverse,p,{kind:'mineRate',id:'metalMine',value:0}));
  const committed=await newer.read(f.h);
  assert.equal(committed.mineProduction.metalMine,0);
  await assert.rejects(old.raw.doc(f.profile).update({nickname:'vecchio anche dopo prova corrente'}),isDenied);
  assert.deepEqual(await newer.read(f.h),committed);
  console.log('PASS 2: due build stesso UID; nuova proietta, vecchia non esegue sync né eredita la prova');

  const wrapped=newer.G.getDB(), chat=f.h.split('/planets/')[0]+'/chat';
  const chatRef=await wrapped.collection(chat).add({uid:newer.uid,text:'test sintetico'});
  await assert.rejects(old.raw.doc(chatRef.path).delete(),isDenied);
  assert.equal((await newer.read(chatRef.path)).text,'test sintetico');
  await chatRef.delete();
  assert.equal(await newer.read(chatRef.path),undefined);
  await assert.rejects(newer.raw.doc('online_control/release').update({protocol:999}),isDenied);
  console.log('PASS 3: create/delete, add con ID, policy immutabile ai normali client');

  const batch=wrapped.batch();
  for(let i=0;i<32;i++) batch.set(wrapped.collection(chat).doc('c'+i),{uid:newer.uid,text:'sintetico'});
  await batch.commit();
  const snap=await wrapped.collection(chat).get({source:'server'});
  assert.equal(snap.size,32);
  const cleanup=wrapped.batch();
  snap.docs.forEach(s=>cleanup.delete(s.ref));await cleanup.commit();
  assert.equal((await wrapped.collection(chat).get({source:'server'})).size,0);
  const before=await newer.read(f.profile);
  const denied=wrapped.batch();
  denied.update(wrapped.doc(f.profile),{nickname:'non atomico'});
  denied.update(wrapped.doc('online_control/release'),{protocol:999});
  await assert.rejects(denied.commit(),isDenied);
  assert.deepEqual(await newer.read(f.profile),before);
  console.log('PASS 4: batch 32+32, ref da snapshot, atomico quando una scrittura non è autorizzata');

  await old.raw.disableNetwork();
  const stale=old.raw.doc(f.profile).update({nickname:'accodata fuori rete'}).then(()=>null,e=>e);
  await policy(2,false);
  await assert.rejects(newer.W.UniversumOnlineRelease.requireCurrent(),e=>e.code==='online-release-update');
  await policy(2,true);
  await old.raw.enableNetwork();
  assert.ok(isDenied(await stale));
  await assert.rejects(wrapped.doc(f.profile).update({nickname:'protocollo 1'}),e=>['online-release-update','permission-denied'].includes(e.code));
  await assert.rejects(newer.G.joinOnlineUniverse(f.id),e=>e.code==='online-release-update');
  const recovered=await rollback.G.joinOnlineUniverse(f.id);
  assert.equal(recovered.planets.find(q=>q.id===p.id).mineProduction.metalMine,0);
  assert.deepEqual(await rollback.read(f.h),committed);
  await checkpoint(rollback,recovered,undefined);
  assert.equal((await rollback.read(f.h)).mineProduction.metalMine,0);
  assert.ok((await rollback.read(f.profile)).serviceRevision>before.serviceRevision);
  console.log('PASS 5: gate 1→2, scrittura offline vecchia respinta, rollback compatibile con dati M01 e nuovo ingresso');
  console.log('RESULT 5/5 C01, SDK '+firebase.SDK_VERSION);
}
runs().catch(e=>{console.error(e.stack);process.exitCode=1;}).finally(async()=>{await Promise.allSettled(apps.map(async app=>{await app.firestore().terminate();await app.delete();}));});
