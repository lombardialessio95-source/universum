'use strict';
// Actual online modules, Firestore in-memory test fixture reused from Fase3.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),Module=require('module');
const filename=path.join(__dirname,'test_fase3_online.js');let source=fs.readFileSync(filename,'utf8');const marker='(async()=>{\n const {uni,p}=setup();';assert(source.includes(marker));source=source.slice(0,source.indexOf(marker));
source+=`
(async()=>{
const O=t+'/planets/1_1_2',D=t+'/planets/1_2_2',P=t+'/players/u1',h={id:'loaded',fighters:50},empty={id:'empty',fighters:0};
const fleets=[{invictus:1},{crepuscolo:1},{invictus:2,lightFighter:3},{crepuscolo:1,lightFighter:3},{invictus:1,crepuscolo:1,lightFighter:3}],mixed={...fleets[4],mothership:1};
const routes=[{g:1,s:1,p:4},{g:1,s:2,p:2},{g:1,s:5,p:2},{g:1,s:499,p:2},{g:2,s:1,p:2}];
const zero={metal:0,crystal:0,deuterium:0};
function fixture(speed=5){persistentRequests.clear();const {uni,p}=setup();uni.speed=speed;uni.researches={hyperspaceDrive:6,combustionDrive:6,computerTech:10};p.fleet={mothership:2,lightFighter:12};p.mothershipHangars=[h,empty].map(clone);p.bacinoSpaziale={status:'active',startedAt:123,invictusActive:4,invictusConstructions:[],crepuscolo:{status:'active'}};const colony=game.planet('Colony');colony.coords={g:1,s:2,p:2};colony.ownerUid='u1';colony.ownerName='Alice';colony.lastUpdated=Date.now();colony.fleet={};uni.planets.push(colony);store.set(O,clone(p));store.set(D,clone(colony));store.get(P).researches=uni.researches;win.UniversumUI.state.currentUniverse=uni;return {uni,p,colony};}
function quote(uni,f,dest,pct=50,mission='transport'){const origin=uni.planets[0].coords,d=game.G.calculateDistance(origin,dest),q=game.win.UniversumMissionsCore.getAdjustedFlightStats(uni,f,d,pct,1,mission,'online');return {...q,jumpFuel:f.invictus?game.G.getInvictusJumpCost(origin,dest,f.invictus):0};}
const launch=(uni,f,dest,load={},opts={},m='transport')=>MP.launchOnlineFleet(uni,0,dest,m,f,{...zero,...load},{fuelPercent:50,...(f.mothership?{carrierIds:['loaded']}:{}),...opts});
async function denied(uni,fn,pattern){const before=clone([...store]),local=clone(uni);await assert.rejects(fn,pattern);assert.deepStrictEqual([...store],before);assert.deepStrictEqual(clone(uni),local);assert.equal(persistentRequests.size,0);}
let total=0,blocked=0;
await ok('225 online mock departures, exact quote/debit/ETA, including 27 denied',async()=>{
 for(const f of fleets)for(const dest of routes)for(const sm of [1,5,10])for(const pct of [10,50,100]){
  const {uni,p}=fixture(sm),q=quote(uni,f,dest,pct),before=clone(store.get(O));total++;
  if(f.invictus&&dest.g!==p.coords.g){blocked++;await denied(uni,()=>launch(uni,f,dest,{}, {fuelPercent:pct,expectedFlightStats:q}),/galassie/);continue;}
  const out=await launch(uni,f,dest,{deuterium:3},{fuelPercent:pct,expectedFlightStats:q});const saved=store.get(t+'/fleets/'+out.id);assert.equal(saved.arrivalTime-saved.departureTime,q.durationSec*1000);assert.equal(saved.returnTime-saved.arrivalTime,q.durationSec*1000);assert.equal(store.get(O).resources.deuterium,before.resources.deuterium-q.fuelCost-q.jumpFuel-3);assert.equal(saved.birthBacinoAt,123);assert.equal(store.get(O).bacinoSpaziale.invictusActive,4-(f.invictus||0));if(f.crepuscolo)assert.equal(store.get(O).bacinoSpaziale.crepuscolo.status,'inMission');assert.equal(persistentRequests.size,0);assert(!store.get(P).ordinaryDispatchReceipt);assert(!JSON.stringify(saved).includes('expectedFlightStats'));
 }
 assert.deepStrictEqual([total,blocked],[225,27]);console.log('ONLINE MATRIX',total,'blocked',blocked);
});
for(const f of [...fleets,mixed])for(const mission of ['transport','deploy','recall'])await ok('cycle '+mission+' '+JSON.stringify(f),async()=>{
 const {uni,p,colony}=fixture(),m=mission==='recall'?'transport':mission,q=quote(uni,f,colony.coords,50,m),b=clone(store.get(O)),beforeDest=store.get(D).resources.metal;
 const flight=await launch(uni,f,colony.coords,{metal:100},{expectedFlightStats:q},m),fp=t+'/fleets/'+flight.id;
 const api=win.__UniversumMPModules,oldLive=api.getLiveFleetDocs,oldEmbargo=api.processEmbargoFleets;api.getLiveFleetDocs=()=>[{id:flight.id,ref:docRef(fp),data:()=>clone(store.get(fp))}];api.processEmbargoFleets=async()=>{};
 try {
  assert.equal(store.get(O).resources.deuterium,b.resources.deuterium-q.fuelCost-q.jumpFuel);assert.equal(store.get(fp).birthBacinoAt,123);if(f.mothership)assert.deepStrictEqual(store.get(fp).carrierHangars,[h]);
  if(mission==='recall')await MP.recallOnlineFleet(uni,flight.id);else {const s=store.get(fp),leg=s.returnTime-s.arrivalTime;s.arrivalTime=Date.now()-1;s.returnTime=s.arrivalTime+leg;await MP.resolveArrivedOnlineFleets('F3',1);}
  const returning=store.get(fp);assert.equal(returning.status,'returning');if(mission==='deploy')assert.deepStrictEqual(returning.ships,Object.fromEntries(Object.entries(f).filter(([id])=>['invictus','crepuscolo'].includes(id))));
  returning.arrivalTime=Date.now()-1;returning.returnTime=returning.arrivalTime;await MP.resolveArrivedOnlineFleets('F3',1);assert.equal(store.get(fp).status,'completed');const receipt=store.get(O).inbox.dockReturns[flight.id];assert.equal(receipt.birthBacinoAt,123);assert.equal(receipt.ships.invictus,f.invictus||0);assert.equal(receipt.ships.crepuscolo,f.crepuscolo||0);
  const inbox=clone(store.get(O).inbox);await MP.resolveArrivedOnlineFleets('F3',1);assert.deepStrictEqual(store.get(O).inbox,inbox);
  await MP.syncPlayerState(uni,{force:true});const home=store.get(O),dest=store.get(D);assert.equal(home.bacinoSpaziale.invictusActive,4);assert.equal(home.bacinoSpaziale.crepuscolo.status,'active');assert.equal(home.fleet.lightFighter,12-(mission==='deploy'?(f.lightFighter||0):0));assert(!home.fleet.invictus&&!dest.fleet.crepuscolo);assert.equal(home.resources.deuterium,b.resources.deuterium-q.fuelCost-q.jumpFuel);
  if(mission!=='recall')assert.equal(dest.resources.metal,beforeDest+100);else assert.equal(home.resources.metal,b.resources.metal);
  if(f.mothership)assert.deepStrictEqual((mission==='deploy'?dest:home).mothershipHangars.find(x=>x.id==='loaded'),h);
  assert.equal(home.inbox,undefined);await MP.syncPlayerState(uni,{force:true});assert.equal(store.get(O).bacinoSpaziale.invictusActive,4);assert.equal(store.get(O).bacinoSpaziale.crepuscolo.status,'active');assert.equal(store.get(D).resources.metal,beforeDest+(mission==='recall'?0:100));
 }finally{api.getLiveFleetDocs=oldLive;api.processEmbargoFleets=oldEmbargo;}
});
for(const f of [{invictus:1},{crepuscolo:1},mixed])for(const kind of ['stiva','deuterio'])for(const delta of [-1,0,1])await ok('boundary '+kind+' '+delta+' '+JSON.stringify(f),async()=>{
 const {uni,p,colony}=fixture(),q=quote(uni,f,colony.coords),fuel=q.fuelCost+q.jumpFuel;let load=kind==='stiva'?q.capacity-fuel+delta:7;
 if(kind==='deuterio'){p.resources.deuterium=load+fuel+delta;store.get(O).resources.deuterium=p.resources.deuterium;}
 const fn=()=>launch(uni,f,colony.coords,{deuterium:load},{expectedFlightStats:q});if(kind==='stiva'?delta>0:delta<0)await denied(uni,fn,/Capacità|insufficienti/);else {const before=p.resources.deuterium;await fn();assert.equal(store.get(O).resources.deuterium,before-fuel-load);}
});
await ok('stale J, F, ETA, capacity, speed and invalid coordinates rejected before any write',async()=>{
 const {uni,colony}=fixture(),q=quote(uni,mixed,colony.coords);for(const changed of [{jumpFuel:q.jumpFuel+1},{fuelCost:q.fuelCost+1},{durationSec:q.durationSec+1},{capacity:q.capacity-1}])await denied(uni,()=>launch(uni,mixed,colony.coords,{}, {expectedFlightStats:{...q,...changed}}),{code:'flight-quote-changed'});
 uni.speed=10;await denied(uni,()=>launch(uni,mixed,colony.coords,{}, {expectedFlightStats:q}),{code:'flight-quote-changed'});await denied(uni,()=>launch(uni,mixed,{...colony.coords,s:2.5}),/Coordinate/);await denied(uni,()=>launch(uni,mixed,colony.coords,{metal:Number.MAX_SAFE_INTEGER+1}),/non rappresentabile/);await denied(uni,()=>launch(uni,mixed,colony.coords,{}, {carrierIds:['absent']}),/Nave Madre/i);
});
await ok('minimum duration 10 seconds, same fuel',async()=>{const {uni,colony}=fixture(100000),q=quote(uni,{invictus:1},colony.coords);assert.equal(q.durationSec,10);const out=await launch(uni,{invictus:1},colony.coords,{}, {expectedFlightStats:q});const saved=store.get(t+'/fleets/'+out.id);assert.equal(saved.arrivalTime-saved.departureTime,10000);});
await ok('lost response after dock commit: one debit, stale retry rejected, no ordinary ledger',async()=>{
 const {uni,colony}=fixture(),q=quote(uni,mixed,colony.coords),before=store.get(O).resources.deuterium,run=db.runTransaction;let fired=false;db.runTransaction=async function(fn){const value=await run.call(db,fn);if(!fired){fired=true;throw Error('diagnostic lost response after commit');}return value;};try{await assert.rejects(launch(uni,mixed,colony.coords,{}, {expectedFlightStats:q}),/lost response/);}finally{db.runTransaction=run;}assert(fired);assert.equal(store.get(O).resources.deuterium,before-q.fuelCost-q.jumpFuel);assert.equal(store.get(O).bacinoSpaziale.invictusActive,3);assert.equal(store.get(O).bacinoSpaziale.crepuscolo.status,'inMission');assert.equal([...store.keys()].filter(k=>k.startsWith(t+'/fleets/')).length,1);assert.equal(persistentRequests.size,0);assert(!store.get(P).ordinaryDispatchReceipt);const snapshot=clone([...store]);await assert.rejects(launch(uni,mixed,colony.coords,{}, {expectedFlightStats:q}));assert.deepStrictEqual([...store],snapshot);
});
console.log('C2 ONLINE MOCK scenarios',passed);
})().catch(e=>{console.error(e.stack);process.exit(1)});`;
const m=new Module(filename,module);m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));m._compile(source,filename);
