'use strict';
// Meccanica Bacino condivisa; test deterministici del motore offline, non Rules.
const {assert,test,uni,win,E,D,G,plain,setTime,now}=require('./helpers/game');
const M=win.__UniversumGalaxyModules;
const at=now();
function fixture() {
  setTime(at);
  const u=uni(1);
  u.researches.combustionDrive=3;
  u.researches.espionageTech=2;
  const p=u.planets[0];
  p.bacinoSpaziale={status:'active',invictusActive:1,invictusConstructions:[],everUsed:true,
    crepuscolo:{status:'active'}};
  p.fleet={smallCargo:3,raider:4};
  return {u,p};
}
test('costo autorizzato, formula ordinaria e lotto esclusivo senza slot speciali',()=>{
  const {u,p}=fixture(), before=plain(p);
  const result=M.startRaiderConstruction(u,0,3,at);
  const seconds=Math.max(1,Math.floor(2050*3600/(2500*(1+p.buildings.shipyard))));
  assert.equal(result.durationSec,3*seconds);
  assert.deepEqual(plain(result.construction),{count:3,startedAt:at,endAt:at+3000*seconds});
  assert.equal(p.resources.metal,before.resources.metal-150);
  assert.equal(p.resources.crystal,before.resources.crystal-6000);
  assert.equal(p.resources.deuterium,before.resources.deuterium);
  assert.equal(p.bacinoSpaziale.invictusActive,1);
  assert.deepEqual(plain(p.bacinoSpaziale.crepuscolo),before.bacinoSpaziale.crepuscolo);
  assert.deepEqual(plain(p.fleet),before.fleet);
  assert.throws(()=>M.startRaiderConstruction(u,0,3,at),/impegnato/);
  assert.throws(()=>G.startInvictusConstruction(u,0),/Razziatori/);
  assert.throws(()=>E.buildUnits(u,0,'raider',1),/solo nel Bacino/);
});
test('non maturare in anticipo; restore offline e replay materializzano una volta',()=>{
  const {u,p}=fixture();
  const result=M.startRaiderConstruction(u,0,3,at);
  const resumed=plain(u), t=result.construction.endAt;
  const pre=E.processOfflineProgress(resumed,t-1);
  assert.equal(pre.completedUnits.Razziatori,undefined);
  assert.equal(resumed.planets[0].fleet.raider,4);
  const post=E.processOfflineProgress(resumed,t);
  assert.equal(post.completedUnits.Razziatori,3);
  assert.equal(resumed.planets[0].fleet.raider,7);
  assert.equal(resumed.planets[0].fleet.smallCargo,3);
  assert.equal(resumed.planets[0].bacinoSpaziale.raiderConstruction,undefined);
  assert.deepEqual(plain(E.processOfflineProgress(resumed,t+100000).completedUnits),{});
  assert.equal(resumed.planets[0].fleet.raider,7);
});
test('tick e proiezioni shallow non ripetono accredito, né mutano snapshot',()=>{
  const {u,p}=fixture();
  const {construction}=M.startRaiderConstruction(u,0,1,at);
  const readonly={...p};
  assert.equal(M.settleRaiderConstruction(readonly,construction.endAt),1);
  assert.equal(readonly.fleet.raider,5);
  assert.equal(p.fleet.raider,4);
  assert.equal(p.bacinoSpaziale.raiderConstruction,construction);
  setTime(construction.endAt);
  assert.equal(E.tick(u),true);
  assert.equal(E.tick(u),false);
  assert.equal(p.fleet.raider,5);
});
test('Invictus, Crepuscolo e Galattica in costruzione bloccano senza mutare il saldo',()=>{
  for(const order of [
    {invictusConstructions:[{status:'building'}]},
    {crepuscolo:{status:'building'}}, {crepuscolo:{status:'repairing'}},
    {crepuscolo:{status:'stopped'}}, {galatticaConstruction:{status:'building'}},
  ]){
    const {u,p}=fixture();Object.assign(p.bacinoSpaziale,order);
    const before=plain(p);
    assert.throws(()=>M.startRaiderConstruction(u,0,2,at),/impegnato/);
    assert.deepEqual(plain(p),before);
  }
  const {u,p}=fixture();
  p.bacinoSpaziale.invictusActive=0;p.bacinoSpaziale.crepuscolo=null;
  u.creativeMode=false;
  M.startRaiderConstruction(u,0,1,at);
  assert.equal(G.isBacinoVuoto(p,u),false);
  assert.throws(()=>G.startCrepuscoloConstruction(u,0),/attualmente libero/);
  u.creativeMode=true;
  assert.throws(()=>G.startGalatticaConstruction(u,0),/Razziatori/);
});
test('requisiti e risorse, nessun tetto gameplay artificiale',()=>{
  const {u,p}=fixture();
  for(const count of [0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER]){
    const before=plain(p);
    assert.throws(()=>M.startRaiderConstruction(u,0,count,at),/Quantità/);
    assert.deepEqual(plain(p),before);
  }
  u.researches.espionageTech=1;
  assert.throws(()=>M.startRaiderConstruction(u,0,1,at),/Requisiti mancanti/);
  u.researches.espionageTech=2;
  p.resources.crystal=1999;
  assert.throws(()=>M.startRaiderConstruction(u,0,1,at),/Risorse insufficienti/);
  p.resources.crystal=10000000000;
  assert.equal(M.startRaiderConstruction(u,0,250000,at).count,250000);
});
test('modalità creativa usa il Bacino esistente ma lascia stock indipendente',()=>{
  const {u,p}=fixture();
  u.creativeMode=true;
  const before=plain(p.resources);
  assert.equal(M.startRaiderConstruction(u,0,10,at).instant,true);
  assert.deepEqual(plain(p.resources),before);
  assert.equal(p.fleet.raider,14);
  assert.equal(p.bacinoSpaziale.invictusActive,1);
  assert.equal(p.bacinoSpaziale.crepuscolo.status,'active');
  assert.equal(p.bacinoSpaziale.raiderConstruction,undefined);
});
setTime(at);
