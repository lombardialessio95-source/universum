'use strict';
const assert=require('node:assert/strict');
const {G,D,win,uni,plain,now,setTime}=require('./helpers/game');
const logic=win.__UniversumGalaxyModules;
const epoch=now();
const zero=()=>({metal:0,crystal:0,deuterium:0});
const eq=(a,b,msg)=>assert.deepEqual(plain(a),plain(b),msg);
const random=(r,fn)=>{const prev=Math.random;Math.random=()=>r;try{return fn();}finally{Math.random=prev;}};
function bot(u){for(let s=2;s<20;s++)for(let p=1;p<16;p++){const slot=G.generateProceduralSlot(u,1,s,p);if(slot.ownerType==='bot')return slot;}throw Error('No BOT fixture');}
function offline(ships,cargo,gal=false,legacy=false){
 setTime(epoch);const u=uni(1);u.botMode='passive';u.researches.espionageTech=8;
 const p=u.planets[0];p.fleet=plain(ships);p.mothershipHangars=[];
 const slot=bot(u),key=slot.key,target=slot.coords;
 u.galaxyDeltas[key]={debris:{metal:19,crystal:7},sentinel:'keep',fleetOverride:{espionageProbe:20,lightFighter:7,solarSatellite:2}};
 let source=p,opts={fuelPercent:10};
 if(gal){source={id:'g-spy',coords:{g:1,s:1,p:3},orbitingFleet:plain(ships),resources:plain(p.resources),mothershipHangars:[]};u.galattiche=[source];opts={...opts,originType:'galattica',originGalatticaId:source.id};}
 if(ships.mothership){source.mothershipHangars=[{id:'mother-valid-1',fighters:12}];opts.carrierIds=['mother-valid-1'];}
 let f;
 if(legacy){f={id:'legacy',mission:'spy',status:'outbound',originPlanetId:p.id,originCoords:p.coords,targetCoords:target,arrivalTime:epoch+1000,returnTime:epoch+2000,fleet:plain(ships),ships:plain(ships),cargo:plain(cargo)};p.fleet={};u.fleetsInFlight=[f];}
 else f=G.launchFleet(u,0,target,'spy',ships,cargo,opts);
 return {u,p,source,f,key,target,gal};
}
function arrive(t,r){setTime(t.f.arrivalTime);random(r,()=>G.processFleetsAndBots(t.u,now()));}
function finish(t){setTime(t.f.returnTime);G.processFleetsAndBots(t.u,now());}
for(const d of [-3,-2,0,2,3])for(let n=1;n<=16;n++){
 const t=offline({espionageProbe:n},zero(),false,true);
 setTime(t.f.arrivalTime);
 const slot=G.generateProceduralSlot(t.u,t.target.g,t.target.s,t.target.p);
 if(slot.tech.espionageTech<d) continue;
 t.f.spyDepartureTech={espionageTech:slot.tech.espionageTech-d};
 t.u.researches.espionageTech=99;
 arrive(t,.99);
 const r=t.u.spyReports[0],offset={[-3]:-9,[-2]:-4,0:0,2:4,3:9}[d];
 for(const [limit,k] of [[2,'fleet'],[3,'defenses'],[5,'buildings'],[7,'tech']])eq(r[k],n>=limit+offset?slot[k]:null);
 finish(t);finish(t);assert.equal(t.u.spyReports.length,1);
}
setTime(epoch);
// Oracle indipendente: odds, monotonia e soglie.
const risk=logic.spyInterceptionChance;
let comparisons=0;
for (const probes of [1,2,4,50,1000]) for (const n of [1,2,100,10000]) {
 for (const a of [0,5,30]) for (const d of [0,5,30]) {
  const ratio=probes*n*2**((d-a)/2)/400;
  const got=risk(probes,a,d,{solarSatellite:n});
  assert(Math.abs(got-.85*ratio/(1+ratio))<1e-12);
  assert(risk(probes+1,a,d,{lightFighter:n})>=got);
  assert(risk(probes,a,d,{lightFighter:n+1})>=got);
  assert(risk(probes,a,d+1,{lightFighter:n})>=got);
  assert(risk(probes,a+1,d,{lightFighter:n})<=got);
  comparisons++;
 }
}
assert.equal(risk(0,0,20,{solarSatellite:20}),0);
assert.equal(risk(1.5,0,20,{solarSatellite:20}),0);
assert.equal(risk(4,0,20,{rocketLauncher:100}),0);
assert.equal(risk(4,0,10000,{solarSatellite:Number.MAX_SAFE_INTEGER}),.85);
assert.throws(()=>logic.mergeSpyDebris({crystal:Number.MAX_SAFE_INTEGER},{metal:0,crystal:300}),/non rappresentabili/);
let rng=logic.spyBattleRandom(42),hits=0;
for(let i=0;i<100000;i++) if(rng()<risk(4,9,9,{lightFighter:100}))hits++;
assert(Math.abs(hits-42500)<450);
console.log('PASS modello UNIVERSUM',comparisons,'confronti, 100000 tiri:',hits);

