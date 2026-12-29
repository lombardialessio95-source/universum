'use strict';
const assert=require('node:assert/strict');
const {G,win,uni,plain,setTime,now}=require('./helpers/game');
const L=win.__UniversumGalaxyModules;
const fresh=()=>Object.assign(uni(1),{botMode:'passive'});
const next=(u,t)=>{setTime(t);G.processFleetsAndBots(u,t)};
const load={metal:100,crystal:25,deuterium:3};
const at=(u,s,p)=>G.generateProceduralSlot(u,1,s,p);
const zero={metal:0,crystal:0,deuterium:0};
const origin=fresh(),dest=at(origin,2,1).coords;
for(const enhanced of [false,true]){
 const u=fresh(),p=u.planets[0];p.fleet={smallCargo:2,espionageProbe:2};
 const launch=enhanced?win.UniversumSiege.launchEnhancedFleet:G.launchFleet;
 const before=plain(u);
 assert.throws(()=>launch(u,0,dest,'spy',{smallCargo:1},load),/Sonda Spia/);
 assert.deepEqual(plain(u),before);
 const valid=launch(u,0,dest,'spy',{smallCargo:1,espionageProbe:1},zero);
 assert.equal(valid.ships.espionageProbe,1);
}
for(const channel of ['direct','enhanced','galattica','legacy']){
 const u=fresh(),p=u.planets[0],gal=channel==='galattica';
 p.fleet={smallCargo:1};
 u.galaxyDeltas['1:2:1']={fleetOverride:{},defensesOverride:{plasmaTurret:50}};
 const source=gal?{coords:{g:1,s:1,p:4},id:'G',orbitingFleet:{smallCargo:1},resources:plain(p.resources)}:p;
 if(gal)u.galattiche.push(source);
 const launch=channel==='enhanced'?win.UniversumSiege.launchEnhancedFleet:G.launchFleet;
 const f=launch(u,0,dest,'attack',{smallCargo:1},load,gal?{originType:'galattica',originGalatticaId:'G'}:{});
 if(channel==='legacy')delete f.attackReturnVersion;
 const before=plain(source.resources);
 next(u,f.arrivalTime);
 assert.deepEqual(plain(f.ships),{});
 if(channel==='legacy'){assert.equal(f.status,'returning');assert.deepEqual(plain(f.cargo),load);continue;}
 assert.equal(f.status,'completed');assert.deepEqual(plain(f.cargo),zero);
 assert.equal(u.fleetsInFlight.length,0);
 assert(u.galaxyDeltas['1:2:1'].debris.metal>0);
 next(u,f.returnTime);next(u,f.returnTime);
 assert.deepEqual(plain(source.resources),before);
}
const signature=b=>plain([b.tech,b.buildings,b.moon,b.name]);
let attacks=0,interceptions=0,legacyChecks=0;
for(const mission of ['attack','spy']){
 const u=fresh();
 for(let s=2;s<=(mission==='spy'?40:12);s++)for(let p=1;p<=15;p++){
   const before=at(u,s,p);
   if(before.ownerType!=='bot'||(mission==='spy'&&before.powerMult<7))continue;
   const ships=mission==='spy'?{espionageProbe:2}:{smallCargo:1};
   u.planets[0].fleet=plain(ships);
   const f=G.launchFleet(u,0,before.coords,mission,ships,zero);
   const rng=Math.random;
   try{Math.random=mission==='spy'?()=>0:L.spyBattleRandom(224*s+p);next(u,f.arrivalTime);}
   finally{Math.random=rng;}
   assert.deepEqual(signature(at(u,s,p)),signature(before));
   assert.deepEqual(signature(at(plain(u),s,p)),signature(before));
   if(mission==='spy'){
     assert(u.galaxyDeltas[before.key].fleetOverride);
     assert.equal(u.spyReports[0].hasMoon,!!before.moon);interceptions++;
   } else attacks++;
   next(u,f.returnTime);
 }
}
for(let mask=0;mask<8;mask++){
 const u=fresh();
 for(let s=2;s<=10;s++)for(let p=1;p<=15;p++){
   const initial=at(u,s,p);if(initial.ownerType!=='bot')continue;
   const delta=u.galaxyDeltas[initial.key]={};
   if(mask&1)delta.resourcesOverride={...zero};
   if(mask&2)delta.fleetOverride={};
   if(mask&4)delta.defensesOverride={};
   const saved=signature(at(u,s,p));
   Object.assign(delta,{botRolls:L.botRolls(delta),resourcesOverride:{...zero},fleetOverride:{},defensesOverride:{}});
   assert.deepEqual(signature(at(u,s,p)),saved);legacyChecks++;
 }
}
const mp=win.__UniversumMPModules;
const tech={weaponsTech:6,espionageTech:4};
const doc=mp._buildBotDoc('u',dest,2,'Pacifico',{tech},false);
assert.deepEqual(plain(doc.tech),tech);assert.notEqual(doc.tech,tech);
assert(!('tech' in mp._buildBotDoc('u',dest,2,'Pacifico',{},false)));
const target={...doc,localResearches:{quantumPhysics:9,weaponsTech:50,invented:11}};
assert.equal(L.spySnapshot(6,4,4,target,tech).tech,null);
assert.deepEqual(plain(L.spySnapshot(7,4,4,target,tech).tech),{...tech,quantumPhysics:9});
console.log({attacks,interceptions,legacyChecks});
// When lost Invictus form a moon during conquest there is no previous diameter.
for(const [size,seed] of [[10,45],[20,44]]){
 const u=fresh(),p=u.planets[0];
 u.galaxyDeltas['1:2:1']={fleetOverride:{deathStar:3*size},defensesOverride:{},hasMoon:false,hasBacino:false};
 assert.equal(at(u,2,1).moon,null);
 p.fleet={colonyShip:60};
 p.bacinoSpaziale={status:'active',invictusActive:size+4,invictusConstructions:[],crepuscolo:null};
 const f=G.launchFleet(u,0,dest,'attack',{invictus:size+4,colonyShip:60},{...zero});
 const rng=Math.random;
 try{Math.random=L.spyBattleRandom(seed);next(u,f.arrivalTime);}finally{Math.random=rng;}
 assert.equal(u.planets.length,2);
 assert.equal(u.planets[1].moon.diameter,7500);
 assert(f.ships.invictus<size+4);
 next(u,f.returnTime);next(u,f.returnTime);
 assert.equal(u.planets.length,2);
 assert.equal(u.fleetsInFlight.length,0);
}
