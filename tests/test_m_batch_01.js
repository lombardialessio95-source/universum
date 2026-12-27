'use strict';

const assert=require('node:assert/strict');
const {E,win,uni,plain,setTime}=require('./helpers/game');
const engine=win.__UniversumEngineModules;
const galaxy=win.__UniversumGalaxyModules;
const t=1800000000000;
setTime(t);

{
  const u=uni(), p=u.planets[0];
  Object.assign(p.buildings,{metalMine:18,crystalMine:14,deuteriumSynth:10,solarPlant:12,fusionReactor:5});
  const baseline=E.getPlanetProduction(p,u);
  Object.assign(p,E.planEconomyChange(u,p,{kind:'mineRate',id:'metalMine',value:0}));
  const reduced=E.getPlanetProduction(p,u);
  assert.equal(engine.minePercentage(p,'crystalMine'),100);
  assert.equal(reduced.metalPerHour,30);
  assert.ok(reduced.energyConsumed<baseline.energyConsumed);
  assert.ok(reduced.fusionFuelPerHour<=reduced.fusionNominalFuelPerHour);
  assert.ok(reduced.fusionNominalFuelPerHour>0);
  assert.throws(()=>E.planEconomyChange(u,p,{kind:'mineRate',id:'metalMine',value:37}));
  const hydrated=plain(u);
  assert.equal(engine.minePercentage(hydrated.planets[0],'metalMine'),0);
  assert.equal(engine.minePercentage(hydrated.planets[1],'metalMine'),100);
  const old=plain(p.resources);
  const result=E.planEconomyChange(u,p,{kind:'downgrade',id:'metalMine',level:18});
  assert.equal(result.buildings.metalMine,17);
  assert.deepEqual(plain(p.resources),old);
  assert.throws(()=>E.planEconomyChange(u,p,{kind:'downgrade',id:'metalMine',level:17}));
  p.buildings.metalStorage=1;
  p.resources.metal=100000;
  assert.throws(()=>E.planEconomyChange(u,p,{kind:'downgrade',id:'metalStorage',level:1}),/deposito/i);
  p.buildings.deuteriumSynth=5;
  assert.throws(()=>E.planEconomyChange(u,p,{kind:'downgrade',id:'deuteriumSynth',level:5}),/richiesto/i);
  p.buildQueue.push({id:'solarPlant'});
  assert.throws(()=>E.planEconomyChange(u,p,{kind:'downgrade',id:'metalMine',level:18}),/code/i);
  console.log('PASS M01 M02 M03 energia, nominale, isolamento, persistenza, limiti depositi, prerequisiti e code');
}

{
  const u=uni(),p=u.planets[0];
  u.turboEnabled=false;
  u.turboUntil=t+60000;
  assert.throws(()=>E.activateTurbo(u),/disattivato/);
  assert.equal(E.getEffectiveSpeed(u,t),u.speed);
  u.eventScanEnabled=false;
  assert.throws(()=>E.scanEvent(u,0),/disattivata/);
  u.eventScanEnabled=true;
  const before=p.resources.metal;
  const reward=E.scanEvent(u,0);
  assert.equal(p.resources.metal-before,reward.metal);
  delete u.turboEnabled;
  assert.equal(E.activateTurbo(u).active,true);
  u.serviceRevision=0;
  assert.throws(()=>E.activateTurbo(u));
  assert.throws(()=>E.scanEvent(u,0));
  console.log('PASS M06 separazione opzioni, legacy e guardie motore');
}

{
  const slot=galaxy.generateProceduralSlot;
  galaxy.generateProceduralSlot=()=>({ownerType:'empty',fieldsMax:200});
  const cargo={metal:30,crystal:20,deuterium:10};
  const u=uni(1);u.researches.astrophysics=3;
  const fleet={mission:'colonize',status:'outbound',targetCoords:{g:1,s:10,p:8},fleet:{colonyShip:1},cargo};
  try {
    assert.equal(galaxy.handleMissionArrival(u,fleet,t),'remove');
    assert.equal(u.planets.length,2);
    assert.deepEqual(plain(u.planets[1].resources),{metal:1030,crystal:1020,deuterium:510});
    const escort={...fleet,status:'outbound',fleet:{colonyShip:2,mothership:1},carrierHangars:[{id:'m',fighters:20}]};
    galaxy.handleMissionArrival(u,escort,t);
    assert.equal(escort.status,'returning');
    assert.equal(escort.fleet.colonyShip,1);
    assert.equal(escort.carrierHangars[0].fighters,20);
    galaxy.generateProceduralSlot=()=>({ownerType:'player'});
    const denied={...fleet,status:'outbound',cargo:{...cargo},fleet:{colonyShip:1}};
    galaxy.handleMissionArrival(u,denied,t);
    assert.equal(denied.fleet.colonyShip,1);
    assert.equal(denied.cargo.metal,30);
  } finally {galaxy.generateProceduralSlot=slot;}
  console.log('PASS B-COL-01 colonizzatrice sola, scorta con hangar, carico e fallimento');
}