function expected(ships,tech,slot,hangars=[],draw=0) {
 if (draw>=risk(ships.espionageProbe,tech.espionageTech,slot.tech.espionageTech,slot.fleet)) return null;
 return logic.resolveSpyInterception(ships,tech,slot,hangars,[],logic.spyBattleRandom(Math.floor(draw*4294967296)));
}
let cycles=0;
for (const gal of [false,true])for(const ships of [{espionageProbe:1},{espionageProbe:4},{espionageProbe:1,smallCargo:1},{espionageProbe:1,mothership:1}])for(const r of [0,.99]){
 const load={metal:1,crystal:0,deuterium:0};const t=offline(ships,load,gal);
 const tech=t.f.spyDepartureTech, hangars=plain(t.f.carrierHangars), arrival=t.f.arrivalTime,back=t.f.returnTime;
 t.u.researches.espionageTech=30; // Il volo conserva il livello alla partenza.
 setTime(arrival);
 const slot=G.generateProceduralSlot(t.u,t.target.g,t.target.s,t.target.p);
 const combat=expected(ships,tech,slot,hangars,r);
 const survivors=combat?.attackerSurvivors || ships;
 arrive(t,r);eq(t.f.ships,survivors);
 assert.equal(t.f.arrivalTime,arrival);assert.equal(t.f.returnTime,back);
 const report=t.u.spyReports[0];
 eq(report.resources,slot.resources);
 const gap=slot.tech.espionageTech-tech.espionageTech, diff=ships.espionageProbe-gap*Math.abs(gap)-2;
 eq(report.buildings,diff>=3?slot.buildings:null);eq(report.tech,diff>=5?slot.tech:null);
 eq(report.fleet,diff>=0?slot.fleet:null);eq(report.defenses,diff>=1?slot.defenses:null);
 eq(t.u.galaxyDeltas[t.key].debris,combat?logic.mergeSpyDebris(slot.debris,combat.debris):slot.debris);
 if(combat){eq(t.u.galaxyDeltas[t.key].fleetOverride,combat.defenderFleetSurvivors);eq(t.u.galaxyDeltas[t.key].defensesOverride,combat.repairedDefenses);}
 const before=plain(t.source.resources), alive=Object.values(survivors).some(n=>n>0);
 eq(t.f.cargo,alive?load:zero());finish(t);assert.equal(t.u.fleetsInFlight.length,0);
 for(const [id,n] of Object.entries(survivors))assert.equal((gal?t.source.orbitingFleet:t.p.fleet)[id],n);
 eq(t.source.resources,alive?{...before,metal:before.metal+1}:before);
 eq(t.source.mothershipHangars,combat?.attackerHangars || hangars);
 const snap=plain(t.u);G.processFleetsAndBots(t.u,now());eq(t.u,snap);cycles++;
}
for(const [ships,hasCargo] of [[{smallCargo:1},true],[{espionageProbe:1.5},false]]){
 const t=offline(ships,{metal:hasCargo?7:0,crystal:0,deuterium:0},false,true);
 arrive(t,0);assert.equal((t.u.spyReports || []).length,0);eq(t.f.fleet,ships);
}
{
 const rich={fleet:{solarSatellite:1},defenses:{rocketLauncher:4},tech:{},resources:{metal:1e6},moon:{},bacinoSpaziale:{status:'active'}};
 const fought=logic.resolveSpyInterception({espionageProbe:1,deathStar:10},{},rich,[],[],()=>0);
 eq(fought.loot,zero());assert(!fought.moonDestroyed && !fought.planetDestroyed && !fought.bacinoDestroyed);
 assert((fought.defenderLosses.rocketLauncher||0)>0);assert((fought.repairedDefenses.rocketLauncher||0)>0);
 const againstProbe=logic.resolveSpyInterception({espionageProbe:4},{},{fleet:{solarSatellite:1},defenses:{},tech:{}},[],[],()=>0);
 eq(againstProbe.attackerSurvivors,{espionageProbe:4});
}
console.log('PASS offline',cycles,'cicli, legacy, perdite reali, nessun bottino o distruzione strutture');
const parity=[];
for(const gal of [false,true])for(const draw of [0,.99]){
 const ships={espionageProbe:3,lightFighter:12},load={metal:1,crystal:0,deuterium:0};
 const {u,f,key,target}=offline(ships,load,gal);
 setTime(f.arrivalTime);
 const slot=G.generateProceduralSlot(u,target.g,target.s,target.p);
 const tech=plain(f.spyDepartureTech);
 arrive({u,f},draw);
 parity.push(plain({ships,load,slot,tech,draw,result:{ships:f.ships,cargo:f.cargo,delta:u.galaxyDeltas[key]}}));
}
setTime(epoch);

