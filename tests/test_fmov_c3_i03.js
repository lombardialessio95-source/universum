'use strict';

const assert = require('node:assert/strict');
const {G,D,win,uni,plain,setTime,now} = require('./helpers/game');
const model = require('./helpers/fmov_a_model');
const ships = {largeCargo:3,mothership:1,espionageProbe:1,recycler:1,deathStar:1};
const home = {g:1,s:5,p:3}, target = {g:1,s:7,p:6};
const fleetId = 'g-test';
const hangars = [{id:'m-existing',fighters:33}];

function fixture(speed) {
  const u = uni(1);
  u.speed=speed;
  const gal = {id:fleetId,coords:{...home},orbitingFleet:{...ships},resources:{metal:1e8,crystal:1e8,deuterium:1e8},
    mothershipHangars:plain(hangars)};
  u.galattiche=[gal];
  return {u,gal};
}
function launch(u,mission,selected,cargo,pct,expectedFlightStats) {
  return G.launchFleet(u,0,target,mission,selected,cargo,{originType:'galattica',originGalatticaId:fleetId,
    expectedFlightStats,fuelPercent:pct});
}
let accepted=0,rejected=0;
for (const speed of [1,5,1000]) for (const pct of [10,50,100]) {
  for (const mission of ['attack','transport','spy','recycle','destroyMoon']) {
    const {u,gal}=fixture(speed);
    const selection=mission==='destroyMoon' ? ships : Object.fromEntries(Object.entries(ships).filter(([id])=>id!=='deathStar'));
    const q=G.getGalatticaFlightStats(u,selection,home,target,mission,pct);
    const distance=G.calculateDistance(home,target);
    const reference=model.proposed(model.specsFromCatalog(D,selection,u.researches),distance,pct/100,speed);
    assert(q.ordinary);
    assert.equal(q.fuelCost,reference.robust);
    assert.equal(q.durationSec,Math.max(10,reference.round));
    const max=q.capacity-q.fuelCost;
    const expected={...q,holdDurationSec:0,holdFuelCost:0};
    for (const [cargo,extra] of [[max,1],[max+1,0]]) {
      gal.resources.deuterium=q.fuelCost-extra;
      const before=plain(u);
      assert.throws(()=>launch(u,mission,selection,{metal:cargo},pct,expected),/stiva|carburante|carico/i);
      assert.deepEqual(plain(u),before);
      rejected++;
    }
    gal.resources.deuterium=q.fuelCost;
    const snapshot=plain(u);
    assert.throws(()=>launch(u,mission,selection,{metal:0},pct,{...expected,fuelCost:q.fuelCost+1}),
      e=>e.code==='flight-quote-changed');
    assert.deepEqual(plain(u),snapshot);
    rejected++;
    const flight=launch(u,mission,selection,{metal:max},pct,expected);
    assert.equal(flight.originGalatticaId,fleetId);
    assert.equal(flight.arrivalTime-flight.departureTime,q.durationSec*1000);
    assert.equal(flight.returnTime-flight.arrivalTime,q.durationSec*1000);
    assert.equal(gal.resources.deuterium,0);
    assert.deepEqual(plain(flight.carrierHangars),hangars);
    assert.deepEqual(plain(gal.mothershipHangars),[]);
    assert.deepEqual(plain(flight.cargo),{metal:max,crystal:0,deuterium:0});
    accepted++;
  }
}

{
  const {u,gal}=fixture(1000);
  const old=now();
  const flight=launch(u,'transport',{mothership:1,largeCargo:1},{metal:50},50);
  // Persist the game between launch and arrival and change current propulsion.
  const saved=plain(u);
  saved.researches.hyperspaceDrive=8;
  const before=plain(saved.fleetsInFlight[0]);
  setTime(flight.departureTime+1000);
  G.processFleetsAndBots(saved,now());
  assert.deepEqual(plain(saved.fleetsInFlight[0]),before);
  setTime(flight.returnTime+1);
  G.processFleetsAndBots(saved,now());
  assert.equal(saved.fleetsInFlight.length,0);
  assert.deepEqual(plain(saved.galattiche[0].mothershipHangars),hangars);
  const stock=plain(saved.galattiche[0]);
  G.processFleetsAndBots(saved,now());
  assert.deepEqual(plain(saved.galattiche[0]),stock);
  assert.equal(stock.orbitingFleet.mothership,gal.orbitingFleet.mothership+1);

  // A pre-update flight keeps its historical timestamps and returns once.
  const historic=plain(u);
  historic.fleetsInFlight[0].durationSec=200;
  historic.fleetsInFlight[0].arrivalTime=old+200000;
  historic.fleetsInFlight[0].returnTime=old+400000;
  setTime(old+100000);
  G.processFleetsAndBots(historic,now());
  assert.equal(historic.fleetsInFlight[0].arrivalTime,old+200000);
  assert.equal(historic.fleetsInFlight[0].returnTime,old+400000);
  setTime(old+400001);
  G.processFleetsAndBots(historic,now());
  assert.deepEqual(plain(historic.galattiche[0].mothershipHangars),hangars);
  setTime(old);
}

{
  const {u}=fixture(5);
  const ordinary={largeCargo:1}, dist=G.calculateDistance(home,target);
  for (const mission of ['explore','expedition','embargo','blockade','occupy','incursion']) {
    assert.deepEqual(plain(G.getGalatticaFlightStats(u,ordinary,home,target,mission,50)),
      plain(G.getFleetSpeedAndFuel(u,ordinary,dist,50)));
  }
  u.creativeMode=true;
  assert.equal(G.getGalatticaFlightStats(u,ordinary,home,target,'transport',50).durationSec,3);
  assert.equal(G.getGalatticaFlightStats(u,ordinary,home,target,'transport',50).fuelCost,0);
}
console.log('PASS C3-I03',accepted,'partenze e',rejected,'rifiuti; due salvataggi, replay, condizioni escluse');
