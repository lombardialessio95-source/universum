'use strict';

const {assert,D,G,win,uni,plain,now}=require('./helpers/game');
const {makeMoon,getJumpGateCooldownSeconds}=win.__UniversumGalaxyModules;
function fixture(){
 const u=uni(2),[a,b]=u.planets;
 for(const p of [a,b]){p.moon=makeMoon(p.id);p.moon.buildings.jumpGate=1;}
 a.fleet={mothership:2,lightFighter:8,solarSatellite:2,hephaestusForge:1,invictus:1,crepuscolo:1};
 a.mothershipHangars=[{id:'mother_test',fighters:12},{id:'mother2',fighters:4}];
 b.fleet={mothership:1,lightFighter:3,prometheusOracle:1};
 b.mothershipHangars=[{id:'mother3',fighters:31}];
 return {u,a,b};
}

assert.equal(D.MOON_BUILDINGS.jumpGate.maxLevel,1);
assert.deepEqual(plain(D.getBuildingCost('jumpGate',1,true)),{metal:2000000,crystal:4000000,deuterium:2000000});
for(const [speed,seconds] of [[1,3600],[5,720],[10,360],[100,36],[1000,3]]) assert.equal(getJumpGateCooldownSeconds({speed,turboUntil:now()+10000}),seconds);
{
 const {u,a,b}=fixture(), fuel=a.resources.deuterium;
 const result=G.useJumpGate(u,0,1,a.fleet);
 assert.equal(result.movedCount,11);
 assert.deepEqual(plain(b.mothershipHangars),[{id:'mother3',fighters:31},{id:'mother_test',fighters:12},{id:'mother2',fighters:4}]);
 assert.equal(a.mothershipHangars.length,0);
 assert.equal(a.fleet.solarSatellite,2);
 assert.equal(a.fleet.invictus,1);assert.equal(a.fleet.crepuscolo,1);
 assert.equal(b.fleet.lightFighter,11);assert.equal(b.fleet.hephaestusForge,1);
 assert.equal(b.fleet.prometheusOracle,1);
 assert.equal(a.resources.deuterium,fuel-10000);
 assert.equal(a.moon.jumpGateCooldownUntil,now()+3600000);
 assert.equal(b.moon.jumpGateCooldownUntil,a.moon.jumpGateCooldownUntil);
 assert.throws(()=>G.useJumpGate(u,1,0,b.fleet),/ricarica/);
}
for (const [setup,error] of [
 [({b})=>b.moon.jumpGateCooldownUntil=now()+600000,/Destinazione:.*ricarica/],
 [({b})=>b.moon.buildings.jumpGate=0,/Destinazione/],
 [({b})=>b.embargo={},/bloccata/],
 [({a})=>a.resources.deuterium=9999,/10.000/],
 [({a})=>a.mothershipHangars.pop(),/hangar/],
 [({b})=>b.mothershipHangars[0].id='mother_test',/duplicata/],
 [({a})=>a.fleet.lightFighter=1.5,/quantità/]
]) {
 const t=fixture();setup(t);const prev=plain(t.u);
 assert.throws(()=>G.useJumpGate(t.u,0,1,t.a.fleet),error);
 assert.deepEqual(plain(t.u),prev);
}
{
 const {u,a,b}=fixture();u.creativeMode=true;
 a.resources.deuterium=0;b.moon.buildings.jumpGate=0;b.moon.jumpGateCooldownUntil=now()+600000;
 G.useJumpGate(u,0,1,{mothership:1});
 assert.equal(a.resources.deuterium,0);
 assert.equal(b.moon.jumpGateCooldownUntil,now()+600000);
 assert.equal(b.mothershipHangars[1].id,'mother_test');
 assert.equal(a.mothershipHangars[0].id,'mother2');
}
console.log('PASS costi, cooldown a entrambe le estremità, selezione, hangar, speciali e fallimenti senza effetti');