// Online: same versioned in-memory backend as F-COMB; no SDK or Rules emulator.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const harness=fs.readFileSync(path.join(__dirname,'test_fase3_online.js'),'utf8');
const marker='(async()=>{\n const {uni,p}=setup();';assert(harness.includes(marker));
const conflictMarker='if (conflict) continue;';assert(harness.includes(conflictMarker));
const commitMarker='writes.forEach((w) => w());';assert(harness.includes(commitMarker));
const readMarker='await fn(tx);';assert(harness.includes(readMarker));
const docMarker="'auto_' + String(store.size).padStart(6,'0')";assert(harness.includes(docMarker));
const bootstrap='let spyConflicts=0,spyRetryPath=null,spyFailBefore=false,spyFailAfter=false,spyMessageId=0;\n'+harness.slice(0,harness.indexOf(marker))
 .replace(docMarker,"'auto_' + String(++spyMessageId).padStart(6,'0')")
 .replace(readMarker,readMarker+'\n if(spyRetryPath){bump(spyRetryPath);spyRetryPath=null;} if(spyFailBefore){spyFailBefore=false;throw Error("injected precommit");}')
 .replace(conflictMarker,'if(conflict){spyConflicts++;continue;}')
 .replace(commitMarker,commitMarker+'\n if(spyFailAfter){spyFailAfter=false;throw Error("injected lost ACK");}');
