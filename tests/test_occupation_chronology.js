'use strict';
// Run the production sync/BOT modules against a versioned in-memory transaction.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const assert=require('node:assert/strict');
const game=require('./helpers/game');
const source=path.join(__dirname,'test_fase3_online.js');
const prefix=fs.readFileSync(source,'utf8').split('\n(async()=>{')[0];
const model=new Module(source,module);
model.filename=source;model.paths=module.paths;
model._compile(prefix.replace('await fn(tx);','const result=await fn(tx);')
 .replace('writes.forEach((w) => w());\n      return;','writes.forEach((w) => w());\n      return result;')+
 '\nmodule.exports={setup,store,bump,clone,win,MP,t};',source);
const {setup,store,clone,win,MP,t}=model.exports;
const api=win.__UniversumMPModules;
const H=3600000, now=Date.now(), checkpoint=now-10*H, bookedAt=checkpoint+H;
const home=t+'/planets/1_1_2', target=t+'/planets/1_3_2';
const tech={energyTech:3,plasmaTech:0};
const resources=(source={})=>({metal:0,crystal:0,deuterium:0,...source});
function planetFixture(p,{staticNpc=false,npc=false}={}){
 Object.assign(p,{resources:resources({deuterium:1000}),lastUpdated:checkpoint,isNpc:npc,
   growthEnabled:!staticNpc,botPersonality:'Pacifico',researches:tech,
   buildings:{fusionReactor:12,metalMine:25,crystalMine:0,solarPlant:0,deuteriumSynth:10,
     metalStorage:20,crystalStorage:20,deuteriumTank:20},
   inbox:{resources:resources({deuterium:-217}),occupationDebits:resources({deuterium:217}),
     occupationEvents:{dockId:{at:bookedAt,resources:resources({deuterium:-217})}}}});
 return p;
}
function oracle(raw,at=now) {
 const p=clone(raw), u={speed:1,creativeMode:false,researches:tech};
 const run=(a,b)=>{if(!p.isNpc || p.growthEnabled!==false)
   game.win.__UniversumEngineModules.advancePlanetResources(p,u,(b-a)/1000);};
 let prev=checkpoint;
 const events=[...Object.values(raw.inbox.occupationEvents),...Object.values(raw.inbox.serviceEvents || {})];
 for(const {at,resources} of events.sort((a,b)=>a.at-b.at)){
   run(prev,at);
   for(const k of Object.keys(resources)) p.resources[k]+=resources[k];
   prev=at;
 }
 run(prev,at);
 return Object.fromEntries(Object.entries(p.resources).map(([k,v])=>[k,Math.floor(v)]));
}

