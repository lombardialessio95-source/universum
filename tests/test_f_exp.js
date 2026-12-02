'use strict';
// F-EXP: cap dei nuovi premi, non una nuova tabella probabilità.
// Usa i risolutori produttivi, l'orologio VM e il mock Firestore versionato F3.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const game=require('./helpers/game');
const {G,D,win,uni,plain,now,setTime}=game;
const api=win.__UniversumGalaxyModules,S=win.UniversumSiege;
const keys=['metal','crystal','deuterium'];
const eq=(a,b,msg)=>assert.deepEqual(plain(a),plain(b),msg);
const sum=o=>keys.reduce((n,k)=>n+Number(o[k]||0),0);
const cargo=(metal=0,crystal=0,deuterium=0)=>({metal,crystal,deuterium});
const add=(a,b)=>Object.fromEntries(keys.map(k=>[k,(a[k]||0)+(b[k]||0)]));
function reference(ships,already,found){
  const capacity=Object.entries(ships).reduce((n,[id,q])=>n+(D.SHIPS[id]?.cargo||0)*q,0);
  const free=Math.max(0,Math.floor(capacity-sum(already))),total=sum(found);
  const result=Object.fromEntries(keys.map(k=>[k,total>free?Math.floor((found[k]||0)*free/total):(found[k]||0)]));
  return result;
}
function rng(values,fn){const old=Math.random;let pos=0;Math.random=()=>values[pos++]??.99;try{return fn();}finally{Math.random=old;}}
const epoch=now();
function fixture(ships={smallCargo:10},load=cargo(),bh=false,hours=1){
  setTime(epoch);const u=uni(1);u.activeSieges=[];u.incomingSieges=[];u.speed=5;u.researches.expeditionTech=30;
  const f={id:'exp',mission:'explore',status:'outbound',originPlanetId:u.planets[0].id,
    originCoords:plain(u.planets[0].coords),targetCoords:{g:1,s:1,p:16},fleet:plain(ships),ships:plain(ships),cargo:plain(load),
    options:{blackHole:bh},exploreHours:hours,departureTime:epoch-60000,zoneArrivalTime:epoch-30000,
    explorationEndTime:epoch,arrivalTime:epoch,returnTime:epoch+30000,carrierHangars:[]};
  u.fleetsInFlight=[f];return {u,f,p:u.planets[0]};
}
function arrival(t,draws,enhanced=false){const oldTime=t.f.returnTime;const oldArrival=t.f.arrivalTime;
  rng(draws,()=>enhanced?S.tickSiegesAndMissions(t.u):api.handleMissionArrival(t.u,t.f,epoch));
  assert.equal(t.f.status,'returning');assert.equal(t.f.returnTime,oldTime);assert.equal(t.f.arrivalTime,oldArrival);
  return t;
}
let groups=0;
function test(name,fn){fn();groups++;console.log('PASS',name);}
const mode=process.argv[2]||'all';
function family(name,fn){if(mode==='all'||mode===name)fn();}
family('asteroids',()=>test('asteroidi: bottino oltre stiva e carico originale',()=>{
  const t=fixture({smallCargo:10},cargo(100,50,12));const found=cargo(55500,34000,0),initial=plain(t.f.cargo);
  arrival(t,[.2,.9,.8]);eq(t.f.cargo,add(initial,reference(t.f.fleet,initial,found)));
  assert(sum(t.f.cargo)<=50000);assert.match(t.u.messages[0].body,/Scartato per limite di stiva/);
}));
family('blackhole',()=>test('singolarità: stiva e premio effettivamente riportato',()=>{
  const t=fixture({smallCargo:10},cargo(1000,2000,3000),true);const before=plain(t.f.cargo);
  arrival(t,[.049999]);eq(t.f.cargo,add(before,reference(t.f.fleet,before,cargo(500000,300000,200000))));
  assert.equal(sum(t.f.cargo),50000);assert.match(t.u.messages[0].body,/Caricato:/);
}));
family('multi',()=>test('bonus multi-ora storico del tick: nessun premio oltre stiva',()=>{
  const t=fixture({smallCargo:1},cargo(100,0,0),false,4);const before=plain(t.f.cargo);const draws=[.4,.5,.6];
  const found=cargo(...[2500+draws[0]*6000,1800+draws[1]*4500,900+draws[2]*2500].map(n=>Math.floor(n*4*Math.sqrt(5))));
  arrival(t,draws,true);eq(t.f.cargo,add(before,reference(t.f.fleet,before,found)));
  const after=plain(t.f);rng([0],()=>S.tickSiegesAndMissions(t.u));eq(t.f,after,'replay offline');
}));
family('pirates',()=>test('pirati: identificativo del vettore realmente superstite e carico residuo',()=>{
  const t=fixture({mothership:2,smallCargo:2},cargo(49980,0,0));
  t.f.carrierHangars=[{id:'mother_lost',fighters:12},{id:'mh4_survivor',fighters:33}];
  const original=api.resolveCombat;let passedTags;
  api.resolveCombat=(fleet,tech,defender,opts)=>{passedTags=opts?.attackerTags?.mothership;
    return {result:'attacker_win',roundsPlayed:3,attackerSurvivors:{mothership:1},attackerLosses:{mothership:1,smallCargo:2},
      attackerTagsAlive:{mothership:['mh4_survivor']},defenderLosses:{lightFighter:12,cruiser:3},defenderFleetSurvivors:{},repairedDefenses:{},
      loot:cargo(6000,4000,1000),debris:cargo(111,222,0)};};
  try{arrival(t,[.62]);assert.ok(passedTags,'tag dei vettori assenti');eq(passedTags,['mother_lost','mh4_survivor']);eq(t.f.carrierHangars,[{id:'mh4_survivor',fighters:33}]);
    eq(t.f.cargo,cargo(49992,8,0));eq(t.f.fleet,{mothership:1});eq(t.f.ships,t.f.fleet);
    assert.match(t.u.messages[0].body,/12 M \/ 8 C \/ 0 D/);
    const pre=plain(t.p.resources);setTime(t.f.returnTime);G.processFleetsAndBots(t.u);eq(t.p.mothershipHangars,[{id:'mh4_survivor',fighters:33}]);
    eq(t.p.fleet,{mothership:1});eq(t.p.resources,add(pre,t.f.cargo));const snap=plain(t.p);G.processFleetsAndBots(t.u);eq(t.p,snap);
  }finally{api.resolveCombat=original;setTime(epoch);}
}));
family('loss',()=>test('perdite gravitazionali: manifesti superstiti durante il rientro',()=>{
  const t=fixture({mothership:3,smallCargo:10},cargo(10,20,30),true);
  t.f.carrierHangars=[{id:'a',fighters:50},{id:'b',fighters:12},{id:'c',fighters:33}];
  arrival(t,[.05]);eq(t.f.ships,{mothership:2,smallCargo:7});eq(t.f.fleet,t.f.ships);
  eq(t.f.carrierHangars,[{id:'a',fighters:50},{id:'b',fighters:12}]);eq(t.f.cargo,cargo(10,20,30));
}));
family('combat-real',()=>{
  const orig=api.resolveCombat;
  try {
    for (let seed=1;seed<=12;seed++) {
      const t=fixture({mothership:2,lightFighter:12,smallCargo:3},cargo(100,50,5));
      t.f.carrierHangars=[{id:'one',fighters:12},{id:'two',fighters:33}];
      const manifest=plain(t.f.carrierHangars),initial=plain(t.f.cargo);let battle;
      let x=seed;const random=()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
      api.resolveCombat=(ships,tech,defender,opts)=>{battle=orig(ships,tech,defender,{...opts,random});return battle;};
      arrival(t,[.7]);eq(t.f.fleet,battle.attackerSurvivors);eq(t.f.ships,t.f.fleet);
      eq(t.f.carrierHangars,manifest.filter(h=>battle.attackerTagsAlive.mothership.includes(h.id)));
      eq(t.f.cargo,add(initial,reference(t.f.fleet,initial,cargo(battle.loot.metal,battle.loot.crystal,0))));
      groups++;
    }
    for (const bh of [true,false]) {
      const t=fixture({mothership:2},cargo(1,2,3),bh);
      t.f.carrierHangars=[{id:'dup',fighters:12},{id:'dup',fighters:33}];
      const before=plain(t.u);assert.throws(()=>rng([bh?.1:.7],()=>api.handleMissionArrival(t.u,t.f)),/Manifesto/);eq(t.u,before);groups++;
    }
  } finally {api.resolveCombat=orig;}
  console.log('PASS 12 actual pirate combat seeds + 2 invalid manifest guards');
});
family('launches',()=>{
  const C=win.UniversumMissionsCore, target={g:1,s:1,p:16},ships={smallCargo:10},initial=cargo(100,50,12);
  for(const mode of ['direct','enhanced','galattica']) {
    setTime(epoch);const u=uni(1);u.speed=5;u.researches={...u.researches,computerTech:10,expeditionTech:4};u.activeSieges=[];u.incomingSieges=[];
    const p=u.planets[0];p.fleet=plain(ships);const gal={id:'g1',name:'Galattica',coords:{g:1,s:4,p:2},resources:cargo(1e9,1e9,1e9),orbitingFleet:plain(ships)};
    const options={fuelPercent:50,exploreHours:1,blackHole:true};let source=p;
    if(mode==='galattica'){u.galattiche=[gal];source=gal;Object.assign(options,{originType:'galattica',originGalatticaId:gal.id});}
    const quote=mode==='galattica'?G.getGalatticaFlightStats(u,ships,gal.coords,target,'explore',50):C.getAdjustedFlightStats(u,ships,G.calculateDistance(p.coords,target),50,1,'explore',mode);
    const before=plain(source.resources);const launch=mode==='enhanced'?S.launchEnhancedFleet:G.launchFleet;
    const f=launch(u,0,target,mode==='galattica'?'explore':'expedition',ships,initial,options);
    eq(source.resources,{metal:before.metal-initial.metal,crystal:before.crystal-initial.crystal,deuterium:before.deuterium-initial.deuterium-quote.fuelCost-50000});
    const times=[f.departureTime,f.arrivalTime,f.returnTime,f.zoneArrivalTime,f.explorationEndTime];
    setTime(f.arrivalTime);rng([0],()=>G.processFleetsAndBots(u));eq(f.cargo,add(initial,reference(ships,initial,cargo(500000,300000,200000))));
    eq([f.departureTime,f.arrivalTime,f.returnTime,f.zoneArrivalTime,f.explorationEndTime],times);const afterDebit=plain(source.resources);
    const saved=plain(u);setTime(f.returnTime);G.processFleetsAndBots(saved);const home=mode==='galattica'?saved.galattiche[0]:saved.planets[0];
    eq(home.resources,add(afterDebit,f.cargo));assert.equal((home.orbitingFleet||home.fleet).smallCargo,10);eq(saved.fleetsInFlight,[]);const snapshot=plain(home);G.processFleetsAndBots(saved);eq(home,snapshot);groups++;
  }
  console.log('PASS 3 launch/arrival/serialized return routes: direct, enhanced alias, Galattica; BH fee unchanged');setTime(epoch);
});
family('matrix',()=>{
  const before=JSON.stringify(D.SHIPS);let cases=0;
  for(const ships of [{},{solarSatellite:1},{smallCargo:1},{smallCargo:10,largeCargo:1},{mothership:2,lightFighter:5},{deathStar:4},{invictus:1},{crepuscolo:1}]){
    const capacity=Object.entries(ships).reduce((n,[k,v])=>n+D.SHIPS[k].cargo*v,0);
    for(const loaded of [0,1,Math.max(0,capacity-100),Math.max(0,capacity-1),capacity,capacity+1,capacity+100]){
      const start=cargo(Math.floor(loaded/3),Math.floor(loaded/4),loaded-Math.floor(loaded/3)-Math.floor(loaded/4));
      for(const wanted of [cargo(),cargo(1),cargo(2,3,5),cargo(34820,13084,9631),cargo(500000,300000,200000),cargo(0,0,25000),cargo(80000)]){
        const snap=plain(start),found=plain(wanted),expected=reference(ships,start,wanted);
        const out=api.limitExplorationLoot(ships,start,wanted);eq(out,expected);eq(start,snap);eq(wanted,found);
        const x=plain(start);eq(api.creditExplorationLoot(ships,x,wanted),expected);eq(x,add(start,expected));
        assert(sum(out)<=Math.max(0,capacity-loaded));assert(sum(x)<=Math.max(capacity,loaded));cases++;
      }
    }
  }
  // Oracolo indipendente tramite disuguaglianza esatta, incluso vicino a MAX_SAFE.
  const ships={smallCargo:Math.floor(Number.MAX_SAFE_INTEGER/5000)},capacity=ships.smallCargo*5000;
  const desired=cargo(3002399751580330,3002399751580330,3002399751580331);
  const out=api.limitExplorationLoot(ships,cargo(1),desired),free=BigInt(capacity-1),total=BigInt(sum(desired));
  for(const k of keys){const a=BigInt(out[k]);assert(a*total<=BigInt(desired[k])*free);assert((a+1n)*total>BigInt(desired[k])*free);}
  assert(sum(out)<=capacity-1);eq(JSON.stringify(D.SHIPS),before);
  for(const bad of [cargo(-1),cargo(Infinity),cargo(NaN),cargo(.5)]){
    const start=cargo(2,3,4);assert.throws(()=>api.creditExplorationLoot({smallCargo:1},start,bad),/non rappresentabile/);eq(start,cargo(2,3,4));
  }
  console.log('PASS cap oracle',cases,'combinations + large exact arithmetic + invalid inputs');groups++;
});
family('events',()=>{
  for(const roll of [0,.349999,.35,.549999,.55,.619999,.80,.99999]){
    const t=fixture({smallCargo:1},cargo(5,6,7));const before=plain(t.p.resources),start=plain(t.f.cargo);arrival(t,[roll,.3,.4]);
    if(roll<.35)eq(t.f.cargo,add(start,reference(t.f.fleet,start,cargo(28500,22000,0))));
    else if(roll<.55){eq(t.f.ships,{smallCargo:1,lightFighter:5,cruiser:1});eq(t.f.cargo,start);}
    else if(roll<.62){eq(t.f.ships,{smallCargo:1,deathStar:1});eq(t.p.resources,{...before,metal:before.metal-250000,crystal:before.crystal-125000});eq(t.f.cargo,start);}
    else {eq(t.f.ships,{smallCargo:1});eq(t.f.cargo,start);}
    if(roll<.55||roll>=.62)eq(t.p.resources,before);
    groups++;
  }
  for(const key of ['metal','crystal']){const t=fixture({smallCargo:1},cargo(5,0,0));t.p.resources[key]=0;const before=plain(t.p.resources);
    arrival(t,[.55]);eq(t.f.cargo,cargo(5000,0,0));eq(t.f.ships,{smallCargo:1});eq(t.p.resources,before);groups++;}
  for(const roll of [.35,.999999]){const t=fixture({smallCargo:1},cargo(0,20,30),true);arrival(t,[roll]);eq(t.f.cargo,cargo(0,20,4980));groups++;}
  for(const roll of [.05,.349999]){const t=fixture({smallCargo:1},cargo(10,20,30),true);arrival(t,[roll]);eq(t.f.fleet,{smallCargo:0});eq(t.f.cargo,cargo(10,20,30));groups++;}
  for(const kind of ['free','occupied','none','blackhole','threshold-hours','threshold-ships','threshold-roll']){
    const def=D.CREPUSCOLO;
    const t=fixture({deathStar:kind==='threshold-ships'?def.wreckMinDeathStars-1:def.wreckMinDeathStars},cargo(),kind==='blackhole',kind==='threshold-hours'?def.wreckExploreHours-1:def.wreckExploreHours);
    if(kind!=='none')t.p.bacinoSpaziale={status:'active',invictusActive:0,invictusConstructions:[],everUsed:false};
    if(kind==='occupied')t.p.bacinoSpaziale.crepuscolo={status:'active'};
    arrival(t,[kind==='threshold-roll'?def.wreckChance:0,.99,.99]);
    if(kind==='free'){assert.equal(t.p.bacinoSpaziale.crepuscolo.status,'repairing');assert.equal(t.p.bacinoSpaziale.crepuscolo.projectKind,'wreck');assert.equal(t.p.bacinoSpaziale.crepuscolo.daysTotal,def.wreckRepairDays);eq(t.f.cargo,cargo());}
    else if(kind==='occupied'){assert.equal(t.p.bacinoSpaziale.crepuscolo.status,'active');eq(t.f.cargo,cargo());}
    else if(kind==='none')eq(t.f.cargo,cargo());
    else assert(!t.p.bacinoSpaziale.crepuscolo);
    groups++;
  }
  // No retroactive clipping of cargo already rewarded, including legacy saves.
  const t=fixture({smallCargo:1},cargo(60000,10,20));t.f.status='returning';const before=plain(t.p.resources);
  setTime(t.f.returnTime);G.processFleetsAndBots(t.u);eq(t.p.resources,add(before,t.f.cargo));eq(t.u.fleetsInFlight,[]);
  const snap=plain(t.p);G.processFleetsAndBots(t.u);eq(t.p,snap);setTime(epoch);groups++;
  console.log('PASS event boundaries, ship recovery, repair debit, wreck, black-hole, saved return');
});
// The existing versioned mock checks reads before writes, atomic commit and retries.
// Compile its bootstrap only; no historical F3 cases are rerun in this test.
if(mode==='all'||mode==='online'){
 const harness=fs.readFileSync(path.join(__dirname,'test_fase3_online.js'),'utf8');
 const marker='(async()=>{\n const {uni,p}=setup();';assert(harness.includes(marker));
 const code=harness.slice(0,harness.indexOf(marker))+String.raw`
 const keys=['metal','crystal','deuterium'];const sum=o=>keys.reduce((n,k)=>n+Number(o[k]||0),0);
 const res=(metal=0,crystal=0,deuterium=0)=>({metal,crystal,deuterium});
 const add=(a,b)=>Object.fromEntries(keys.map(k=>[k,(a[k]||0)+(b[k]||0)]));
 const eq=(a,b,msg)=>assert.deepStrictEqual(clone(a),clone(b),msg);
 const api=win.__UniversumMPModules;
 let groups=0;const seed=(ships,load,opts={})=>{
   const {uni,p}=setup();game.setTime(Date.now());p.fleet={};p.mothershipHangars=[];store.set(t+'/planets/1_1_2',clone(p));
   const id='expedition-test',ref=docRef(t+'/fleets/'+id),now=Date.now();
   const f={id,schemaVersion:2,status:'outbound',phase:'IN VIAGGIO',resolved:false,mission:'expedition',attackerUid:'u1',attackerName:'Alice',
     attackerTech:{expeditionTech:4},expeditionHours:4,originKey:'1_1_2',originCoords:{g:1,s:1,p:2},targetKey:'1_1_16',targetCoords:{g:1,s:1,p:16},
     departureTime:now-120000,arrivalTime:now-1000,returnTime:now+60000,ships:clone(ships),fleet:clone(ships),cargo:clone(load),carrierHangars:[],...opts};
   store.set(ref.path,clone(f));win.UniversumUI.state.currentUniverse=uni;uni.fleetsInFlight=[clone(f)];
   api.getLiveFleetDocs=()=>[{id,ref,data:()=>clone(store.get(ref.path))}];api.processEmbargoFleets=async()=>{};return {uni,p,f,ref,id};
 };
 async function draw(seq,fn){const old=Math.random;let i=0;Math.random=()=>seq[i++]??.99;try{return await fn();}finally{Math.random=old;}}
 const resolve=()=>MP.resolveArrivedOnlineFleets('F3',1);
 function expected(f,draws){const mult=(1+4*.25)*(1+(4-1)*.22),found=res(Math.floor((8000+draws[1]*14000)*mult),Math.floor((5000+draws[2]*9000)*mult),Math.floor((2000+draws[3]*5000)*mult));
   const cap=Object.entries(f.ships).reduce((n,[k,q])=>n+game.D.SHIPS[k].cargo*q,0),free=Math.max(0,cap-sum(f.cargo)),total=sum(found);
   return {found,load:add(f.cargo,Object.fromEntries(keys.map(k=>[k,total>free?Math.floor(found[k]*free/total):found[k]])))};
 }
 (async()=>{
   const draws=[.2,.99,.99,.99];
   for(const ships of [{smallCargo:10},{smallCargo:1},{largeCargo:10},{espionageProbe:1},{mothership:1,smallCargo:2}]){
    for(const m of [0,100,Math.max(0,Object.entries(ships).reduce((n,[k,q])=>n+game.D.SHIPS[k].cargo*q,0)-1)]){
      const {f,ref,uni}=seed(ships,res(m));if(ships.mothership){const saved=store.get(ref.path);saved.carrierHangars=[{id:'mh4_carrier',fighters:33}];}
      const e=expected(f,draws);await draw(draws,resolve);const after=clone(store.get(ref.path));
      assert.equal(after.status,'returning');assert.equal(after.returnTime,f.returnTime);eq(after.cargo,e.load);eq(after.ships,ships);
      eq(uni.fleetsInFlight[0].cargo,e.load);if(ships.mothership)eq(after.carrierHangars,[{id:'mh4_carrier',fighters:33}]);
      const msg=[...store].filter(([p])=>p.startsWith(t+'/messages/'));assert.equal(msg.length,1);assert.match(msg[0][1].body,/Caricato:/);
      await draw([0,.99,.99,.99],resolve);eq(store.get(ref.path),after);assert.equal([...store.keys()].filter(p=>p.startsWith(t+'/messages/')).length,1);groups++;
    }
   }
   // Exact returned cargo: checkpoint/receipt and replay are performed by the real mock resolver.
   const a=seed({smallCargo:10},res(200,20,30));const e=expected(a.f,draws);await draw(draws,resolve);
   await a.ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1});await resolve();assert.equal(store.get(a.ref.path).resolved,true);
   const home=store.get(t+'/planets/1_1_2');eq(home.inbox.fleet,{smallCargo:10});eq(home.inbox.resources,e.load);const snap=clone(home);await resolve();eq(store.get(t+'/planets/1_1_2'),snap);groups++;
   // Historical return is not re-capped, and recall grants no fresh loot.
   for(const mission of ['expedition','recall']){const x=seed({smallCargo:1},res(60000,10,20),{mission,status:'returning',returnTime:Date.now()-1,arrivalTime:Date.now()-1});await draw([0],resolve);eq(store.get(t+'/planets/1_1_2').inbox.resources,x.f.cargo);groups++;}
   for(const roll of [.55,.779999,.78,.99999]){const x=seed({smallCargo:1},res(100));await draw([roll,.5],resolve);const after=store.get(x.ref.path);eq(after.cargo,x.f.cargo);assert.equal(after.ships.lightFighter||0,roll<.78?Math.max(1,Math.floor((1+.5*3)*(1+4*.15))):0);groups++;}
   // Existing BH flag is deliberately NOT a version discriminator: diagnostic only.
   // Both legacy unresolved modes retain their existing event selection in this candidate.
   const h=seed({smallCargo:10},res(),{blackHole:true});const he=expected(h.f,draws);await draw(draws,resolve);eq(store.get(h.ref.path).cargo,he.load);assert.equal(store.get(h.ref.path).blackHole,true);groups++;
   // A failed transaction leaves cargo, ships, and messages unchanged; a lost ACK
   // after commit cannot reroll the event on the next resolver pass.
   for(const afterCommit of [false,true]){const x=seed({smallCargo:10},res());const before=clone([...store]);const orig=db.runTransaction,notify=api._mpNotifyError;let errors=0;
     api._mpNotifyError=()=>errors++;
     db.runTransaction=afterCommit?async fn=>{await orig.call(db,fn);throw Error('ACK persa');}:async fn=>orig.call(db,async tx=>{await fn(tx);throw Error('prima del commit');});
     try{await draw(draws,resolve);assert.equal(errors,1);if(!afterCommit)eq([...store],before);else assert.equal(store.get(x.ref.path).status,'returning');}
     finally{db.runTransaction=orig;api._mpNotifyError=notify;}
     await draw(draws,resolve);eq(store.get(x.ref.path).cargo,expected(x.f,draws).load);assert.equal([...store.keys()].filter(p=>p.startsWith(t+'/messages/')).length,1);groups++;
   }
   // Existing online schema alias is normalized before reward selection.
   const alias=seed({smallCargo:10},res(20),{mission:'explore'});await draw(draws,resolve);eq(store.get(alias.ref.path).cargo,expected(alias.f,draws).load);groups++;
   // Two independent resolver instances share the versioned mock. Both see
   // the outbound snapshot; the retry must observe the committed transition.
   const racing=seed({smallCargo:10},res(10));const secondApi={...api},secondWin={...win,__UniversumMPModules:secondApi};
   vm.runInNewContext(fs.readFileSync(path.join(base,'modules/online/combat-resolver.js'),'utf8'),{window:secondWin,Date,Math,console});
   await draw([.2,.99,.99,.99,.2,.99,.99,.99],()=>Promise.all([resolve(),secondApi.resolveArrivedOnlineFleets('F3',1)]));
   assert.equal(store.get(racing.ref.path).status,'returning');assert(sum(store.get(racing.ref.path).cargo)<=50000);
   assert.equal([...store.keys()].filter(p=>p.startsWith(t+'/messages/')).length,1);groups++;
   // Actual Galattica dispatch + return, not only an outbound resolver seed.
   const g=setup();game.setTime(Date.now());g.uni.galattiche=[{id:'g1',name:'Galattica',coords:{g:1,s:5,p:1},resources:res(1e9,1e9,1e9),orbitingFleet:{smallCargo:10}}];
   g.uni.researches.expeditionTech=4;win.UniversumUI.state.currentUniverse=g.uni;
   const fl=await api.launchGalattica(g.uni,'g1',{g:1,s:5,p:16},'explore',{smallCargo:10},res(200),{exploreHours:4,fuelPercent:50});
   const originalFlight=clone(fl);const fr=docRef(t+'/fleets/'+fl.id),gr=docRef(t+'/galattiche/u1~g1'),beforeGal=clone(store.get(gr.path).state);
   assert.equal(fl.originGalatticaKey,'u1~g1');assert.equal(beforeGal.orbitingFleet.smallCargo,0);
   const plannedReturn=Date.now()+60000;await fr.update({arrivalTime:Date.now()-1,returnTime:plannedReturn});api.getLiveFleetDocs=()=>[{id:fl.id,ref:fr,data:()=>clone(store.get(fr.path))}];
   api.processEmbargoFleets=async()=>{};await draw(draws,resolve);const after=clone(store.get(fr.path));assert.equal(after.status,'returning');assert.equal(after.returnTime,plannedReturn);eq(after.cargo,expected({...originalFlight,ships:{smallCargo:10}},draws).load);
   await fr.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1});await resolve();assert.equal(store.get(fr.path).status,'completed');const gs=clone(store.get(gr.path).state);eq(gs.resources,add(beforeGal.resources,after.cargo));assert.equal(gs.orbitingFleet.smallCargo,10);
   await resolve();eq(store.get(gr.path).state,gs);groups++;
   // Real ordinary departure transaction, then the unchanged legacy outcome
   // policy and new cap. The paid black-hole fee remains distinct.
   const b=setup();game.setTime(Date.now());b.p.fleet={smallCargo:10};b.p.mothershipHangars=[];b.uni.researches.expeditionTech=4;store.set(t+'/planets/1_1_2',clone(b.p));win.UniversumUI.state.currentUniverse=b.uni;
   const q=game.win.UniversumMissionsCore.getAdjustedFlightStats(b.uni,{smallCargo:10},game.G.calculateDistance(b.p.coords,{g:1,s:1,p:16}),50,4,'explore','online');const pre=clone(b.p.resources);
   const dep=await MP.launchOnlineFleet(b.uni,0,{g:1,s:1,p:16},'explore',{smallCargo:10},res(100),{exploreHours:4,fuelPercent:50,blackHole:true});
   eq(b.p.resources,{...pre,metal:pre.metal-100,deuterium:pre.deuterium-q.fuelCost-q.holdFuelCost-50000});assert.equal(dep.blackHole,true);
   const originalDeparture=clone(dep);const dr=docRef(t+'/fleets/'+dep.id);await dr.update({arrivalTime:Date.now()-1,returnTime:Date.now()+60000});api.getLiveFleetDocs=()=>[{id:dep.id,ref:dr,data:()=>clone(store.get(dr.path))}];
   await draw(draws,resolve);eq(store.get(dr.path).cargo,expected(originalDeparture,draws).load);assert.equal(store.get(dr.path).status,'returning');groups++;
   console.log('PASS online real resolver + versioned Firestore mock',groups,'groups; no SDK');
 })().catch(e=>{console.error(e.stack);process.exitCode=1;});
 `;
 const m=new Module(__filename,module);m.filename=__filename;m.paths=module.paths;m._compile(code,__filename);
}
console.log('F-EXP offline groups',groups,'PASS');
