'use strict';
// Riusa il backend transazionale in memoria e il risolutore effettivo di Fase3.
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const Module=require('node:module');
const src=readFileSync(join(__dirname,'test_fase3_online.js'),'utf8');
const marker='(async()=>{\n const {uni,p}=setup();';
if(!src.includes(marker)) throw Error('Banco transazioni assente.');
const harness=src.slice(0,src.indexOf(marker))
 .replace('const store = new Map();','const store = new Map(); const pointReads=[]; const pointQueries=[];')
 .replace('  let lim = Infinity;','  let lim = Infinity, sort=null;')
 .replace('    limit(n) { lim = n; return q; },','    limit(n) { lim = n; return q; }, orderBy(k,dir){sort={k,dir};return q;},')
 .replace('      const docs = [];','      pointQueries.push(path); const docs = [];')
 .replace('      return { docs, empty: docs.length === 0 };','      if(sort) docs.sort((a,b)=>(Number(a.data()[sort.k]||0)-Number(b.data()[sort.k]||0))*(sort.dir==="desc"?-1:1));return {docs,empty:docs.length===0};')
 .replace('          reads.set(ref.path,','          pointReads.push(ref.path); reads.set(ref.path,');
const scenarios=String.raw`
const api=win.__UniversumMPModules;
const profile=t+'/players/u1', origin=t+'/planets/1_1_2', dest=t+'/planets/1_2_2';
const score=u=>api.computePlayerPoints(u,{online:true,uid:'u1'});
const points=()=>store.get(profile).points;
const set=(key,value)=>{store.set(key,clone(value));bump(key);};
const check=async u=>{assert.equal(await MP.syncPlayerState(u,{force:true}),true);return points();};
function colony(u){const p=game.planet('B');p.ownerUid='u1';p.fleet={};p.defenses={};p.lastUpdated=Date.now();u.planets.push(p);set(dest,p);return p;}
async function resolve(f,patch){const ref=docRef(t+'/fleets/'+f.id);await ref.update(patch);
 const old=api.getLiveFleetDocs,emb=api.processEmbargoFleets;
 api.getLiveFleetDocs=()=>[{id:f.id,ref,data:()=>clone(store.get(ref.path))}];api.processEmbargoFleets=async()=>{};
 try {await MP.resolveArrivedOnlineFleets('F3',1);}finally{api.getLiveFleetDocs=old;api.processEmbargoFleets=emb;}
 return store.get(ref.path);}
(async()=>{
 await ok('F-POINTS ordinary launch + old empty snapshot + real return/inbox + replay',async()=>{
   const {uni,p}=setup(), b=colony(uni);p.fleet={smallCargo:10};p.mothershipHangars=[];set(origin,p);
   const start=score(uni);assert.equal(await check(uni),start);
   const f=await MP.launchOnlineFleet(uni,0,b.coords,'transport',{smallCargo:5},{metal:0,crystal:0,deuterium:0});
   assert.equal(points(),start,'score in the same commit as the departure');
   uni.fleetsInFlight=[];api.recordPointFleetSnapshot(uni,{docs:[],metadata:{fromCache:true}});
   assert.equal(await check(uni),start,'confirmed ID survives old empty list');
   const returning=await resolve(f,{arrivalTime:Date.now()-1,returnTime:Date.now()+10000});assert.equal(returning.status,'returning');
   assert.equal(await check(uni),start,'returning');
   const terminal=await resolve(f,{arrivalTime:Date.now()-1,returnTime:Date.now()-1});assert.equal(terminal.resolved,true);
   uni.fleetsInFlight=[f];assert.equal(store.get(origin).inbox.fleet.smallCargo,5);
   assert.equal(await check(uni),start,'stale flight and fresh inbox not added twice');
   assert.equal(store.get(origin).fleet.smallCargo,10);assert.equal(store.get(origin).inbox,undefined);
   assert.equal(await check(uni),start,'replay with stale flight');
 });
 await ok('F-POINTS real deploy carrier plus embarked fighters, moon, portal',async()=>{
   const {uni,p}=setup(), b=colony(uni), id=p.mothershipHangars[0].id;
   p.moon=game.win.__UniversumGalaxyModules.makeMoon('A');b.moon=game.win.__UniversumGalaxyModules.makeMoon('B');
   p.moon.buildings.jumpGate=b.moon.buildings.jumpGate=1;set(origin,p);set(dest,b);
   const start=await check(uni);assert.equal(start,score(uni));
   await MP.changeOnlineMothershipHangar(uni,0,id,12);assert.equal(points(),start);
   const f=await MP.launchOnlineFleet(uni,0,b.coords,'deploy',{mothership:1},{metal:0,crystal:0,deuterium:0},{carrierIds:[id]});
   assert.equal(points(),start);
   assert.equal((await resolve(f,{arrivalTime:Date.now()-1})).resolved,true);
   assert.equal(await check(uni),start);assert.equal(b.mothershipHangars[0].fighters,12);
   await MP.jumpOnlineMoon(uni,1,0);assert.equal(points(),start);assert.equal(p.mothershipHangars.find(h=>h.id===id).fighters,12);
   assert.equal(await check(uni),start);
 });
 await ok('F-POINTS real Galattica departure and return, authoritative state at rejoin',async()=>{
   const {uni}=setup();const gal={id:'g1',coords:{g:1,s:5,p:1},resources:{metal:1000,crystal:0,deuterium:1e8},
     orbitingFleet:{mothership:1,smallCargo:2},mothershipHangars:[{id:'gal_m',fighters:9}],defenses:{rocketLauncher:5}};
   uni.galattiche=[gal];const start=await check(uni);assert.equal(start,score(uni));
   const f=await api.launchGalattica(uni,'g1',{g:1,s:6,p:3},'transport',{mothership:1},{metal:50},{});
   assert.equal(points(),start,'staged Galattica debit and new flight');assert.equal(await check(uni),start);
   await resolve(f,{status:'returning',arrivalTime:Date.now()-1,returnTime:Date.now()-1});
   const gd=store.get(t+'/galattiche/u1~g1');assert.equal(gd.state.orbitingFleet.mothership,1);
   // Un client vecchio non deve poter salvare una Galattica cambiata.
   await assert.rejects(MP.syncPlayerState(uni,{force:true}),/sessione/);
   const fresh={...uni,galattiche:[],fleetsInFlight:[],serviceRevision:store.get(profile).serviceRevision};
   await api.restoreGalattiche(fresh,'u1');api.recordPointFleetSnapshot(fresh,{docs:[],metadata:{fromCache:false}});
   assert.equal(await check(fresh),start);assert.equal(fresh.galattiche[0].mothershipHangars[0].fighters,9);
 });
 await ok('F-POINTS actual survivor counts, defense inbox, loss of a colony, cache',async()=>{
   const {uni,p}=setup(), b=colony(uni);p.fleet={smallCargo:10};p.mothershipHangars=[];p.defenses={rocketLauncher:10};b.fleet={lightFighter:3};set(origin,p);set(dest,b);
   const start=await check(uni), cache=win.__UniversumMPVariables._leaderboardCache;
   cache.set(uni.id,{at:Date.now(),data:[{points:start}]});
   const f=await MP.launchOnlineFleet(uni,0,b.coords,'transport',{smallCargo:5},{metal:0,crystal:0,deuterium:0});assert.equal(points(),start);assert(cache.has(uni.id));
   await docRef(t+'/fleets/'+f.id).update({ships:{smallCargo:2},fleet:{smallCargo:2}});
   await docRef(origin).update({'inbox.defenses.rocketLauncher':-4});
   assert.equal(await check(uni),start-3*4-4*2);assert(!cache.has(uni.id));
   await docRef(dest).update({ownerUid:'u2'});
   const bpoints=Object.values(b.buildings).reduce((a,c)=>a+c,0)*150+3*4;
   assert.equal(await check(uni),start-12-8-bpoints);assert.equal(uni.planets.length,1);
 });
 await ok('F-POINTS cache only keeps old profile, server snapshot restores score',async()=>{
   const {uni,p}=setup();const expected=score(uni);store.get(profile).points=987654;
   const known={id:'cached',attackerUid:'u1',resolved:false,status:'returning',ships:{smallCargo:3}};
   set(t+'/fleets/cached',known);
   api.recordPointFleetSnapshot(uni,{docs:[{id:'cached'}],metadata:{fromCache:true}});
   pointReads.length=0;pointQueries.length=0;
   assert.equal(await check(uni),987654);
   assert.equal(pointReads.filter(x=>x.startsWith(t+'/fleets/')).length,0);
   assert.equal(pointQueries.length,0);
   api.recordPointFleetSnapshot(uni,{docs:[{id:'cached'}],metadata:{fromCache:false,hasPendingWrites:false}});
   assert.equal(await check(uni),expected+12);
 });
 await ok('F-POINTS Bacino Invictus and Crepuscolo, mixed Schiera, dockReturns and replay',async()=>{
   const {uni,p}=setup(), b=colony(uni);
   p.bacinoSpaziale={status:'active',startedAt:123,invictusActive:4,invictusConstructions:[],crepuscolo:{status:'active'}};
   set(origin,p);const start=await check(uni);
   const f=await MP.launchOnlineFleet(uni,0,b.coords,'deploy',{invictus:1,crepuscolo:1,lightFighter:3},{metal:0,crystal:0,deuterium:0});
   assert.equal(points(),start);assert.equal(p.bacinoSpaziale.invictusActive,3);assert.equal(p.bacinoSpaziale.crepuscolo.status,'inMission');
   const returning=await resolve(f,{arrivalTime:Date.now()-1});assert.equal(returning.status,'returning');assert.equal(await check(uni),start);
   assert.equal((await resolve(f,{arrivalTime:Date.now()-1,returnTime:Date.now()-1})).resolved,true);
   assert(store.get(origin).inbox.dockReturns[f.id]);assert.equal(await check(uni),start);
   assert.equal(p.bacinoSpaziale.invictusActive,4);assert.equal(p.bacinoSpaziale.crepuscolo.status,'active');assert.equal(b.fleet.lightFighter,3);
   assert.equal(await check(uni),start);
 });
 await ok('F-POINTS no extra collection query, one point read per known fleet',async()=>{
   const {uni}=setup(), start=await check(uni);
   const f1={id:'known',attackerUid:'u1',resolved:false,status:'returning',ships:{smallCargo:3}}, f2={...f1,id:'foreign',attackerUid:'u2'};
   set(t+'/fleets/known',f1);set(t+'/fleets/foreign',f2);
   uni.fleetsInFlight=[f1,f1,f2];api.recordPointFleetSnapshot(uni,{docs:[{id:'known'}],metadata:{fromCache:false}});
   pointReads.length=0;pointQueries.length=0;
   assert.equal(await check(uni),start+12);
   assert.deepEqual(pointReads.filter(x=>x.startsWith(t+'/fleets/')),[t+'/fleets/known']);assert.equal(pointQueries.length,0);
 });
 await ok('F-POINTS return during checkpoint forces retry, no duplicate score',async()=>{
   const {uni,p}=setup();p.fleet={smallCargo:5};p.mothershipHangars=[];set(origin,p);
   const f={id:'arriving',attackerUid:'u1',status:'returning',resolved:false,ships:{smallCargo:5},fleet:{smallCargo:5}};
   const fp=t+'/fleets/'+f.id;set(fp,f);uni.fleetsInFlight=[f];
   const start=score(uni);assert.equal(await check(uni),start);
   const run=db.runTransaction;let injected=0;
   db.runTransaction=function(fn){return run.call(db,tx=>fn({...tx,get:async ref=>{
     const snap=await tx.get(ref);
     if(ref.path===fp&&!injected){injected++;await docRef(fp).update({resolved:true,status:'completed'});await docRef(origin).update({'inbox.fleet.smallCargo':5});}
     return snap;
   }}));};
   try{assert.equal(await check(uni),start);}finally{db.runTransaction=run;}
   assert.equal(injected,1);assert.equal(store.get(origin).fleet.smallCargo,10);assert.equal(await check(uni),start);
 });
 await ok('F-POINTS ranking reads saved profile, updates order after actual stock change',async()=>{
   const {uni,p}=setup(),start=await check(uni);const cache=win.__UniversumMPVariables._leaderboardCache;
   store.get(profile).uid='u1';set(t+'/players/u2',{uid:'u2',points:start+10});cache.delete(uni.id);
   let ranks=await MP.getLeaderboard(uni.id);assert.equal(ranks[0].uid,'u2');
   p.defenses={rocketLauncher:100};assert.equal(await check(uni),start+200);assert(!cache.has(uni.id));
   ranks=await MP.getLeaderboard(uni.id);assert.equal(ranks[0].uid,'u1');assert.equal(ranks[0].points,start+200);
 });
 await ok('F-POINTS competing checkpoints: one commit, same points',async()=>{
   const {uni}=setup();const expected=await check(uni), other=clone(uni);
   api.recordPointFleetSnapshot(other,{docs:[],metadata:{fromCache:false}});
   const results=await Promise.allSettled([check(uni),check(other)]);
   assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(points(),expected);
 });
 console.log('PASS F-POINTS transactions and real game paths:',passed,'groups');
})().catch(err=>{console.error(err.stack);process.exitCode=1;});
`;
const m=new Module(__filename,module);m.filename=__filename;m.paths=module.paths;
m._compile(harness+scenarios,__filename);