(async()=>{
 const baseline=Date.now;
 Date.now=()=>now;
 try {
  {
   const {uni,p}=setup(); planetFixture(p); uni.researches=tech;
   const raw=clone(p), expected=oracle(raw);
   const historical=api.calculateLiveResources({...raw,inbox:{}},1,{now,researches:tech}).resources;
   const before=api.calculateLiveResources({...raw,inbox:{}},1,{now:bookedAt,researches:tech}).resources;
   const after=api.calculateLiveResources(raw,1,{now:bookedAt,researches:tech}).resources;
   assert.equal(before.deuterium,718);
   assert.equal(after.deuterium,501);
   assert.equal(before.metal,after.metal,'production before booking remains intact');
   assert.equal(historical.deuterium,0);
   assert.ok(expected.metal<historical.metal,'only production after actual booking may change');
   assert.deepEqual(clone(api._effectivePlanetView(raw,1).resources),expected);
   store.set(home,clone(raw));
   api.restoreServices(uni,uni.planets,{serviceCheckpoint:checkpoint},now,{serverRecovery:true});
   await MP.syncPlayerState(uni,{force:true});
   assert.equal(store.get(home).inbox,undefined);
   assert.deepEqual(store.get(home).resources,expected);
   assert.deepEqual(clone(uni.planets[0].resources),expected);
   await MP.syncPlayerState(uni,{force:true});
   assert.deepEqual(store.get(home).resources,expected);
   console.log('PASS delayed human login: subtract 217 D at booking, not after ten hours of virtual production');
  }
  {
   const {p}=setup(); planetFixture(p);
   const canonical=api.calculateLiveResources(p,1,{now,researches:tech}).resources;
   // Same event from the SDK or JSON cloning. Timestamp submillisecond
   // precision is floored consistently with the authoritative millis.
   class Timestamp {
     constructor(ms) {
       this.seconds=Math.floor(ms/1000);this.nanoseconds=(ms%1000)*1000000+789;
     }
     toMillis() { return this.seconds*1000+this.nanoseconds/1000000; }
   }
   p.inbox.occupationEvents.dockId.at=new Timestamp(bookedAt);
   assert.deepEqual(clone(api.calculateLiveResources(p,1,{now,researches:tech}).resources),clone(canonical));
   assert.deepEqual(clone(api.calculateLiveResources(clone(p),1,{now,researches:tech}).resources),clone(canonical));
   console.log('PASS server Timestamp and cloned timestamp agree down to nonzero submillisecond input');
  }
  {
   const {uni,p}=setup(); planetFixture(p); uni.researches=tech;
   const raw=clone(p), unchanged=clone(raw);
   // A live model predates the new event. Never silently clear it at checkpoint.
   delete p.inbox;
   store.set(home,clone(raw));
   await assert.rejects(MP.syncPlayerState(uni,{force:true}),e=>e.code==='service-conflict');
   assert.deepEqual(store.get(home),unchanged);
   const injected=clone(raw);
   injected.inbox.occupationEvents.dockId.at=now+1000;
   assert.throws(()=>api._effectivePlanetView(injected,1),e=>e.code==='service-conflict');
   injected.inbox.occupationEvents.dockId.at=bookedAt;
   injected.inbox.occupationDebits.deuterium=200;
   assert.throws(()=>api._effectivePlanetView(injected,1),e=>e.code==='service-conflict');
   console.log('PASS stale local state and incomplete/unmatured receipt fail closed');
  }
  {
   const {uni,p}=setup(); planetFixture(p); uni.researches=tech;
   p.inbox.occupationEvents={
     later:{at:checkpoint+2*H,resources:resources({deuterium:-50})},
     earlier:p.inbox.occupationEvents.dockId
   };
   p.inbox.occupationDebits.deuterium=267;
   p.inbox.serviceEvents={service:{at:checkpoint+1.5*H,order:1,resources:{deuterium:50}}};
   p.inbox.resources={metal:7,crystal:0,deuterium:-217};
   const raw=clone(p), expected=oracle(raw);
   expected.metal+=7;
   store.set(home,clone(raw));
   api.restoreServices(uni,uni.planets,{serviceCheckpoint:checkpoint},now,{serverRecovery:true});
   await MP.syncPlayerState(uni,{force:true});
   assert.deepEqual(store.get(home).resources,expected);
   assert.equal(store.get(home).inbox,undefined);
   console.log('PASS out-of-order occupation receipts merge with timed economic services; ordinary inbox remains residual');
  }
  {
   const {enemy}=setup(); planetFixture(enemy); delete enemy.researches;
   const expected=oracle(enemy);
   let profileReads=0;
   const tx={get:async()=>{
     profileReads++;return {exists:true,data:()=>({researches:tech})};
   }};
   const room={collection:()=>({doc:()=>({})})};
   const view=await api.combatPlanet(tx,room,{data:()=>enemy},1,now);
   assert.equal(profileReads,1);
   assert.deepEqual(clone(view.resources),expected);
   console.log('PASS foreign transaction consolidates using the persisted owner technology');
  }
  for(const fixed of [true,false]){
   const {uni,enemy}=setup();const npc=planetFixture(enemy,{npc:true,staticNpc:fixed});npc.ownerUid=null;
   // An independent ordinary credit remains to be aggregated at consolidation.
   npc.resources.crystal=500;
   npc.inbox.resources.metal=1000;
   npc.inbox.fleet={lightFighter:3};
   store.set(target,clone(npc));
   const after=oracle(npc);after.metal+=1000;
   assert.deepEqual(clone(api._effectivePlanetView(npc,1).resources),after);
   await api.tradeWithOnlineBot(uni,npc.coords,'metal',300,'crystal');
   after.metal+=300;after.crystal-=Math.floor((300/3)*2*1.2);
   assert.deepEqual(store.get(target).resources,after);
   assert.deepEqual(store.get(target).inbox,{fleet:{lightFighter:3}});
   console.log('PASS '+(fixed?'static':'growing')+' BOT consolidation: preserve independent deltas and clear only consumed events');
  }
 } finally {Date.now=baseline;}
})().catch(err=>{console.error(err);process.exitCode=1;});
