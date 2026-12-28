'use strict';
const assert=require('node:assert/strict');
const {G,D,win,uni,plain,setTime,now}=require('./helpers/game');
const L=win.__UniversumGalaxyModules;
const fake={fleet:{smallCargo:13},defenses:{rocketLauncher:17},buildings:{solarPlant:0},resources:{metal:12345,crystal:6789,deuterium:2468}};
let scans=0;
for(const [d,limits] of [[-3,[1,1,1,1]],[-2,[1,1,1,3]],[-1,[1,2,4,6]],[0,[2,3,5,7]],[1,[3,4,6,8]],[2,[6,7,9,11]],[3,[11,12,14,16]]]){
 for(let p=1;p<=17;p++){
  const r=L.spySnapshot(p,8,8+d,fake,{weaponsTech:7,privateId:321});
  assert.equal(r.resources.metal,12345);
  for(const [i,k] of ['fleet','defenses','buildings','tech'].entries()) assert.equal(!!r[k],p>=limits[i]);
  assert(!JSON.stringify(r).includes('privateId'));
  scans++;
 }
}
assert.equal(L.spySnapshot(0,8,8,fake,{}),null);
assert.equal(L.spySnapshot(1,8,8,null,{}),null);
console.log('ESP01 threshold checks',scans);
const fight=(a,f,def={},opts={},tech={},dt={})=>G.resolveCombat(a,tech,{fleet:f,defenses:def,tech:dt,resources:fake.resources},{ordinaryAttack:true,random:()=>.99,...opts});
assert.equal(D.SHIPS.lightFighter.hull,4000);
const duel=fight({lightFighter:1},{lightFighter:1},{},{},{weaponsTech:10},{weaponsTech:10});
assert.equal(duel.roundsPlayed,5); // 400 / (100-10)
assert.equal(duel.result,'draw');
assert.deepEqual(plain(duel.attackerSurvivors),{});
assert.deepEqual(plain(duel.debris),{metal:1800,crystal:600});
assert.equal(fight({lightFighter:1},{lightFighter:1},{},{ordinaryAttack:false},{weaponsTech:10},{weaponsTech:10}).roundsPlayed,6);
assert.equal(fight({lightFighter:1},{lightFighter:1},{},{},{weaponsTech:10,armourTech:5},{weaponsTech:10,armourTech:5}).roundsPlayed,6);
assert.equal(fight({lightFighter:1},{lightFighter:1},{},{random:()=>0},{weaponsTech:10},{weaponsTech:10}).roundsPlayed,2);
assert.equal(fight({lightFighter:1},{lightFighter:1},{},{},{weaponsTech:10,shieldingTech:20},{weaponsTech:10,shieldingTech:20}).roundsPlayed,6);
assert.equal(fight({lightFighter:1},{},{},{cargo:{metal:48}}).loot.deuterium,1);
assert.deepEqual(plain(fight({lightFighter:1},{},{},{cargo:{metal:50}}).loot),{metal:0,crystal:0,deuterium:0});
let i=0;
const burst=fight({deathStar:1},{espionageProbe:80},{},{random:()=>++i%2?(i/2)/80:.98});
assert.equal(burst.roundsPlayed,1);assert.equal(burst.defenderLosses.espionageProbe,80);
const repair=fight({battleship:1},{},{rocketLauncher:1},{random:()=>0});
assert.equal(repair.repairedDefenses.rocketLauncher,1);
assert.equal(repair.debris.metal,0);
assert.equal(fight({battleship:1},{crepuscolo:1}).defenderFleetSurvivors.crepuscolo,1);
const started=performance.now();let battles=0;
for(const n of [1,12,250,5000]) {
 const stats={};for(let k=1;k<=(n>250?5:150);k++){
  const x=fight({lightFighter:n,cruiser:Math.ceil(n/10)},{heavyFighter:Math.ceil(n/3)},{rocketLauncher:Math.ceil(n/2)},{random:L.spyBattleRandom(k*1777)});
  assert(x.roundsPlayed>=1&&x.roundsPlayed<=6);
  assert.equal((x.attackerSurvivors.lightFighter||0)+(x.attackerLosses.lightFighter||0),n);
  stats[x.result]=(stats[x.result]||0)+1;battles++;
 }console.log(n,stats);
}
console.log('COM01',battles,'battles ms',Math.round(performance.now()-started),'max RSS KiB',process.resourceUsage().maxRSS);
const u=uni(1);u.botMode='passive';const planet=u.planets[0];
let bot;
for(let s=2;!bot&&s<20;s++)for(let p=1;p<16;p++){const b=G.generateProceduralSlot(u,1,s,p);if(b.ownerType==='bot'){bot=b;break;}}
planet.fleet={battleship:80};
const f=G.launchFleet(u,0,bot.coords,'attack',planet.fleet,{metal:0,crystal:0,deuterium:0});
assert.equal(f.combatVersion,1);
const original=L.resolveCombat;let calls=0;
L.resolveCombat=(...args)=>{assert.equal(args[3].ordinaryAttack,true);calls++;return original(...args);};
setTime(f.arrivalTime);G.processFleetsAndBots(u,now());assert.equal(calls,1);
setTime(f.returnTime);G.processFleetsAndBots(u,now());const after=plain(planet.fleet);
G.processFleetsAndBots(u,now());assert.deepEqual(plain(planet.fleet),after);assert.equal(calls,1);
console.log('COM01 offline launch and replay OK');
// Test the private volley in an isolated module instance, without widening the public API.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../modules/galaxy/combat.js'),'utf8');
const internal={};
vm.runInNewContext(src.replace('Object.assign(G, { spySnapshot','Object.assign(G, { ordinaryVolley, prepareOrdinary, spySnapshot'),{window:{UniversumData:D,__UniversumGalaxyModules:internal}});
const pool=internal.expandUnitPool({lightFighter:1},{});
internal.prepareOrdinary(pool,{});
assert.equal(pool[0].maxHull,400);
const shoot=(attack,t)=>internal.ordinaryVolley([{attack,rapidFire:{}}],[t],0,()=>0);
const wall={id:'largeShieldDome',shield:500,maxShield:1000,hull:1000,maxHull:1000};
shoot(10,wall);assert.equal(wall.shield,500);
shoot(29,wall);assert.equal(wall.shield,480);
shoot(500,wall);assert.equal(wall.hull,980);
shoot(1,wall);assert.equal(wall.hull,979);
shoot(279,wall);assert.equal(wall.hull,700);
shoot(1,wall);assert.equal(wall.hull,0);
const classic=G.resolveCombat({smallCargo:6},{},{resources:{metal:30000,crystal:20000,deuterium:10000}},{ordinaryAttack:true});
assert.deepEqual(plain(classic.loot),{metal:12500,crystal:10000,deuterium:5000});
const mixed=fight({mothership:1,invictus:1,lightFighter:5},{lightFighter:2},{spaceTrap:1},{random:L.spyBattleRandom(341),attackerTags:{mothership:['tag']}});
assert.equal(mixed.defenderLosses.spaceTrap,1);
assert.deepEqual(plain(mixed.attackerTagsAlive.mothership),['tag']);
const target={ownerType:'bot',fleet:{lightFighter:1},defenses:{},resources:fake.resources,tech:{weaponsTech:10}};
const generate=L.generateProceduralSlot, previous=Math.random;
try{
 L.generateProceduralSlot=()=>target;Math.random=()=>.5;
 const sim=G.simulateBattle({lightFighter:1},{weaponsTech:10},bot.coords,u,1);
 const engine=fight({lightFighter:1},target.fleet,{}, {random:()=>.5},{weaponsTech:10},target.tech);
 assert.equal(sim.debrisCreated,engine.debris.metal+engine.debris.crystal);
 assert.equal(sim.drawPct,100);assert.equal(sim.avgLosses,4000);
} finally {L.generateProceduralSlot=generate;Math.random=previous;}
console.log('COM01 rounding, loaded cargo, hangar, trap and simulator parity PASS');
