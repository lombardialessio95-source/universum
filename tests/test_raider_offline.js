'use strict';
const {win,G,D,uni,plain,test,assert,now,setTime}=require('./helpers/game');
const M=win.__UniversumGalaxyModules,R=win.UniversumRaiders;
const t0=now(), target={g:1,s:2,p:8}, deltaKey=M.coordKey(1,2,8);
const base={ownerType:'bot',name:'Pianeta fixture',emperor:'BOT fixture',planetId:'originale',
  resources:{metal:1000,crystal:2000,deuterium:500},buildings:{hiddenBunker:5},fleet:{},defenses:{},
  tech:{},debris:{metal:0,crystal:0}};
const fresh=()=>{setTime(t0);const u=uni(1);u.botMode='peaceful';u.planets[0].fleet={raider:4,smallCargo:4};return u;};
const withSlot=(fn)=>{
  const raw=M.generateProceduralSlot;
  let slot=plain(base);
  M.generateProceduralSlot=(u,g,s,p)=>{
    if(g===target.g && s===target.s && p===target.p) {
      const d=u.galaxyDeltas[deltaKey];return {...slot,...(d?.resourcesOverride ? {resources:d.resourcesOverride}: {})};
    }
    return raw(u,g,s,p);
  };
  try {fn(()=>slot,v=>slot=v);} finally {M.generateProceduralSlot=raw;setTime(t0);}
};
const start=(u,ships={raider:2},options={})=>G.launchFleet(u,0,target,'raid',ships,{metal:0,crystal:0,deuterium:0},options);
const totals=o=>Object.values(o).reduce((a,b)=>a+b,0);

