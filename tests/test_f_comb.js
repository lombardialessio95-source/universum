'use strict';
const assert = require('node:assert/strict');
const {G,D,win,uni,plain,now,setTime} = require('./helpers/game');
const api=win.__UniversumGalaxyModules;
const epoch=now();
const zero=()=>({metal:0,crystal:0,deuterium:0});
const eq=(a,b,msg)=>assert.deepEqual(plain(a),plain(b),msg);
function test(name,fn){fn();console.log('PASS',name);}
// Oracle uses integer arithmetic independently of the battle engine.
function expectedDebris(initialA,initialD,res){
  const totals={metal:0n,crystal:0n};
  for(const [initial,survivors] of [[initialA,res.attackerSurvivors],[initialD,res.defenderFleetSurvivors]]){
    for(const [id,n] of Object.entries(initial)){
      const spec=D.SHIPS[id];if(!spec)continue;
      for(const k of Object.keys(totals))totals[k]+=BigInt(spec.cost[k])*BigInt(n-(survivors[id]||0));
    }
  }
  return Object.fromEntries(Object.entries(totals).map(([k,n])=>[k,Number(n*3n/10n)]));
}
function expectedCollection(ships,cargo,debris){
  const cap=Object.entries(ships).reduce((n,[id,q])=>n+BigInt(D.SHIPS[id]?.cargo||0)*BigInt(q),0n);
  const loaded=Object.values(cargo).reduce((n,q)=>n+BigInt(q),0n);
  const free=cap>loaded?cap-loaded:0n;
  const min=(a,b)=>a<b?a:b;
  let m=min(BigInt(debris.metal),free*3n/5n);
  const c=min(BigInt(debris.crystal),free-m);
  m+=min(BigInt(debris.metal)-m,free-m-c);
  return {metal:Number(m),crystal:Number(c)};
}
function offlineFixture(ships,load,debris,gal=false){
  setTime(epoch);const u=uni(1);u.botMode='passive';
  const p=u.planets[0];p.fleet=plain(ships);const target={g:1,s:3,p:2},key=api.coordKey(target.g,target.s,target.p);
  u.galaxyDeltas[key]={debris:plain(debris),sentinel:'retained'};
  let opts={fuelPercent:50},source=p;
  if(gal){source={id:'g-comb',coords:{g:1,s:4,p:2},orbitingFleet:plain(ships),resources:plain(p.resources),mothershipHangars:[]};u.galattiche=[source];opts={...opts,originType:'galattica',originGalatticaId:source.id};}
  const f=G.launchFleet(u,0,target,'recycle',ships,load,opts);
  return {u,f,key,source,p};
}
function withRandom(random,fn){const old=Math.random;Math.random=random;try{return fn();}finally{Math.random=old;}}
function battle(defenses,random){return G.resolveCombat({deathStar:1},{weaponsTech:100}, {fleet:{},defenses,tech:{},resources:zero(),buildings:{}},{random});}
const mode=process.argv[2]||'all';
if(mode==='red-repair'||mode==='all')test('repair: one destroyed defense has a real 70% chance; strict threshold',()=>{
  const yes=battle({rocketLauncher:1},()=>.699999),no=battle({rocketLauncher:1},()=>.7);
  assert.equal(yes.defenderLosses.rocketLauncher,1);assert.equal(no.defenderLosses.rocketLauncher,1);
  eq(yes.repairedDefenses,{rocketLauncher:1});eq(no.repairedDefenses,{});
  eq(yes.debris,{metal:0,crystal:0});eq(no.debris,yes.debris);
});
if(mode==='red-recycle'||mode==='all')test('recycle: metal-only field fills entire free capacity',()=>{
  const t=offlineFixture({recycler:1},zero(),{metal:100000,crystal:0});
  setTime(t.f.arrivalTime);G.processFleetsAndBots(t.u,now());
  assert.equal(t.f.cargo.metal,D.SHIPS.recycler.cargo);assert.equal(t.u.galaxyDeltas[t.key].debris.metal,100000-D.SHIPS.recycler.cargo);
});
if(mode==='red-raid'||mode==='all')test('offline BOT raid: reported ship debris is stored once at colony coordinates',()=>{
  setTime(epoch);const u=uni(1),p=u.planets[0];u.botMode='hostile';u.nextBotRaidAt=epoch+1000000;
  p.fleet={lightFighter:1};p.defenses={};const key=api.coordKey(p.coords.g,p.coords.s,p.coords.p);
  u.galaxyDeltas[key]={debris:{metal:19,crystal:7},sentinel:'keep'};
  u.incomingAttacks=[{fleet:{deathStar:1},tech:{weaponsTech:100},arrivalTime:epoch,targetPlanetId:p.id,attackerName:'Fixture'}];
  const ref=G.resolveCombat({deathStar:1},{weaponsTech:100},{fleet:p.fleet,defenses:p.defenses,tech:u.researches,resources:p.resources,buildings:p.buildings,moon:null},{random:()=>.9});
  assert(ref.defenderLosses.lightFighter===1);eq(ref.debris,{metal:900,crystal:300});
  withRandom(()=>.9,()=>G.processFleetsAndBots(u,epoch));
  eq(u.galaxyDeltas[key],{debris:{metal:919,crystal:307},sentinel:'keep'});
  eq(G.generateProceduralSlot(u,p.coords.g,p.coords.s,p.coords.p).debris,{metal:919,crystal:307});
  withRandom(()=>.9,()=>G.processFleetsAndBots(u,epoch));eq(u.galaxyDeltas[key].debris,{metal:919,crystal:307});
});
if(mode!=='all')process.exit(0);
let count=0;
// Use real engine for both sides, across all catalog ship classes with controlled RNG.
for(const id of Object.keys(D.SHIPS))for(const n of [1,2,7])for(const direction of [0,1]){
  const a=direction?{[id]:n}:{deathStar:1},d=direction?{deathStar:1}:{[id]:n};
  const r=G.resolveCombat(a,direction?{}:{weaponsTech:100},{fleet:d,defenses:{},tech:direction?{weaponsTech:100}:{},resources:zero()},{random:()=>.9});
  eq(r.debris,expectedDebris(a,d,r),`ship debris ${id} ${n} ${direction}`);count++;
}
console.log('PASS ship debris catalog oracle',count);
let cases=0;
for(const n of [0,1,2,3,7,10,50,100])for(const roll of [0,.2,.699999,.7,.99999]){
  // Direct helper exercises exact loss quantities independently of battle draws.
  const recovered=api.repairDestroyedDefenses(n,()=>roll);
  assert.equal(recovered,roll<.7?n:0);cases++;
}
let total=0;let seed=12345678;
const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
for(let i=0;i<1000;i++)total+=api.repairDestroyedDefenses(100,rng);
assert(Math.abs(total/100000-.7)<.005);
console.log('PASS repair oracle',cases,'100000 draws',total);
const traps=battle({spaceTrap:1},()=>.1);assert.equal(traps.defenderLosses.spaceTrap,1);assert.equal(traps.repairedDefenses.spaceTrap,undefined);
console.log('PASS traps consumed, no repair or defense debris');
let matrix=0;
for(const ships of [{recycler:1},{recycler:3,smallCargo:2},{recycler:1,mothership:1},{hephaestusForge:1},{}]){
  const capacity=Object.entries(ships).reduce((n,[id,q])=>n+(D.SHIPS[id]?.cargo||0)*q,0);
  for(const used of [0,1,Math.max(0,capacity-1),capacity,capacity+1]){
    const cargo={metal:Math.floor(used/3),crystal:Math.floor(used/3),deuterium:used-2*Math.floor(used/3)};
    for(const m of [0,1,2,100,10000,1000000])for(const c of [0,1,3,2000,20000,1000000]){
      const debris={metal:m,crystal:c};const before=plain({ships,cargo,debris});
      const out=api.collectDebris(ships,cargo,debris),ref=expectedCollection(ships,cargo,debris);
      eq(out.collected,ref);eq(out.remaining,{metal:m-ref.metal,crystal:c-ref.crystal});
      assert.equal(ref.metal+ref.crystal,Math.min(Math.max(0,capacity-used),m+c));
      eq({ships,cargo,debris},before);matrix++;
    }
  }
}
console.log('PASS collection matrix and conservation',matrix);
{
  const ships={recycler:Math.floor(Number.MAX_SAFE_INTEGER/D.SHIPS.recycler.cargo)},cargo={metal:1,crystal:0,deuterium:0},field={metal:Number.MAX_SAFE_INTEGER,crystal:0};
  const r=api.collectDebris(ships,cargo,field);eq(r.collected,expectedCollection(ships,cargo,field));assert.equal(r.remaining.metal+r.collected.metal,field.metal);
  eq(api.collectDebris({recycler:1},{metal:19998.5},{metal:1.75,crystal:1.25}),{collected:{metal:0,crystal:1},remaining:{metal:1.75,crystal:.25}});
  for(const field of [{metal:-1},{crystal:Infinity},{metal:Number.MAX_SAFE_INTEGER+1}])assert.throws(()=>api.collectDebris({recycler:1},{},field),/non rappresentabile/);
  assert.throws(()=>api.repairDestroyedDefenses(Infinity),/non rappresentabili/);
  let rolls=[.1,.7,.69,.8];assert.equal(api.repairDestroyedDefenses(4,()=>rolls.shift()),2);
  console.log('PASS seven boundary and controlled-sequence cases');
}

