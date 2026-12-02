'use strict';
const assert=require('node:assert/strict');
const {G,D,win,uni,plain,now,setTime}=require('./helpers/game');
const M=win.__UniversumGalaxyModules,S=win.UniversumSiege;
const epoch=now();
const zero=()=>({metal:0,crystal:0,deuterium:0});
const eq=(a,b)=>assert.deepEqual(plain(a),plain(b));
const tests=[];function test(name,fn){tests.push([name,fn]);}
function mockCombat(result, attackerSurvivors, extra={}) {
  return {result,attackerSurvivors,defenderFleetSurvivors:{},repairedDefenses:{},
    attackerLosses:{mothership:1},defenderLosses:{},debris:{metal:19,crystal:23},loot:zero(),roundsPlayed:1,
    attackerTagsAlive:{mothership:['survivor']},attackerCrepuscoloDamaged:true,...extra};
}
function fixture(mission){
  setTime(epoch);const u=uni(1),p=u.planets[0];u.botMode='passive';
  p.bacinoSpaziale={status:'active',startedAt:123,invictusActive:0,invictusConstructions:[],crepuscolo:{status:'inMission'}};
  const target={g:1,s:7,p:2},key=M.coordKey(target.g,target.s,target.p);
  u.galaxyDeltas[key]={debris:{metal:101,crystal:103}};
  const f={id:'flight',mission,status:'outbound',originPlanetId:p.id,originCoords:{...p.coords},targetCoords:target,
    ships:{mothership:2,crepuscolo:1},fleet:{mothership:2,crepuscolo:1},carrierHangars:[{id:'lost',fighters:33},{id:'survivor',fighters:47}],
    birthBacinoAt:123,cargo:{metal:27,crystal:31,deuterium:500},arrivalTime:epoch,returnTime:epoch+100000,departureTime:epoch-100000};
  u.fleetsInFlight=[f];
  return {u,p,f,key};
}
for(const mode of ['direct','enhanced']) for(const mission of ['embargo','occupy','blockade']) for(const result of ['attacker_win','draw']){
  test(`${mode} ${mission} ${result}: tagged carrier, repair and cargo`,()=>{
    const {u,p,f,key}=fixture(mission);let args;
    const slot={ownerType:'bot',name:'BOT',fleet:{},defenses:{},tech:{},resources:{metal:1000,crystal:2000,deuterium:3000},debris:{metal:101,crystal:103}};
    const oldGen=M.generateProceduralSlot,oldPublicGen=G.generateProceduralSlot,oldCombat=M.resolveCombat,oldPublicCombat=G.resolveCombat;
    M.generateProceduralSlot=G.generateProceduralSlot=()=>plain(slot);
    M.resolveCombat=G.resolveCombat=(a,b,d,o)=>{args=o;return mockCombat(result,{mothership:1,crepuscolo:1});};
    try {
      if(mode==='direct') M.processFleetsAndBots(u,epoch);else S.tickSiegesAndMissions(u);
      eq(args.attackerTags.mothership,['lost','survivor']);
      eq(u.galaxyDeltas[key].debris,{metal:120,crystal:126});
      if(result==='attacker_win'){
        assert.equal(u.fleetsInFlight.length,0);assert.equal(u.activeSieges.length,1);
        const s=u.activeSieges[0];eq(s.carrierHangars,[{id:'survivor',fighters:47}]);assert.equal(s.birthBacinoAt,123);assert.equal(s.crepuscoloDamaged,true);eq(s.cargo,f.cargo);
        S.withdrawSiege(u,s.id);S.withdrawSiege(u,s.id);assert.equal(u.fleetsInFlight.length,1);
      }
      const ret=u.fleetsInFlight[0];assert.equal(ret.status,'returning');eq(ret.carrierHangars,[{id:'survivor',fighters:47}]);assert.equal(ret.birthBacinoAt,123);assert.equal(ret.crepuscoloDamaged,true);eq(ret.cargo,{metal:27,crystal:31,deuterium:500});
      // Actual return, including the damaged special ship at its original dock.
      const before=plain(p.resources);setTime(ret.returnTime);M.processFleetsAndBots(u,ret.returnTime);M.processFleetsAndBots(u,ret.returnTime+1);
      eq(p.mothershipHangars,[{id:'survivor',fighters:47}]);assert.equal(p.fleet.mothership,1);assert.equal(p.fleet.crepuscolo,undefined);assert.notEqual(p.bacinoSpaziale.crepuscolo.status,'active');assert.notEqual(p.bacinoSpaziale.crepuscolo.status,'inMission');
      eq(p.resources,{metal:before.metal+27,crystal:before.crystal+31,deuterium:before.deuterium+500});assert.equal(u.fleetsInFlight.length,0);
    } finally {M.generateProceduralSlot=oldGen;G.generateProceduralSlot=oldPublicGen;M.resolveCombat=oldCombat;G.resolveCombat=oldPublicCombat;setTime(epoch);}
  });
}
for(const type of ['missing','other-coords','valid']) test(`BOT raid ${type}: no reassignment`,()=>{
  setTime(epoch);const u=uni(1),p=u.planets[0];u.botMode='hostile';u.nextBotRaidAt=epoch+1000000;
  u.incomingAttacks=[{id:'raid',fleet:{deathStar:1},tech:{},arrivalTime:epoch,targetPlanetId:type==='missing'?'removed':p.id,targetCoords:type==='other-coords'?{g:1,s:20,p:2}:{...p.coords},attackerName:'Fixture'}];
  let calls=0;const old=M.resolveCombat;M.resolveCombat=()=>{calls++;return mockCombat('attacker_win',{}, {attackerTagsAlive:{},loot:{metal:13,crystal:0,deuterium:0},attackerLosses:{},invictusLost:0});};
  try {const before=plain(p);M.processBotAI(u);M.processBotAI(u);assert.equal(u.incomingAttacks.length,0);assert.equal(calls,type==='valid'?1:0);if(type==='valid')assert.equal(p.resources.metal,before.resources.metal-13);else eq(p,before);}
  finally {M.resolveCombat=old;}
});
for(const scenario of ['moved','destroyed']) test(`Reroute ${scenario}: x20, no extra fuel, stable ETA and exact credit`,()=>{
 setTime(epoch);const u=uni(2),gal={id:'gal',coords:{g:1,s:3,p:2},resources:{metal:100,crystal:50,deuterium:1e8},orbitingFleet:{mothership:1},mothershipHangars:[{id:'m17',fighters:17}]};u.galattiche=[gal];
 const f=G.launchFleet(u,0,u.planets[1].coords,'transport',{mothership:1},{metal:75},{originType:'galattica',originGalatticaId:gal.id});f.status='returning';
 const src=plain(f.targetCoords),due=f.returnTime,flight=plain(f.fleet),cargo=plain(f.cargo);const afterDebit=plain(gal.resources);
 let destination;if(scenario==='moved'){gal.coords.s=5;destination=gal;}else{u.galattiche=[];destination=u.planets[1];}
 const base=G.getFleetSpeedAndFuel(u,flight,G.calculateDistance(src,destination.coords)).durationSec,expected=due+Math.max(1,base)*20000;
 M.processFleetsAndBots(u,due-1);assert.equal(u.fleetsInFlight[0].returnTime,due);M.processFleetsAndBots(u,due);
 const redirect=u.fleetsInFlight[0];assert.equal(redirect.arrivalTime,expected);eq(redirect.cargo,cargo);eq(redirect.carrierHangars,[{id:'m17',fighters:17}]);eq(gal.resources,afterDebit);
 const saved=plain(u),receiver=scenario==='moved'?saved.galattiche[0]:saved.planets[1],before=plain(receiver.resources);M.processFleetsAndBots(saved,expected-1);assert.equal(saved.fleetsInFlight.length,1);eq(receiver.resources,before);
 M.processFleetsAndBots(saved,expected);M.processFleetsAndBots(saved,expected+1);assert.equal(saved.fleetsInFlight.length,0);eq(receiver.mothershipHangars,[{id:'m17',fighters:17}]);assert.equal((receiver.orbitingFleet || receiver.fleet).mothership,1);assert.equal(receiver.resources.metal,before.metal+75);assert.equal(receiver.resources.deuterium,before.deuterium+(cargo.deuterium||0));
});
let bad=0;for(const [name,fn] of tests){try{fn();console.log('PASS',name);}catch(e){bad++;console.error('FAIL',name,e.message);}}
console.log('M-RESIDUI',tests.length-bad+'/'+tests.length);if(bad)process.exitCode=1;
