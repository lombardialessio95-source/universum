'use strict';
// D26-I01 — test mirati sulla creazione di nuove colonie e correzioni D07/D25.
// Esecuzione: node tests/test_d26_colony_buildings.js
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const copy=o=>JSON.parse(JSON.stringify(o));
const coords={g:1,s:2,p:7};
const cargoCases=[{metal:0,crystal:0,deuterium:0},{metal:135,crystal:46,deuterium:29}];
let checks=0;
function eq(actual,expected,label){assert.deepStrictEqual(copy(actual),copy(expected),label);checks++;}
function yes(cond,label){assert.ok(cond,label);checks++;}

const galaxy={coordKey:(g,s,p)=>[g,s,p].join(':'),generateProceduralSlot:()=>({
  type:'empty',ownerType:'empty',minTemp:5,maxTemp:45,fieldsMax:200
})};
vm.runInNewContext(read('modules/galaxy/fleet-arrivals.js'),
  {window:{UniversumData:require('./helpers/game').D,__UniversumGalaxyModules:galaxy,UniversumOccupation:require('./helpers/game').win.UniversumOccupation},Date,console,Math});
function runOffline(cargo){
  const u={emperor:'Alice',researches:{astrophysics:1},planets:[{id:'home'}],galaxyDeltas:{},messages:[]};
  const fleet={mission:'colonize',targetCoords:copy(coords),fleet:{colonyShip:1},
    cargo:copy(cargo),status:'outbound'};
  galaxy.handleMissionArrival(u,fleet,Date.now());
  eq(u.planets.length,2,'offline: creazione della colonia');
  eq(fleet.cargo,{metal:0,crystal:0,deuterium:0},'offline: carico trasferito una sola volta');
  return u.planets[1];
}

const store=new Map();
const key=c=>[c.g,c.s,c.p].join('_');
let msgCounter=0;
class Ref {
  constructor(p){this.key=p;this.id=p.split('/').pop();}
  collection(name){return new Collection(this.key+'/'+name);}
  async get(){const value=store.get(this.key);return {exists:value!==undefined,id:this.id,ref:this,
    data:()=>value===undefined?null:copy(value)};}
}
class Collection {
  constructor(p){this.key=p;}
  doc(id){return new Ref(this.key+'/'+(id||'msg_'+(++msgCounter)));}
  where(field,op,value){return {get:async()=>({docs:await Promise.all([...store.keys()].filter(k=>k.startsWith(this.key+'/')&&store.get(k)[field]===value).map(k=>new Ref(k).get()))})};}
}
const db={
  collection:name=>new Collection(name),
  async runTransaction(work){
    // Mock sincrono: niente garanzie di concorrenza Firebase.
    return work({
      get:ref=>ref.get(),
      set:(ref,value)=>store.set(ref.key,copy(value)),
      update:(ref,values)=>store.set(ref.key,{...store.get(ref.key),...copy(values)})
    });
  }
};
const G={
  coordsToKey:key,
  getAuth:()=>({currentUser:{uid:'alice'}}),
  getDB:()=>db,
  processEmbargoFleets:async()=>{},
  _fleetDueTime:f=>f.status==='returning'?f.returnTime:f.arrivalTime,
  normalizeOnlineFleet:(f,id)=>({...copy(f),id}),
  _snapshotForDiff:p=>p?copy(p):null,
  _effectivePlanetView:p=>p,
  combatPlanet:async(tx,uniRef,snap)=>snap.data(),
  _mpNotifyError:(context,err)=>{throw Error(context+': '+err.message)},
  forceCleanupOnlineFleet:async()=>{throw Error('cleanup imprevisto')},
  _resolveCreditRef:async()=>null,
  _inboxCredit:()=>{throw Error('accredito imprevisto')}
};
const variables={SERVER_LIMIT:3,SERVER_LIMIT_MESSAGE:'max',
  _leaderboardCache:new Map(),_playersCache:new Map(),_privateCleanupDone:new Set(),
  _systemCache:new Map(),FLEET_SCHEMA_VERSION:3};
const win={UniversumData:require('./helpers/game').D,__UniversumGalaxyModules:require("./helpers/game").win.__UniversumGalaxyModules,__UniversumMPModules:G,__UniversumMPVariables:variables,
  fbAuth:{currentUser:{uid:'alice'}},UniversumEngine:null};
vm.runInNewContext(read('modules/online/universes.js'),{window:win,console,Date,Math});
vm.runInNewContext(read('modules/online/combat-resolver.js'),{window:win,console,Date,Math});
const starter=G.createStarterPlanetDoc('u',coords,'alice','Alice','originale',false);
eq(starter.resources,{metal:1500,crystal:1000,deuterium:300},
  'helper condiviso: risorse originarie invariate (D07/pianeti generici)');