let cycles=0;
for(const gal of [false,true])for(const [m,c] of [[100000,0],[0,100000],[100000,1000],[1000,100000],[33,77],[0,0]]){
  const ships={recycler:1,smallCargo:2},cargo={metal:100,crystal:200,deuterium:300},debris={metal:m,crystal:c};
  const t=offlineFixture(ships,cargo,debris,gal),returnAt=t.f.returnTime,arriveAt=t.f.arrivalTime;
  const resourceAfterLaunch=plain(t.source.resources),ref=expectedCollection(ships,cargo,debris);
  setTime(arriveAt);G.processFleetsAndBots(t.u,now());assert.equal(t.f.status,'returning');assert.equal(t.f.returnTime,returnAt);
  eq(t.f.cargo,{metal:cargo.metal+ref.metal,crystal:cargo.crystal+ref.crystal,deuterium:cargo.deuterium});
  eq(t.u.galaxyDeltas[t.key],{debris:{metal:m-ref.metal,crystal:c-ref.crystal},sentinel:'retained'});
  const mid=plain(t.u);G.processFleetsAndBots(t.u,now());eq(t.u,mid,'no repeated harvest');
  setTime(returnAt);G.processFleetsAndBots(t.u,now());assert.equal(t.u.fleetsInFlight.length,0);
  eq(gal?t.source.orbitingFleet:t.source.fleet,ships);
  eq(t.source.resources,{metal:resourceAfterLaunch.metal+t.f.cargo.metal,crystal:resourceAfterLaunch.crystal+t.f.cargo.crystal,deuterium:resourceAfterLaunch.deuterium+t.f.cargo.deuterium});
  const end=plain(t.u);G.processFleetsAndBots(t.u,now());eq(t.u,end);cycles++;
}
console.log('PASS offline planetary/Galattica cycles',cycles);
setTime(epoch);