const online=String.raw`
const api=win.__UniversumMPModules,logic=game.win.__UniversumGalaxyModules;
const origin=t+'/planets/1_1_2',target=t+'/planets/1_3_2';
const zero=()=>({metal:0,crystal:0,deuterium:0});
const eq=(a,b)=>assert.deepStrictEqual(clone(a),clone(b));
const reports=()=>[...store].filter(([k])=>k.startsWith(t+'/messages/')).map(([,v])=>v);
function fixture(changes={},defenderTech={espionageTech:8,weaponsTech:4}){
 const {uni,p,enemy}=setup();game.setTime(Date.now());p.fleet={};p.mothershipHangars=[];store.set(origin,clone(p));
 Object.assign(enemy,{debris:{metal:19,crystal:7},fleet:{deathStar:1,solarSatellite:2},defenses:{rocketLauncher:3}},changes);
 store.set(target,clone(enemy));store.set(t+'/players/u2',{serviceRevision:0,researches:defenderTech});
 win.UniversumUI.state.currentUniverse=uni;
 api.getLiveFleetDocs=()=>[...store.keys()].filter(k=>k.startsWith(t+'/fleets/')).map(k=>({id:k.split('/').pop(),ref:docRef(k),data:()=>clone(store.get(k))}));
 api.processEmbargoFleets=async()=>{};api._mpNotifyError=(_,e)=>{throw e;};return {uni,p,enemy,defenderTech};
}
function seed(uni,id,ships,cargo,opts={}){
 const time=Date.now();
 const f={id,mission:'spy',spyTargetId:'ENEMY',status:'outbound',resolved:false,attackerUid:'u1',defenderUid:'u2',
 attackerName:'Alice',originPlanetId:uni.planets[0].id,originCoords:{g:1,s:1,p:2},targetCoords:{g:1,s:3,p:2},
 originKey:'1_1_2',targetKey:'1_3_2',ships:clone(ships),fleet:clone(ships),cargo:clone(cargo),carrierHangars:[],
 attackerTech:{espionageTech:8},departureTime:time-20000,arrivalTime:time-1000,returnTime:time+60000,...opts};
 const ref=docRef(t+'/fleets/'+id);store.set(ref.path,clone(f));bump(ref.path);uni.fleetsInFlight.push(clone(f));return {f,ref};
}
const resolve=()=>MP.resolveArrivedOnlineFleets('F3',1);
async function draw(r,fn){const old=Math.random;Math.random=typeof r==='function'?r:()=>r;try{return await fn();}finally{Math.random=old;}}
function secondClient(ids){
 const window={...win,__UniversumMPModules:{},__UniversumMPVariables:{},fbAuth:{currentUser:{uid:'u2',displayName:'Bob'}},UniversumUI:{state:{}}};
 const box={...sandbox,window};vm.createContext(box);for(const name of modulesOnline)vm.runInContext(fs.readFileSync(path.join(base,'modules','online',name),'utf8'),box,{filename:name});
 const m=window.__UniversumMPModules;m.getLiveFleetDocs=()=>ids.map(id=>({id,ref:docRef(t+'/fleets/'+id),data:()=>clone(store.get(t+'/fleets/'+id))}));m.processEmbargoFleets=async()=>{};m._mpNotifyError=(_,e)=>{throw e;};return m;
}
async function replay(){const snap=clone([...store]);await resolve();eq([...store],snap);}
(async()=>{
 let groups=0;
 // Only planetary levels at the research threshold, never forged imperial overrides.
 for (const n of [6,7]) {
  const {uni}=fixture({localResearches:{quantumPhysics:9,weaponsTech:777},fleet:{},defenses:{}},{espionageTech:8,weaponsTech:3});
  seed(uni,'local',{espionageProbe:n},zero());await draw(.99,resolve);
  const msg=reports()[0].body;
  assert.equal(msg.includes('Fisica Quantica × 9'),n===7,msg);
  assert(!msg.includes('777'));await replay();
 }
 // C09: dispatch and fully destroyed fleets, including concurrent resolution.
 for (const gal of [false,true]) {
   const {uni,p}=fixture({fleet:{},defenses:{plasmaTurret:50}});
   const ships={smallCargo:1},load={metal:100,crystal:25,deuterium:3};
   p.fleet=clone(ships);store.set(origin,clone(p));let f;
   if(gal){
     uni.galattiche=[{id:'cg',coords:{g:1,s:5,p:1},resources:clone(p.resources),orbitingFleet:clone(ships),mothershipHangars:[]}];
     f=await api.launchGalattica(uni,'cg',{g:1,s:3,p:2},'attack',ships,load,{fuelPercent:50});
   }else f=await MP.launchOnlineFleet(uni,0,{g:1,s:3,p:2},'attack',ships,load,{fuelPercent:50});
   const ref=docRef(t+'/fleets/'+f.id);
   await ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()+60000});
   const before=clone(store.get(origin));
   const second=secondClient([f.id]);
   await draw(.25,()=>Promise.all([resolve(),second.resolveArrivedOnlineFleets('F3',1)]));
   const after=store.get(ref.path);
   console.log('C09 return after destruction',gal,after.status,after.cargo);
   assert.equal(after.status,'completed');
   assert.equal(after.resolved,true);eq(after.cargo,zero());eq(after.ships,{});eq(after.fleet,{});
   assert.equal(reports().filter(x=>x.recipientUid==='u1').length,1);
   eq(store.get(origin),before);await replay();
 }
 // F06 (diary F05): the quick command needs two probes, one cannot start it.
 {
  const {uni,p}=fixture();
  p.fleet={espionageProbe:1};store.set(origin,clone(p));
  await assert.rejects(()=>MP.launchOnlineFleet(uni,0,{g:1,s:3,p:2},'spy',{espionageProbe:2}),/Navi insufficienti/);
  assert.equal(store.get(origin).fleet.espionageProbe,1);
  assert.equal(api.getLiveFleetDocs().length,0);
 }
 for(const gal of [false,true]){
  const {uni,p}=fixture({fleet:{},defenses:{}});
  const ships={battleship:3},load=zero();
  p.fleet=clone(ships);store.set(origin,clone(p));let f;
  if(gal){uni.galattiche=[{id:'g-com',coords:{g:1,s:5,p:1},resources:clone(p.resources),orbitingFleet:clone(ships),mothershipHangars:[]}];f=await api.launchGalattica(uni,'g-com',{g:1,s:3,p:2},'attack',ships,load,{fuelPercent:50});}
  else f=await MP.launchOnlineFleet(uni,0,{g:1,s:3,p:2},'attack',ships,load,{fuelPercent:50});
  const ref=docRef(t+'/fleets/'+f.id);
  assert.equal(store.get(ref.path).combatVersion,1);
  await ref.update({arrivalTime:Date.now()-1});await resolve();eq(store.get(ref.path).ships,ships);
  await ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1});await resolve();assert.equal(store.get(ref.path).resolved,true);
  await replay();
 }
 // C08 independent online thresholds, no hidden values or private keys.
 for(const d of [-3,-2,0,2,3])for(let n=1;n<=16;n++){
  const {uni}=fixture({fleet:{smallCargo:13},defenses:{rocketLauncher:17},buildings:{solarPlant:19,internal:888}}, {espionageTech:8+d,weaponsTech:7});
  seed(uni,'scan',{espionageProbe:n},zero());
  await draw(.99,resolve);
  const msg=reports()[0].body;
  const offset={[-3]:-9,[-2]:-4,0:0,2:4,3:9}[d];
  for(const [limit,token] of [[2,'× 13'],[3,'× 17'],[5,'× 19'],[7,'× 7']])assert.equal(msg.includes(token),n>=limit+offset,msg);
  assert(!msg.includes('888'));await replay();
 }
 for(const mode of ['retry','race','before','after','normal','legacy','npc']){
  const {uni,enemy}=fixture({fleet:{lightFighter:12},defenses:{rocketLauncher:3},resources:{metal:20000,crystal:20000,deuterium:20000},buildings:{},isNpc:mode==='npc',tech:{weaponsTech:4}},{weaponsTech:4});
  const ships={battleship:10,lightFighter:5},load={metal:30,crystal:10,deuterium:10};
  const {f,ref}=seed(uni,'fight',ships,load,{mission:'attack',spyTargetId:undefined,combatVersion:mode==='legacy'?undefined:1});
  const before=clone([...store]);
  const expected=game.G.resolveCombat(ships,f.attackerTech,enemy,{ordinaryAttack:true,cargo:load,random:logic.spyBattleRandom(0)});
  if(mode==='retry')spyRetryPath=target;
  if(mode==='before')spyFailBefore=true;
  if(mode==='after')spyFailAfter=true;
  if(mode==='race'){
    const second=secondClient([f.id]);await draw(0,()=>Promise.all([resolve(),second.resolveArrivedOnlineFleets('F3',1)]));
  } else if(mode==='before'||mode==='after'){
    await assert.rejects(()=>draw(0,resolve),/injected/);
    if(mode==='before'){eq([...store],before);await draw(0,resolve);}
  } else await draw(0,resolve);
  const after=store.get(ref.path);
  assert.equal(after.status,'returning');await replay();
  if(mode!=='legacy'){
    eq(after.ships,expected.attackerSurvivors);
    eq(store.get(target).defenses,expected.repairedDefenses);
    for(const k of Object.keys(load)){
      assert.equal(after.cargo[k],load[k]+expected.loot[k]);
      const victim=store.get(target);assert.equal(victim.resources[k]+(victim.inbox?.resources?.[k]||0),20000-expected.loot[k]);
    }
  }
  assert.equal(reports().filter(x=>x.recipientUid==='u1').length,1);
  await ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1});await resolve();
  eq(store.get(origin).inbox.fleet,after.ships);
  eq(store.get(origin).inbox.resources,after.cargo);await replay();
 }
 console.log('C08 80 online thresholds and 7 combat transaction groups OK');
 for(const gal of [false,true]){
  const {uni,p}=fixture({fleet:{solarSatellite:1},defenses:{}});
  const ships={espionageProbe:2,smallCargo:1},load={metal:3,crystal:2,deuterium:1};
  p.fleet=clone(ships);store.set(origin,clone(p));let f;
  if(gal){uni.galattiche=[{id:'g-spy',coords:{g:1,s:5,p:1},resources:clone(p.resources),orbitingFleet:clone(ships),mothershipHangars:[]}];f=await api.launchGalattica(uni,'g-spy',{g:1,s:3,p:2},'spy',ships,load,{fuelPercent:50});}
  else f=await MP.launchOnlineFleet(uni,0,{g:1,s:3,p:2},'spy',ships,load,{fuelPercent:50});
  assert.equal(f.spyTargetId,'ENEMY');const ref=docRef(t+'/fleets/'+f.id);
  await ref.update({arrivalTime:Date.now()-1});await draw(.99,resolve);eq(store.get(ref.path).ships,ships);
  await ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1});await resolve();assert.equal(store.get(ref.path).resolved,true);
  await replay();groups++;
 }
 for(const ships of [{espionageProbe:1},{espionageProbe:4},{espionageProbe:1,smallCargo:1},{espionageProbe:1,deathStar:4},{espionageProbe:1,mothership:1}])for(const r of [0,.99])for(const tech of [0,8,20]){
  const {uni,enemy,defenderTech}=fixture();const load={metal:1,crystal:0,deuterium:0};
  const hangars=ships.mothership?[{id:'mother-valid-1',fighters:12}]:[];
  const {f,ref}=seed(uni,'spy',ships,load,{attackerTech:{espionageTech:tech},carrierHangars:hangars});
  const chance=logic.spyInterceptionChance(ships.espionageProbe,tech,8,enemy.fleet);
  const battle=r<chance?logic.resolveSpyInterception(ships,f.attackerTech,{...enemy,tech:defenderTech},
    hangars,[],logic.spyBattleRandom(Math.floor(r*4294967296))):null;
  await draw(r,resolve);const after=store.get(ref.path),survivors=battle?.attackerSurvivors || ships;
  const alive=Object.values(survivors).some(n=>n>0);
  eq(after.ships,survivors);eq(after.cargo,alive?load:zero());
  eq(store.get(target).debris,battle?logic.mergeSpyDebris(enemy.debris,battle.debris):enemy.debris);
  eq(store.get(target).resources,enemy.resources);
  assert.equal(after.status,alive?'returning':'completed');
  const msg=reports().find(v=>v.recipientUid==='u1').body;
  const diff=ships.espionageProbe+(tech-8)*Math.abs(tech-8)-2;
  assert.equal(msg.includes("Ricerche: non rilevate."),diff<5);
  assert.equal(msg.includes('Flotta: non rilevata.'),diff<0);
  assert.equal(msg.includes('Difese: non rilevate.'),diff<1);
  assert(!msg.includes('mother-valid-1'));assert.equal(reports().length,battle?2:1);
  await replay();
  if (alive){await ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1});await resolve();
    eq(store.get(origin).inbox.fleet,survivors);eq({...zero(),...store.get(origin).inbox.resources},load);await replay();}
  groups++;
 }
 for(const change of [{ownerUid:'u3'},{id:'recreated'},{occupation:{occupierUid:'u3'}},{embargo:{attackerUid:'u3'}}]){
  const {uni}=fixture(change),original=clone(store.get(target));
  const {ref}=seed(uni,'protected',{espionageProbe:5,deathStar:2},zero());
  await draw(0,resolve);eq(store.get(ref.path).ships,{espionageProbe:5,deathStar:2});eq(store.get(target),original);
  assert.equal(reports().filter(v=>v.recipientUid!=='u1').length,0);groups++;
 }
 for(const ships of [{smallCargo:1},{espionageProbe:1.5,smallCargo:1},{}]){
  const {uni}=fixture();const load={metal:440,crystal:40,deuterium:0};
  const {ref}=seed(uni,'legacy',ships,load,{spyTargetId:undefined});
  await draw(0,resolve);assert.equal(store.get(ref.path).status,'returning');eq(store.get(ref.path).cargo,load);
  assert(!reports()[0].body.includes('Risorse:'));groups++;
 }
 for(const mode of ['retry','before','after','race','recycle']){
  const {uni}=fixture();
  const {f,ref}=seed(uni,'original',{espionageProbe:4},zero());
  const snap=clone([...store]);let draws=0;
  if(mode==='retry')spyRetryPath=target;
  if(mode==='before')spyFailBefore=true;
  if(mode==='after')spyFailAfter=true;
  if(mode==='race'){
    const second=secondClient([f.id]);await draw(0,()=>Promise.all([resolve(),second.resolveArrivedOnlineFleets('F3',1)]));
  } else if(mode==='recycle'){
    const r=seed(uni,'recycle',{recycler:1},zero(),{mission:'recycle',spyTargetId:undefined});
    await draw(0,resolve);
    const loot=store.get(r.ref.path).cargo,debris=store.get(target).debris;
    assert.equal(debris.crystal+loot.crystal,1207);assert.equal(debris.metal+loot.metal,19);
  } else if(mode==='before'||mode==='after'){
    await assert.rejects(()=>draw(0,resolve),/injected/);
    if(mode==='before'){eq([...store],snap);await draw(0,resolve);}
  } else {
    await draw(()=>{draws++;return 0;},resolve);assert.equal(draws,2,'tiro e seed riusati dopo conflitto');
  }
  assert.equal(store.get(ref.path).status,'completed');eq(store.get(ref.path).ships,{});
  if(mode!=='recycle')eq(store.get(target).debris,{metal:19,crystal:1207});
  assert.equal(reports().filter(v=>v.recipientUid==='u1' && v.title.includes('Spionaggio')).length,1);await replay();groups++;
 }
 for(const {ships,load,slot,tech,draw:r,result} of module.spyFixtures){
  const {uni,enemy}=fixture({fleet:slot.fleet,defenses:slot.defenses,debris:slot.debris},slot.tech);
  const {ref}=seed(uni,'parity',ships,load,{attackerTech:tech});
  await draw(r,resolve);
  const onlineFleet=store.get(ref.path),onlineDefender=store.get(target);
  eq(onlineFleet.ships,result.ships);
  eq(onlineFleet.cargo,result.cargo);
  eq(onlineDefender.debris,result.delta.debris);
  for(const [id,count] of Object.entries(enemy.fleet)){
    const after=result.delta.fleetOverride[id] || 0;
    assert.equal(count+(onlineDefender.inbox?.fleet?.[id] || 0),after);
  }
  groups++;
 }
 console.log('PASS online mock',groups,'scenari, inclusi conflitti in transazione e ACK persa');
})().catch(err=>{console.error(err);process.exitCode=1;});
`;
const m=new Module(__filename,module);m.filename=__filename;m.paths=module.paths;m.spyFixtures=parity;
m._compile(bootstrap+online,__filename);
