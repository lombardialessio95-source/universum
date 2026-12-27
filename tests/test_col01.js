'use strict';
// Synthetic planet ownership, no accounts or real Firebase.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),vm=require('node:vm');
const game=require('./helpers/game');
const D=game.D, G=game.win.__UniversumGalaxyModules;
const source=path.join(__dirname,'test_fase3_online.js');
const model=new Module(source,module);
model.filename=source;model.paths=module.paths;
model._compile(fs.readFileSync(source,'utf8').split('\n(async()=>{')[0]+
  '\nmodule.exports={setup,store,bump,clone,docRef,win,MP,t,db,sandbox};',source);
const {setup,store,bump,clone,docRef,win,MP,t,sandbox}=model.exports;
win.UniversumOccupation=game.win.UniversumOccupation;
win.UniversumRaiders=game.win.UniversumRaiders;
const now=1_800_000_000_000, home={g:1,s:1,p:2};
const cargo={metal:37,crystal:19,deuterium:13};
const target=i=>({g:1,s:90+i,p:2});
const key=c=>[c.g,c.s,c.p].join('_');
function flight(id,at=0) {
  const dest=target(at);
  return {id,mission:'colonize',status:'outbound',resolved:false,attackerUid:'u1',attackerName:'Fixture',
    defenderUid:null,originCoords:home,originKey:key(home),targetCoords:dest,targetKey:key(dest),
    departureTime:now-2000,arrivalTime:now-1000,returnTime:now+1000,ships:{colonyShip:1},fleet:{colonyShip:1},cargo:{...cargo}};
}
function extend(u,n,level) {
  u.researches.astrophysics=level;
  for(let i=0;i<n;i++){
    const p=clone(u.planets[0]);
    Object.assign(p,{id:'existing'+i,coords:{g:1,s:10+i,p:2},moon:{name:'Luna fixture'}});
    u.planets.push(p);
  }
  return u;
}
function offline(n,level,allowed) {
  const u=extend(game.uni(1),n,level), snapshot=clone(u.planets);
  const f=flight('offline');
  const before=G.generateProceduralSlot;
  G.generateProceduralSlot=()=>({ownerType:'empty',fieldsMax:220,minTemp:0,maxTemp:40});
  try {
    G.handleMissionArrival(u,f,now);
    assert.deepEqual(clone(u.planets.slice(0,n+1)),snapshot,'existing worlds unchanged');
    assert.equal(u.researches.astrophysics,level);
    assert.equal(u.planets.length,n+1+Number(allowed));
    if(allowed){assert.equal(f.fleet.colonyShip,0); assert.equal(u.planets.at(-1).resources.metal,1037);}
    else {assert.equal(f.status,'returning');assert.equal(f.fleet.colonyShip,1);assert.deepEqual(clone(f.cargo),cargo);}
  } finally {G.generateProceduralSlot=before;}
}
function online(n,level) {
  const {uni}=setup();extend(uni,n,level);
  for(const p of uni.planets){store.set(t+'/planets/'+key(p.coords),clone(p));bump(t+'/planets/'+key(p.coords));}
  const profile=store.get(t+'/players/u1');
  Object.assign(profile,{researches:clone(uni.researches),planetCount:1}); // deliberately stale count
  bump(t+'/players/u1');
  win.UniversumUI.state.currentUniverse=uni;
  return {uni,profile};
}
async function addFlight(id,at=0) {
  const f=flight(id,at),k=t+'/fleets/'+id;
  store.set(k,clone(f));bump(k);
  return {key:k,f,doc:await docRef(k).get()};
}
async function run(n,level,allowed) {
  const {uni}=online(n,level);
  const old=clone(uni.planets), f=await addFlight('single');
  uni.fleetsInFlight=[clone(f.f)];
  win.__UniversumMPModules.getLiveFleetDocs=()=>[f.doc];
  await MP.resolveArrivedOnlineFleets('F3',1);
  assert.equal(!!store.get(t+'/planets/'+f.f.targetKey),allowed);
  assert.equal(store.get(f.key).status,allowed?'completed':'returning');
  assert.equal(store.get(f.key).ships.colonyShip,allowed?0:1);
  if(!allowed)assert.deepEqual(store.get(f.key).cargo,cargo);
  assert.deepEqual(clone(uni.planets.slice(0,n+1)),old);
  assert.equal(uni.researches.astrophysics,level);
  assert.equal(store.get(t+'/players/u1').researches.astrophysics,level);
  assert.equal(store.get(t+'/players/u1').serviceRevision,allowed?1:0);
}
(async()=>{
  const clock=Date.now;Date.now=()=>now;game.setTime(now);
  try {
    assert.deepEqual([0,1,2,7,9,29,30,31,33].map(D.colonyCapacity),[0,1,1,4,5,15,15,16,17]);
    for(const [n,lev,allow] of [[4,1,false],[4,7,false],[4,9,true],[15,29,false],[15,30,false],[15,31,true],[16,33,true]]){
      offline(n,lev,allow);await run(n,lev,allow);
      console.log('PASS COL01 offline / online actual owner count',n,lev,allow);
    }
    const u=extend(game.uni(1),4,9);
    u.planets[0].fleet={colonyShip:2};u.planets[0].fieldsMax=220;
    u.researches.astrophysics=7;
    const blocked=clone(u);
    assert.throws(()=>game.G.launchFleet(u,0,target(0),'colonize',{colonyShip:1},{}),/Limite colonie/);
    assert.deepEqual(clone(u),blocked);
    u.researches.astrophysics=9;
    const flight1=game.G.launchFleet(u,0,target(0),'colonize',{colonyShip:1},{});
    assert.equal(flight1.mission,'colonize');
    assert.throws(()=>game.G.launchFleet(u,0,target(1),'colonize',{colonyShip:1},{}),/in viaggio/);
    console.log('PASS offline preflight + reservation, no debits on refused launch');
    const on=online(4,7);on.uni.planets[0].fleet.colonyShip=1;store.get(t+'/planets/'+key(home)).fleet.colonyShip=1;
    const saved=clone([...store]);
    await assert.rejects(()=>MP.launchOnlineFleet(on.uni,0,target(0),'colonize',{colonyShip:1},{}),/Limite colonie/);
    assert.deepEqual(clone([...store]),saved);
    console.log('PASS online preflight actual owner count, no writes on refusal');
    // Two independent resolver closures, shared optimistic Firestore mock:
    // each sees a different due flight, both have initially one free colony.
    const {uni}=online(4,9);
    const a=await addFlight('a',0),b=await addFlight('b',1);
    uni.fleetsInFlight=[clone(a.f),clone(b.f)];
    const api=win.__UniversumMPModules,first=api.resolveArrivedOnlineFleets;
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../modules/online/combat-resolver.js'),'utf8'),sandbox);
    const second=api.resolveArrivedOnlineFleets;
    let call=0;api.getLiveFleetDocs=()=>[++call===1?a.doc:b.doc];
    await Promise.all([first('F3',1),second('F3',1)]);
    const all=[a,b];
    assert.equal(all.filter(f=>store.get(t+'/planets/'+f.f.targetKey)).length,1);
    assert.equal(all.filter(f=>store.get(f.key).status==='returning').length,1);
    assert.equal(store.get(t+'/players/u1').planetCount,6);
    assert.equal(store.get(t+'/players/u1').serviceRevision,1);
    const terminal=clone([...store]);
    call=0;await Promise.all([first('F3',1),second('F3',1)]);
    assert.deepEqual(clone([...store]),terminal);
    console.log('PASS concurrent distinct online missions: one colony, one return, no replay');
  } finally {Date.now=clock;}
})().catch(e=>{console.error(e);process.exitCode=1;});
