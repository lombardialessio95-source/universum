'use strict';

const assert = require('node:assert/strict');
const {G,D,win,uni,plain} = require('./helpers/game');
const model = require('./helpers/fmov_a_model');
const core = win.UniversumMissionsCore;
const {launchEnhancedFleet} = win.UniversumSiege;

function fixture(ships) {
  const u = uni(2);
  const [origin, target] = u.planets;
  Object.assign(u.researches,{impulseDrive:4,hyperspaceDrive:6,computerTech:10});
  origin.fleet = {...ships,lightFighter:12};
  origin.bacinoSpaziale = {status:'active',startedAt:123,invictusActive:1,crepuscolo:{status:'active'}};
  origin.mothershipHangars = ships.mothership ? [{id:'loaded',fighters:12}] : [];
  target.coords = {g:1,s:40,p:5};
  return {u, origin, target, route:{origin:origin.coords,target:target.coords}};
}

const launches = [['direct',G.launchFleet],['enhanced',launchEnhancedFleet]];
const classes = ['hephaestusForge','prometheusOracle'];
let groups = 0;
for (const id of classes) for (const mission of ['transport','deploy']) for (const pct of [10,50,100]) {
  for (const [mode,launch] of launches) for (const extra of [{},{smallCargo:1},{mothership:1},{invictus:1},{crepuscolo:1}]) {
    const ships = {[id]:1,...extra};
    const setup = fixture(ships);
    const dist = G.calculateDistance(setup.origin.coords,setup.target.coords);
    const jump = ships.invictus ? G.getInvictusJumpCost(setup.origin.coords,setup.target.coords,1) : 0;
    const q = core.getAdjustedFlightStats(setup.u,ships,dist,pct,1,mission,mode,setup.route);
    const reference = model.proposed(model.specsFromCatalog(D,ships,setup.u.researches),dist,pct/100,1);
    assert.equal(q.specialistTravel,true);
    assert.equal(q.fuelCost,reference.robust);
    assert.equal(q.durationSec,Math.max(10,reference.round));
    const fuel = q.fuelCost+jump;
    const max = q.capacity-fuel;
    const cargoes = [0,Math.max(1,max),Math.max(1,max+1)];
    for (const cargo of cargoes) {
      const {u,origin,target} = fixture(ships);
      origin.resources.deuterium = fuel;
      const before = plain(origin);
      const opts = {fuelPercent:pct,carrierIds:ships.mothership?['loaded']:null,
        expectedFlightStats:{...q,jumpFuel:jump}};
      const attempt = ()=>launch(u,0,target.coords,mission,ships,{metal:cargo},opts);
      if (cargo>max && (cargo>0 || !q.emptySpecialist)) {
        assert.throws(attempt,/stiva|capacit/i);
        assert.equal(u.fleetsInFlight.length,0);
        assert.deepEqual(plain(origin.fleet),before.fleet);
        assert.deepEqual(plain(origin.mothershipHangars),before.mothershipHangars);
        assert.equal(origin.resources.deuterium,fuel);
      } else {
        const flight = attempt();
        assert.equal(flight.arrivalTime-flight.departureTime,q.durationSec*1000);
        assert.equal(flight.returnTime-flight.arrivalTime,q.durationSec*1000);
        assert.equal(origin.resources.deuterium,0);
        assert.equal(origin.resources.metal,before.resources.metal-cargo);
        assert.deepEqual(plain(flight.carrierHangars || []),before.mothershipHangars);
      }
      groups++;
    }
    const {u,origin,target} = fixture(ships);
    origin.resources.deuterium = fuel-1;
    assert.throws(()=>launch(u,0,target.coords,mission,ships,{},{
      fuelPercent:pct,carrierIds:ships.mothership?['loaded']:null
    }),/insufficient|risors|capacit/i);
    assert.equal(u.fleetsInFlight.length,0);
    assert.equal(origin.resources.deuterium,fuel-1);
    groups++;
  }
}

const ships = {hephaestusForge:1};
const {u,origin,target,route} = fixture(ships);
const d = G.calculateDistance(origin.coords,target.coords);
for (const [mission,r] of [['attack',route],['transport',null],['transport',{origin:origin.coords,target:origin.coords}]]) {
  assert.equal(G.getFleetSpeedAndFuel(u,ships,d,100,{planetaryMission:mission,route:r}).ordinary,undefined);
}
target.isNpc = true;
assert.equal(G.getFleetSpeedAndFuel(u,ships,d,100,{planetaryMission:'transport',route}).ordinary,undefined);
target.isNpc = false;
u.creativeMode = true;
assert.equal(G.getFleetSpeedAndFuel(u,ships,d,100,{planetaryMission:'transport',route}).ordinary,undefined);
console.log('PASS F-MOV-C3-I02',groups,'offline quote/admission/commit cases, exclusions checked');

// Il pannello usa il medesimo preventivo e ricalcola il solo pulsante al cambio carico.
for (const mode of ['direct','enhanced','online']) {
  const {u,origin,target,route} = fixture(ships);
  const state = {currentUniverse:u,isMultiplayerMode:mode==='online',fleetSelection:{...ships},
    fleetTarget:target.coords,fleetMission:'transport',fleetFuelPercent:50,fleetExploreHours:1,
    fleetCargo:{metal:1,crystal:0,deuterium:0}};
  const q = core.getAdjustedFlightStats(u,ships,G.calculateDistance(origin.coords,target.coords),50,1,'transport',mode,route);
  const elements = {};
  for (const [id,value] of Object.entries({'flt-cargo-m':1,'flt-cargo-c':0,'flt-cargo-d':0,
    'btn-launch-fleet':'','flt-cargo-status':'','flt-cargo-meter-fill':''})) {
    elements[id]={value:String(value),style:{},classList:{toggle(){}},addEventListener(k,v){this[k]=v;}};
  }
  const doc = win.document;
  doc.getElementById=id=>elements[id] || null;
  const viewport = {innerHTML:'',querySelector:()=>null,
    querySelectorAll:s=>s==='.fleet-cargo-input' ? [elements['flt-cargo-m']] : []};
  Object.assign(win.UniversumUI,{state,getActivePlanet:()=>origin,escapeHTML:String,formatNum:String,
    formatDuration:String,svgIcon:()=>'',artTag:()=>'',resIconTag:()=>''});
  const enhanced=win.UniversumSiege;
  if (mode==='direct') win.UniversumSiege=null;
  try { win.UniversumUI.renderFleet(viewport); }
  finally { win.UniversumSiege=enhanced; }
  assert(viewport.innerHTML.includes('carico') || viewport.innerHTML.includes('Carico'));
  assert(viewport.innerHTML.includes('Carico 1 / 0 · Carburante riservato '+q.fuelCost+' D'));
  assert(/id="btn-launch-fleet"[^>]+disabled/.test(viewport.innerHTML));
  elements['flt-cargo-m'].value='0';
  elements['flt-cargo-m'].input();
  assert.equal(elements['btn-launch-fleet'].disabled,false);
  origin.resources.deuterium=q.fuelCost-1;
  elements['flt-cargo-m'].input();
  assert.equal(elements['btn-launch-fleet'].disabled,true);
}
console.log('PASS UI: 3 preventivi, riabilitazione a carico zero e controllo Deuterio');