const starterBuildings=copy(starter.buildings);
const npc=G.createStarterPlanetDoc('u',coords,'npc','NPC','Avamposto',true);
eq(npc.resources,{metal:50000,crystal:35000,deuterium:15000},
  'helper NPC: risorse invariate');

const rootPath='online_universes/d25';
let seq=0;
G.getLiveFleetDocs=uniId=>[...store.keys()].filter(k=>k.startsWith(rootPath+'/fleets/'))
  .map(k=>{const ref=new Ref(k);return {id:ref.id,ref,data:()=>copy(store.get(k))};});

async function resolveOnline(cargo,{preexisting=false,extraShips=false}={}){
  const id='fleet_'+(++seq),planetRef=rootPath+'/planets/'+key(coords);
  store.set(rootPath+'/players/alice',{serviceRevision:0,researches:{astrophysics:1}});
  store.set(rootPath+'/planets/1_1_6',{id:'planet_home',ownerUid:'alice'});
  const old=preexisting?{
    ...G.createStarterPlanetDoc('d25',coords,'alice','Alice','Colonia storica',false),
    resources:{metal:87234,crystal:45012,deuterium:9311},
    buildings:{metalMine:12,crystalMine:10,solarPlant:13}
  }:null;
  if(old)store.set(planetRef,copy(old));else store.delete(planetRef);
  const fleet={id,attackerUid:'alice',attackerName:'Alice',originPlanetId:'planet_home',
    originCoords:{g:1,s:1,p:6},targetCoords:copy(coords),targetKey:key(coords),
    mission:'colonize',status:'outbound',resolved:false,arrivalTime:Date.now()-1000,
    returnTime:Date.now()+90000,ships:{colonyShip:1,...(extraShips?{lightFighter:3}:{})},
    cargo:copy(cargo)};
  store.set(rootPath+'/fleets/'+id,copy(fleet));
  await G.resolveArrivedOnlineFleets('d25',1);
  const after=store.get(planetRef),resolvedFleet=store.get(rootPath+'/fleets/'+id);
  return {after,old,resolvedFleet};
}
async function main(){
  const initialOffline=runOffline({metal:0,crystal:0,deuterium:0});
  const expectedBuildings=copy(initialOffline.buildings);
  eq(Object.keys(expectedBuildings).length,14,
    'offline: la nuova colonia ha 14 edifici iniziali');
  yes(Object.values(expectedBuildings).every(lv=>lv===0),
    'offline: tutti i livelli edifici iniziali sono 0');

  const emptyOnline=await resolveOnline({metal:0,crystal:0,deuterium:0});
  eq(emptyOnline.after.buildings,expectedBuildings,
    'nuova colonia online: 14 edifici identici a offline');
  eq(emptyOnline.after.resources,initialOffline.resources,
    'D25 conservata: risorse base online/offline identiche');
  eq(emptyOnline.resolvedFleet.status,'completed',
    'nave colonizzatrice consumata senza modifiche alla missione');

  const carried={metal:89,crystal:73,deuterium:41};
  const carriedOffline=runOffline(carried);
  const carriedOnline=await resolveOnline(carried,{extraShips:true});
  eq(carriedOnline.after.buildings,carriedOffline.buildings,
    'colonia con scorta: edifici sempre identici a offline');
  eq(carriedOnline.after.resources,carriedOffline.resources,
    'D25: risorse trasportate conservate con scorta');
  eq(carriedOnline.resolvedFleet.cargo,{metal:0,crystal:0,deuterium:0},
    'carico consegnato una sola volta');
  eq(carriedOnline.resolvedFleet.status,'returning',
    'navi di scorta ancora in rientro');
  eq(starter.buildings,starterBuildings,
    'helper condiviso: edifici iniziali generici ancora invariati');
  eq(npc.buildings,{metalMine:8,crystalMine:7,deuteriumSynth:5,
    solarPlant:9,roboticsFactory:3,shipyard:3},
    'helper NPC: edifici ancora invariati');

  const existing=await resolveOnline({metal:89,crystal:73,deuterium:41},
    {preexisting:true});
  eq(existing.after,existing.old,
    'colonia preesistente: edifici e risorse identici ai dati originali');
  eq(existing.resolvedFleet.cargo,carried,
    'colonia occupata: carico della flotta non perso');
  eq(existing.resolvedFleet.status,'returning',
    'colonia occupata: rientro missione invariato');

  const homeSource=read('modules/online/universes.js');
  const homeMatch=homeSource.match(/homePlanet\.buildings\s*=\s*\{([\s\S]*?)\}\s*;/);
  yes(homeMatch,'D07: blocco edifici pianeta madre ancora presente');
  const homeBuildings=vm.runInNewContext('({'+homeMatch[1]+'})');
  eq(homeBuildings,expectedBuildings,
    'D07 conservata: nuovo pianeta madre ha i 14 edifici livello 0');
  console.log('D26-I01 PASS: '+checks+
    ' controlli mirati, D07/D25 preservate, colonie preesistenti (Firestore simulato).');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