test('DEV Razzia: dati approvati e addebito pari al preventivo ordinario; stiva superstiti',()=>{
  withSlot(()=>{
    const s=D.SHIPS.raider;
    assert.deepEqual(plain(s.cost),{metal:50,crystal:2000,deuterium:0});
    assert.equal(s.cargo,100); assert.equal(s.hull,1000); assert.equal(s.shield,0); assert.equal(s.attack,0);
    assert.equal(s.speed,D.SHIPS.espionageProbe.speed); assert.equal(s.fuelConsumption,2*D.SHIPS.espionageProbe.fuelConsumption);
    const u=fresh(),p=u.planets[0];u.speed=100;
    const dist=G.calculateDistance(p.coords,target);
    const quote=G.getFleetSpeedAndFuel(u,{raider:2},dist,100,{planetaryMission:'raid'});
    const before=p.resources.deuterium;
    const f=win.UniversumSiege.launchEnhancedFleet(u,0,target,'raid',{raider:2});
    assert.equal(f.departureTime,t0); assert.equal(f.raidFuelReserve,quote.fuelCost);
    assert.equal(f.arrivalTime-t0,quote.durationSec*1000); assert.equal(p.resources.deuterium,before-quote.fuelCost);
    assert.equal(u.raidReadyAt,t0+10800000); assert.equal(p.fleet.raider,2);
    assert.throws(()=>start(u),/ricarica/);
    M.processFleetsAndBots(u,f.arrivalTime);
    assert.equal(f.status,'returning'); assert.ok(totals(f.cargo)>0 && totals(f.cargo)<=200-quote.fuelCost);
    for(const k of Object.keys(f.cargo)) assert.equal(u.galaxyDeltas[deltaKey].resourcesOverride[k]+f.cargo[k],base.resources[k]);
    assert.throws(()=>start(u),/ricarica/);
    M.processFleetsAndBots(u,f.returnTime); M.processFleetsAndBots(u,f.returnTime);
    assert.equal(p.fleet.raider,4); assert.equal(p.resources.deuterium,before-quote.fuelCost+f.cargo.deuterium);
    assert.equal(u.fleetsInFlight.length,0);
    setTime(u.raidReadyAt-1); assert.throws(()=>start(u),/ricarica/);
    setTime(u.raidReadyAt); assert.ok(start(u));
  });
});
test('DEV Razzia: miscela, missione estranea, partenza Galattica, supera stiva e bersaglio difeso da embargo rifiutati prima di addebito',()=>{
  withSlot(()=>{
    const u=fresh(), snapshot=JSON.stringify(u);
    assert.throws(()=>start(u,{raider:2,smallCargo:1}),/esclusivamente/);
    assert.throws(()=>start(u,{raider:1.9}),/esclusivamente/);
    assert.throws(()=>win.UniversumSiege.launchEnhancedFleet(u,0,target,'attack',{raider:2}),/soltanto/);
    assert.throws(()=>start(u,{raider:2},{originType:'galattica'}),/soltanto da un pianeta/);
    assert.throws(()=>G.launchFleet(u,0,target,'raid',{raider:1},{metal:100,crystal:0,deuterium:0}),/Capacità/);
    assert.equal(JSON.stringify(u),snapshot);
    u.activeSieges=[{type:'embargo',targetCoords:target}];
    assert.throws(()=>start(u),/Embargo/);
    assert.equal(u.planets[0].fleet.raider,4);assert.equal(u.raidReadyAt,undefined);
  });
});
test('DEV Razzia: al cambio di identità non sottrae crediti; richiamo mantiene ricarica imperiale',()=>{
  withSlot((read,write)=>{
    const u=fresh(), f=start(u);
    write({...read(),planetId:'ricreato'});
    M.processFleetsAndBots(u,f.arrivalTime);
    assert.equal(f.status,'returning'); assert.equal(totals(f.cargo),0);
    assert.equal(u.galaxyDeltas[deltaKey],undefined);
    assert.throws(()=>start(u),/ricarica/);
    const a=fresh(), aFlight=start(a);
    setTime(t0+1);win.UniversumMissionsCore.recallFleet(a,aFlight.id);
    assert.equal(aFlight.mission,'raid');assert.equal(aFlight.status,'returning');
    M.processFleetsAndBots(a,aFlight.returnTime);
    assert.equal(a.planets[0].fleet.raider,4);assert.equal(a.raidReadyAt,t0+10800000);
    setTime(t0+20000);assert.throws(()=>start(a),/ricarica/);
  });
});
test('DEV Razzia: intercettazione reale condivisa, zero superstiti senza carico; parziale con stiva ridotta',()=>{
  const move={ships:{raider:100},attackerTech:{},cargo:{},fuelReserve:1,draw:0};
  const defended={...plain(base),fleet:{deathStar:10},tech:{weaponsTech:100,espionageTech:100}};
  const none=R.resolve({...move,ships:{raider:1},target:defended,random:M.spyBattleRandom(123)});
  assert.equal(none.intercepted,true);assert.equal(totals(none.ships),0);assert.equal(totals(none.loot),0);assert.equal(totals(none.cargo),0);
  const partial=R.resolve({...move,target:{...defended,fleet:{heavyFighter:1},tech:{espionageTech:100,weaponsTech:20},resources:{metal:100000,crystal:200000,deuterium:50000}},random:M.spyBattleRandom(123)});
  assert.equal(partial.intercepted,true); assert.ok(partial.ships.raider>0 && partial.ships.raider<100);
  assert.ok(totals(partial.cargo)<=partial.ships.raider*100-1);
  assert.ok(totals(partial.loot)>0);
  const comparison=M.resolveSpyInterception({espionageProbe:100},{},
    {...defended,fleet:{heavyFighter:1},tech:{espionageTech:100,weaponsTech:20}},
    [],[],M.spyBattleRandom(123));
  assert.equal(partial.ships.raider,comparison.attackerSurvivors.espionageProbe);
  assert.notEqual(partial.battle.debris.crystal,comparison.debris.crystal);
  const clean=R.resolve({...move,target:defended,draw:0.99,random:M.spyBattleRandom(123)});
  assert.equal(clean.intercepted,false);assert.equal(clean.ships.raider,100);
  assert.deepEqual(plain(clean.loot),{metal:500,crystal:1000,deuterium:225});
});
test('DEV Razzia: distruzione completa al resolver offline, niente accredito o reset della ricarica',()=>{
  withSlot((read,write)=>{
    const u=fresh(),f=start(u,{raider:1});
    write({...read(),fleet:{deathStar:10},tech:{weaponsTech:100,espionageTech:100}});
    const random=Math.random;
    try {
      Math.random=()=>0;
      M.processFleetsAndBots(u,f.arrivalTime);
    } finally {Math.random=random;}
    assert.equal(f.status,'completed');assert.equal(u.fleetsInFlight.length,0);
    assert.equal(u.galaxyDeltas[deltaKey].resourcesOverride,undefined);
    assert.equal(u.planets[0].fleet.raider,3);
    setTime(t0+20000);assert.throws(()=>start(u),/ricarica/);
  });
});