// Riusa il backend in memoria versionato di F3. Nessun SDK/Rules emulator.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const harness=fs.readFileSync(path.join(__dirname,'test_fase3_online.js'),'utf8');
const marker='(async()=>{\n const {uni,p}=setup();';
assert(harness.includes(marker));
const conflictMarker='if (conflict) continue;';
assert(harness.includes(conflictMarker));
const bootstrap='let fcombConflicts=0;\n'+harness.slice(0,harness.indexOf(marker)).replace(conflictMarker,'if (conflict) { fcombConflicts++; continue; }');
const online=String.raw`
const api=win.__UniversumMPModules;
const origin=t+'/planets/1_1_2',target=t+'/planets/1_3_2';
const zero=()=>({metal:0,crystal:0,deuterium:0});
const eq=(a,b,msg)=>assert.deepStrictEqual(clone(a),clone(b),msg);
function oracle(ships,cargo,debris){
  const cap=Object.entries(ships).reduce((n,[id,q])=>n+BigInt(game.D.SHIPS[id]?.cargo||0)*BigInt(q),0n);
  const loaded=Object.values(cargo).reduce((n,q)=>n+BigInt(q),0n),free=cap>loaded?cap-loaded:0n;
  const min=(a,b)=>a<b?a:b;let m=min(BigInt(debris.metal),free*3n/5n);
  const c=min(BigInt(debris.crystal),free-m);m+=min(BigInt(debris.metal)-m,free-m-c);
  return {metal:Number(m),crystal:Number(c)};
}
function fixture(ships,field){
  const {uni,p,enemy}=setup();game.setTime(Date.now());p.fleet=clone(ships);p.mothershipHangars=[];
  store.set(origin,clone(p));enemy.debris=clone(field);store.set(target,clone(enemy));
  win.UniversumUI.state.currentUniverse=uni;
  api.getLiveFleetDocs=()=>[...store.keys()].filter(k=>k.startsWith(t+'/fleets/')).map(k=>({id:k.split('/').pop(),ref:docRef(k),data:()=>clone(store.get(k))}));
  api.processEmbargoFleets=async()=>{};
  api._mpNotifyError=(_,e)=>{throw e;};
  return {uni,p,enemy};
}
function seed(uni,id,ships,cargo,opts={}){
  const time=Date.now();const f={id,mission:'recycle',status:'outbound',resolved:false,attackerUid:'u1',defenderUid:'u2',attackerName:'Alice',
    originPlanetId:uni.planets[0].id,originCoords:{g:1,s:1,p:2},targetCoords:{g:1,s:3,p:2},originKey:'1_1_2',targetKey:'1_3_2',
    ships:clone(ships),fleet:clone(ships),cargo:clone(cargo),carrierHangars:[],attackerTech:{},departureTime:time-20000,arrivalTime:time-1000,returnTime:time+60000,...opts};
  const ref=docRef(t+'/fleets/'+id);store.set(ref.path,clone(f));bump(ref.path);uni.fleetsInFlight.push(clone(f));return {f,ref};
}
const resolve=()=>MP.resolveArrivedOnlineFleets('F3',1);
async function draw(roll,fn){const orig=Math.random;Math.random=()=>roll;try{return await fn();}finally{Math.random=orig;}}
function secondClient(ids){
  const window={fbAuth:{currentUser:{uid:'u1',displayName:'Alice'}},fbDB:db,UniversumData:game.D,UniversumGalaxy:game.G,
    __UniversumGalaxyModules:game.win.__UniversumGalaxyModules,UniversumEngine:game.E,UniversumServices:game.win.UniversumServices,
    __UniversumEngineModules:game.win.__UniversumEngineModules,UniversumMissionsCore:game.win.UniversumMissionsCore,
    UniversumHangars:H,UniversumUI:{state:{}},localStorage:{getItem(){return null},setItem(){},removeItem(){}}};
  const box={...sandbox,window};vm.createContext(box);
  for(const name of modulesOnline)vm.runInContext(fs.readFileSync(path.join(base,'modules','online',name),'utf8'),box,{filename:name});
  const mod=window.__UniversumMPModules;mod.getLiveFleetDocs=()=>ids.map(id=>({id,ref:docRef(t+'/fleets/'+id),data:()=>clone(store.get(t+'/fleets/'+id))}));
  mod.processEmbargoFleets=async()=>{};mod._mpNotifyError=(_,e)=>{throw e;};return mod;
}
(async()=>{
 let groups=0;
 for(const field of [{metal:100000,crystal:0},{metal:0,crystal:100000},{metal:100000,crystal:1000},{metal:1000,crystal:100000},{metal:19,crystal:23},{metal:0,crystal:0}]){
  for(const load of [zero(),{metal:100,crystal:200,deuterium:300},{metal:29999,crystal:0,deuterium:0},{metal:31000,crystal:0,deuterium:0}]){
   const ships={recycler:1,smallCargo:2};const {uni}=fixture({},field);const {f,ref}=seed(uni,'collect',ships,load);
   const expected=oracle(ships,load,field);await resolve();const after=clone(store.get(ref.path));
   assert.equal(after.status,'returning');eq(after.ships,ships);eq(after.cargo,{metal:load.metal+expected.metal,crystal:load.crystal+expected.crystal,deuterium:load.deuterium});
   eq(store.get(target).debris,{metal:field.metal-expected.metal,crystal:field.crystal-expected.crystal});
   eq(uni.fleetsInFlight[0].cargo,after.cargo);
   const snap=clone(store.get(target));await resolve();eq(store.get(ref.path),after);eq(store.get(target),snap);
   // Existing return transaction, not a second harvest.
   await ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1});await resolve();
   assert.equal(store.get(ref.path).resolved,true);const home=clone(store.get(origin));eq(home.inbox.fleet,ships);eq({...zero(),...home.inbox.resources},after.cargo);
   await resolve();eq(store.get(origin),home);eq(store.get(target),snap);groups++;
  }
 }
 console.log('PASS mock online seeded recycle/return/replay cases',groups);
 // Actual launch and settlement (planet and Galattica), including the launch fuel debit.
 for(const gal of [false,true]){
  const ships={recycler:1,smallCargo:2},load={metal:100,crystal:200,deuterium:300},field={metal:100000,crystal:1};
  const {uni,p}=fixture(gal?{}:ships,field);const initial=clone(p.resources);let f,source;
  if(gal){source={id:'g-comb',name:'Galattica',coords:{g:1,s:5,p:1},resources:clone(initial),orbitingFleet:clone(ships),mothershipHangars:[]};uni.galattiche=[source];
   f=await api.launchGalattica(uni,source.id,{g:1,s:3,p:2},'recycle',ships,load,{fuelPercent:50});
  }else{source=p;f=await MP.launchOnlineFleet(uni,0,{g:1,s:3,p:2},'recycle',ships,load,{fuelPercent:50});}
  const ref=docRef(t+'/fleets/'+f.id),gpath=t+'/galattiche/u1~g-comb';
  const readSource=()=>gal?store.get(gpath).state:store.get(origin);
  const afterLaunch=clone(readSource());const spent=initial.deuterium-afterLaunch.resources.deuterium;
  assert(spent>load.deuterium);assert.equal(initial.metal-afterLaunch.resources.metal,load.metal);assert.equal(initial.crystal-afterLaunch.resources.crystal,load.crystal);
  eq(store.get(ref.path).cargo,load);const pre=store.get(ref.path),leg=pre.returnTime-pre.arrivalTime;
  await ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1+leg});await resolve();
  const after=clone(store.get(ref.path)),expected=oracle(ships,load,field);
  eq(after.cargo,{metal:load.metal+expected.metal,crystal:load.crystal+expected.crystal,deuterium:load.deuterium});
  eq(store.get(target).debris,{metal:field.metal-expected.metal,crystal:field.crystal-expected.crystal});
  await ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1});await resolve();assert.equal(store.get(ref.path).resolved,true);
  if(gal){const result=readSource();eq(result.orbitingFleet,ships);eq(result.resources,{metal:initial.metal+expected.metal,crystal:initial.crystal+expected.crystal,deuterium:initial.deuterium-(spent-load.deuterium)});}
  else{const result=readSource();eq(result.inbox.fleet,ships);eq({...zero(),...result.inbox.resources},after.cargo);}
  const final=clone(readSource());await resolve();eq(readSource(),final);console.log('PASS actual mock launch/return',gal?'Galattica':'planet',spent-load.deuterium);groups++;
 }
 // Two independent resolver instances on the same versioned backend; same field and overlapping reads.
 {
  const field={metal:31000,crystal:0},{uni}=fixture({},field),ships={recycler:1};
  const a=seed(uni,'race-a',ships,zero()),b=seed(uni,'race-b',ships,zero());
  api.getLiveFleetDocs=()=>[{id:a.f.id,ref:a.ref,data:()=>clone(store.get(a.ref.path))}];
  const second=secondClient([b.f.id]);const conflicts=fcombConflicts;
  await Promise.all([resolve(),second.resolveArrivedOnlineFleets('F3',1)]);
  const take=[a,b].map(x=>store.get(x.ref.path));assert(take.every(f=>f.status==='returning'));
  eq(take.map(f=>f.cargo.metal).sort((a,b)=>a-b),[11000,20000]);eq(store.get(target).debris,{metal:0,crystal:0});
  assert(fcombConflicts>conflicts,'expected competing transaction retry');
  const snapshot=clone([...store]);await Promise.all([resolve(),second.resolveArrivedOnlineFleets('F3',1)]);eq([...store],snapshot);
  console.log('PASS two independent mock resolvers, conflicting target reads retried',fcombConflicts-conflicts);groups++;
 }
 // Same battle engine on the real online consumer. Defender raw losses remain distinct from repaired units.
 for(const roll of [.699999,.7]){
  const {uni,enemy}=fixture({},{metal:19,crystal:7});enemy.defenses={rocketLauncher:1};enemy.fleet={};store.set(target,clone(enemy));
  const {ref}=seed(uni,'attack',{deathStar:1},zero(),{mission:'attack',attackerTech:{weaponsTech:100}});
  await draw(roll,resolve);assert.equal(store.get(ref.path).status,'returning');
  const effective=api._effectivePlanetView(store.get(target),1);
  assert.equal(effective.defenses.rocketLauncher||0,roll<.7?1:0);
  eq(store.get(target).debris,{metal:19,crystal:7});
  const snapshot=clone([...store]);await resolve();eq([...store],snapshot);groups++;
 }
 // Ordinary online NPC raid parity, with attacker losses excluded by the fixture.
 {
  const {uni,p}=fixture({lightFighter:1},{metal:0,crystal:0});p.debris={metal:19,crystal:7};store.set(origin,clone(p));
  const {ref}=seed(uni,'raid',{deathStar:1},zero(),{mission:'attack',attackerUid:'npc_raid_fixture',defenderUid:'u1',targetCoords:{g:1,s:1,p:2},targetKey:'1_1_2',originCoords:{g:1,s:3,p:2},originKey:'1_3_2',attackerTech:{weaponsTech:100}});
  await draw(.9,resolve);assert.equal(store.get(ref.path).resolved,true);eq(store.get(origin).debris,{metal:919,crystal:307});
  const snapshot=clone([...store]);await resolve();eq([...store],snapshot);groups++;
 }
 console.log('PASS online F-COMB groups',groups);
})().catch(e=>{console.error('F-COMB ONLINE FAIL',e.stack);process.exit(1);});
`;
const m=new Module(path.join(__dirname,'fcomb-online-harness.js'),module);m.filename=path.join(__dirname,'fcomb-online-harness.js');m.paths=module.paths;m._compile(bootstrap+online,m.filename);
