'use strict';
// Local Auth + Firestore Emulator; no production SDK configuration is loaded.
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
const files=[...fs.readFileSync(path.join(root,'app.html'),'utf8').matchAll(/<script\s+src="\.\/([^" ]+\.js)"(?:\s+defer)?\s*><\/script>/g)]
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
async function client(signUp){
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
  for(const name of files)new Function('window','document','firebase','localStorage','navigator',fs.readFileSync(path.join(root,name),'utf8'))(W,doc,firebase,storage,W.navigator);
  const G=W.__UniversumMPModules;
  return {uid:user.uid,W,G,raw,read:async k=>(await raw.doc(k).get({source:'server'})).data()};
}
let A,B;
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
async function runs(){
  A=await client(true); B=await client(false);
  assert.equal(A.uid,B.uid);
  const all=[
    ['M07 2 SDK concorrenti: una sola finestra; il report non scrive risorse',async()=>{
      const f=await fixture('report');
      const before=await A.read(f.h);
      const [x,y]=await Promise.all([A.G.joinOnlineUniverse(f.id),B.G.joinOnlineUniverse(f.id)]);
      const [r]=[x.onlineAbsenceReport,y.onlineAbsenceReport].filter(Boolean);
      assert.equal(Number(!!x.onlineAbsenceReport)+Number(!!y.onlineAbsenceReport),1);
      assert.equal(r.covered,2);assert.ok(r.seconds>=3600);assert.ok(r.gained.metal>0);
      assert.deepEqual(await A.read(f.h),before);
      assert.equal((await A.read(f.profile)).serviceRevision,0);
    }],
    ['M07 trasferimento non datato escluso dal riepilogo, non dal saldo',async()=>{
      const f=await fixture('inbox',{inbox:{metal:21000}});
      const x=await A.G.joinOnlineUniverse(f.id);
      const r=x.onlineAbsenceReport;
      assert.equal(r.covered,1);
      assert.ok(r.gained.metal>0&&r.gained.metal<21000);
      const planet=x.planets.find(p=>f.h.endsWith('/'+key(p.coords)));
      const accrued=Math.floor(planet.resources.metal);
      assert.equal((await A.read(f.h)).inbox.resources.metal,21000);
      // The usual checkpoint, not the report, merges and clears inbox credits.
      assert.equal(await checkpoint(A,x),true);
      const first=await A.read(f.h);
      assert.equal(first.resources.metal,accrued+21000);
      assert.equal(first.inbox?.resources?.metal??0,0);
      assert.equal(await checkpoint(A,x),true);
      assert.equal((await A.read(f.h)).resources.metal,first.resources.metal);
    }],
    ['M01 checkpoint old stock e limiti; M03 downgrade una volta con due client',async()=>{
      const f=await fixture('mutation'),u=await A.G.joinOnlineUniverse(f.id);
      const p=u.planets.find(p=>f.h.endsWith('/'+key(p.coords)));
      const expected=Math.floor(p.resources.metal);
      assert.ok(expected>1000);
      assert.equal(await checkpoint(A,u,at(u,p,{kind:'mineRate',id:'metalMine',value:0})),true);
      const saved=await A.read(f.h);
      assert.deepEqual(saved.mineProduction,{metalMine:0,crystalMine:100,deuteriumSynth:100});
      assert.equal(saved.resources.metal,expected);
      assert.equal((await A.read(f.other)).mineProduction,undefined);
      const points=(await A.read(f.profile)).points;
      const v=await B.G.joinOnlineUniverse(f.id);
      const q=v.planets.find(k=>k.id===p.id);
      const res=await Promise.allSettled([
        checkpoint(A,u,at(u,p,{kind:'downgrade',id:'metalMine',level:12})),
        checkpoint(B,v,at(v,q,{kind:'downgrade',id:'metalMine',level:12}))
      ]);
      assert.equal(res.filter(r=>r.status==='fulfilled'&&r.value===true).length,1);
      assert.equal(res.filter(r=>r.status==='rejected').length,1);
      const after=await A.read(f.h);
      assert.equal(after.buildings.metalMine,11);
      assert.equal(after.mineProduction.metalMine,0);
      assert.equal((await A.read(f.profile)).points,points-150);
      assert.equal((await A.read(f.profile)).serviceRevision,2);
    }],
    ['M03 risposta persa dopo commit SDK, rilettura e retry non riapplicano il livello',async()=>{
      const f=await fixture('lost'),u=await A.G.joinOnlineUniverse(f.id);
      const p=u.planets.find(p=>f.h.endsWith('/'+key(p.coords)));
      const wrap=A.raw.runTransaction.bind(A.raw);
      A.raw.runTransaction=async(...args)=>{await wrap(...args);throw Object.assign(Error('test response lost'),{code:'unavailable'});};
      const action={kind:'downgrade',id:'metalMine',level:12};
      try{await assert.rejects(checkpoint(A,u,at(u,p,action)),/test response lost/);}
      finally{A.raw.runTransaction=wrap;}
      assert.equal((await A.read(f.h)).buildings.metalMine,11);
      assert.equal(u.serviceRevision,0);
      await assert.rejects(checkpoint(A,u,at(u,p,action)));
      const recovered=await A.G.joinOnlineUniverse(f.id);
      const rp=recovered.planets.find(k=>k.id===p.id);
      assert.equal(rp.buildings.metalMine,11);
      await assert.rejects(checkpoint(A,recovered,at(recovered,rp,action)));
      assert.equal((await A.read(f.h)).buildings.metalMine,11);
      assert.equal((await A.read(f.profile)).serviceRevision,1);
    }],
  ];
  let pass=0;
  for(const [name,fn] of all){
    try{await fn();pass++;console.log('PASS '+name);}
    catch(e){console.error('FAIL '+name+' '+e.stack);process.exitCode=1;}
  }
  console.log('RESULT '+pass+'/'+all.length+' SDK '+firebase.SDK_VERSION);
}
runs().catch(e=>{console.error(e.stack);process.exitCode=1;}).finally(async()=>{await Promise.allSettled(apps.map(async app=>{await app.firestore().terminate();await app.delete();}));});
