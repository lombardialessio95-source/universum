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
const mode=process.argv[2]||'all';
if(mode==='all'||mode==='red-total'){
 const t=offline({espionageProbe:1},{metal:1,crystal:0,deuterium:0});const initial=plain(t.p.resources);
 arrive(t,0);assert.equal(t.u.spyReports.length,1);assert.equal(t.u.fleetsInFlight.length,0,'no empty return');assert.equal(t.f.status,'completed');finish(t);eq(t.p.resources,initial,'no phantom cargo');eq(t.p.fleet,{espionageProbe:0});
 console.log('PASS total loss offline, report survives but cargo does not');
}
if(mode==='all'||mode==='red-debris'){
 const t=offline({espionageProbe:4},zero());arrive(t,0);eq(t.u.galaxyDeltas[t.key],{debris:{metal:19,crystal:607},sentinel:'keep',fleetOverride:{espionageProbe:20,lightFighter:7,solarSatellite:2}});
 assert.equal(t.f.ships.espionageProbe,2);const mid=plain(t.u);G.processFleetsAndBots(t.u,now());eq(t.u,mid);finish(t);assert.equal(t.p.fleet.espionageProbe,2);
 console.log('PASS destroyed probes produce exactly F-COMB debris');
}
if(mode==='all'||mode==='red-legacy'){
 const t=offline({smallCargo:1},{metal:7,crystal:0,deuterium:0},false,true);arrive(t,.99);assert.equal((t.u.spyReports||[]).length,0);eq(t.f.fleet,{smallCargo:1});eq(t.f.ships,t.f.fleet);finish(t);eq(t.p.fleet,{smallCargo:1});
 console.log('PASS legacy without probe returns escorts without manufacturing probe/intelligence');
}
if(mode!=='all' && !mode.startsWith('red-online-'))process.exit(0);
if(mode==='all'){
let matrix=0;
for(const p of [1,2,3,4,9,16,100,1000])for(const a of [0,1,5,20,50])for(const d of [0,1,5,20,50])for(const enemy of [0,1,8,100,10000]){
 // Compare independently with the pre-F-SPY algebra, NOT an OGame oracle.
 const diff=a-d+Math.floor(Math.sqrt(p));const value=enemy/(32*p)-3*diff/100;
 const chance=Math.max(.02,Math.min(.85,value));
 const exact=Math.min(.85,Math.max(.02,(enemy/(Math.max(1,p)*8))*.25-diff*.03));
 for(const r of [0,.019999,.02,.1,.5,.849999,.85,.999999,1,exact]){
  const got=logic.evaluateEspionage(p,a,d,enemy,()=>r);
  assert.equal(got.diff,diff);assert(Math.abs(got.catchChance-chance)<1e-12);assert.equal(got.intercepted,r<exact);assert.equal(got.probesLost,r<exact?Math.ceil(p/2):0);matrix++;
 }
}
let draws=0;eq(logic.evaluateEspionage(0,0,100,100,()=>{draws++;return 0;}),{diff:-100,catchChance:0,intercepted:false,probesLost:0});assert.equal(draws,0);
console.log('PASS existing formula matrix',matrix,'zero probes no RNG; legacy cap 85% not 100%');
for(const n of [0,1,2,3,100,100000,Math.floor((Number.MAX_SAFE_INTEGER-7)/300)]){
 const prev={metal:19,crystal:7};eq(logic.espionageDebris(n,prev),{metal:19,crystal:7+n*300});eq(prev,{metal:19,crystal:7});
}
assert.throws(()=>logic.espionageDebris(1,{crystal:Number.MAX_SAFE_INTEGER}),/non rappresentabili/);assert.throws(()=>logic.espionageDebris(-1,{}),/non rappresentabili/);
eq(logic.espionageDebris(1,{metal:19.5,crystal:7.25,legacy:'kept'}),{metal:19.5,crystal:307.25,legacy:'kept'});
{
 const t=offline({espionageProbe:4},zero());t.u.galaxyDeltas[t.key].debris.crystal=Number.MAX_SAFE_INTEGER;
 setTime(t.f.arrivalTime);const before=plain(t.u);assert.throws(()=>random(0,()=>G.processFleetsAndBots(t.u,now())),/non rappresentabili/);eq(t.u,before,'no partial loss on nonrepresentable debris');
}
console.log('PASS debris safe integer boundary and atomic offline guard');
let cycles=0;
for(const gal of [false,true])for(const ships of [{espionageProbe:1},{espionageProbe:4},{espionageProbe:1,smallCargo:1},{espionageProbe:1,mothership:1}])for(const r of [0,.99]){
 const cargo={metal:1,crystal:0,deuterium:0};const t=offline(ships,cargo,gal);const arrival=t.f.arrivalTime,ret=t.f.returnTime;const resources=plain(t.source.resources);
 setTime(arrival);const slot=G.generateProceduralSlot(t.u,t.target.g,t.target.s,t.target.p);const diff=t.u.researches.espionageTech-slot.tech.espionageTech+Math.floor(Math.sqrt(ships.espionageProbe));
 const lost=r===0?Math.ceil(ships.espionageProbe/2):0;const survivors={...ships,espionageProbe:ships.espionageProbe-lost};const alive=Object.values(survivors).some(n=>n>0);
 arrive(t,r);assert.equal(t.f.arrivalTime,arrival);assert.equal(t.f.returnTime,ret);eq(t.f.fleet,survivors);eq(t.f.ships,survivors);eq(t.u.galaxyDeltas[t.key].debris,{metal:19,crystal:7+300*lost});
 const report=t.u.spyReports[0];eq(report.resources,slot.resources);eq(report.fleet,diff>=0?slot.fleet:null);eq(report.defenses,diff>=1?slot.defenses:null);eq(report.buildings,diff>=2?slot.buildings:null);eq(report.tech,diff>=3?slot.tech:null);
 const snap=plain(t.u);G.processFleetsAndBots(t.u,now());eq(t.u,snap);finish(t);assert.equal(t.u.fleetsInFlight.length,0);
 const inv=t.gal?t.source.orbitingFleet:t.p.fleet;for(const [id,n] of Object.entries(survivors))assert.equal(inv[id]||0,n);
 eq(t.source.resources,alive?{...resources,metal:resources.metal+1}:resources);
 if(ships.mothership)eq(t.source.mothershipHangars,[{id:'mother-valid-1',fighters:12}]);
 const end=plain(t.u);G.processFleetsAndBots(t.u,now());eq(t.u,end);cycles++;
}
console.log('PASS offline cycles',cycles);
// Historical returning flight: no reroll, no new debris or report.
{
 const t=offline({smallCargo:1},{metal:7,crystal:0,deuterium:0},false,true);t.f.status='returning';const before=plain(t.u.galaxyDeltas);finish(t);eq(t.u.galaxyDeltas,before);assert.equal((t.u.spyReports||[]).length,0);assert.equal(t.p.fleet.smallCargo,1);
}
// Direct battle evidence: actual loss depends on the combat, not on interception.
const noEnemy=G.resolveCombat({espionageProbe:4},{},{fleet:{},defenses:{},tech:{},resources:zero()},{random:()=>.9});
const strongEnemy=G.resolveCombat({espionageProbe:4},{},{fleet:{deathStar:10},defenses:{},tech:{weaponsTech:100},resources:zero()},{random:()=>.9});
assert.equal(noEnemy.attackerLosses.espionageProbe||0,0);assert.equal(strongEnemy.attackerLosses.espionageProbe,4);eq(strongEnemy.debris,{metal:0,crystal:1200});
console.log('LIMIT same intercepted 4 probes: historical loss 2, combat empty 0, strong defense 4');
setTime(epoch);
}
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
const api=win.__UniversumMPModules;
const logic=game.win.__UniversumGalaxyModules;
const origin=t+'/planets/1_1_2',target=t+'/planets/1_3_2';
const zero=()=>({metal:0,crystal:0,deuterium:0});
const eq=(a,b,msg)=>assert.deepStrictEqual(clone(a),clone(b),msg);
const reports=()=>[...store].filter(([k])=>k.startsWith(t+'/messages/')).map(([,v])=>v);
function fixture(ships={},options={}){
 const {uni,p,enemy}=setup();game.setTime(Date.now());p.fleet=clone(ships);p.mothershipHangars=ships.mothership?[{id:'mother-valid-1',fighters:12}]:[];
 store.set(origin,clone(p));enemy.debris={metal:19,crystal:7};enemy.fleet={espionageProbe:20,lightFighter:7,solarSatellite:2};enemy.defenses={rocketLauncher:3};Object.assign(enemy,options);
 store.set(target,clone(enemy));store.set(t+'/players/u2',{serviceRevision:0,researches:{espionageTech:8}});uni.researches.espionageTech=8;store.set(t+'/players/u1',{serviceRevision:0,researches:uni.researches});
 win.UniversumUI.state.currentUniverse=uni;
 api.getLiveFleetDocs=()=>[...store.keys()].filter(k=>k.startsWith(t+'/fleets/')).map(k=>({id:k.split('/').pop(),ref:docRef(k),data:()=>clone(store.get(k))}));
 api.processEmbargoFleets=async()=>{};api._mpNotifyError=(_,e)=>{throw e;};return {uni,p,enemy};
}
function seed(uni,id,ships,cargo,opts={}){
 const time=Date.now();const f={id,mission:'spy',status:'outbound',resolved:false,attackerUid:'u1',defenderUid:'u2',attackerName:'Alice',originPlanetId:uni.planets[0].id,originCoords:{g:1,s:1,p:2},targetCoords:{g:1,s:3,p:2},originKey:'1_1_2',targetKey:'1_3_2',ships:clone(ships),fleet:clone(ships),cargo:clone(cargo),carrierHangars:[],attackerTech:{espionageTech:8},departureTime:time-20000,arrivalTime:time-1000,returnTime:time+60000,...opts};
 const ref=docRef(t+'/fleets/'+id);store.set(ref.path,clone(f));bump(ref.path);uni.fleetsInFlight.push(clone(f));return {f,ref};
}
const resolve=()=>MP.resolveArrivedOnlineFleets('F3',1);
async function draw(r,fn){const old=Math.random;Math.random=typeof r==='function'?r:()=>r;try{return await fn();}finally{Math.random=old;}}
function secondClient(ids){
 const window={fbAuth:{currentUser:{uid:'u2',displayName:'Bob'}},fbDB:db,UniversumData:game.D,UniversumGalaxy:game.G,__UniversumGalaxyModules:logic,UniversumEngine:game.E,UniversumServices:game.win.UniversumServices,__UniversumEngineModules:game.win.__UniversumEngineModules,UniversumMissionsCore:game.win.UniversumMissionsCore,UniversumHangars:H,UniversumUI:{state:{}},localStorage:{getItem(){return null},setItem(){},removeItem(){}}};
 const box={...sandbox,window};vm.createContext(box);for(const name of modulesOnline)vm.runInContext(fs.readFileSync(path.join(base,'modules','online',name),'utf8'),box,{filename:name});
 const m=window.__UniversumMPModules;m.getLiveFleetDocs=()=>ids.map(id=>({id,ref:docRef(t+'/fleets/'+id),data:()=>clone(store.get(t+'/fleets/'+id))}));m.processEmbargoFleets=async()=>{};m._mpNotifyError=(_,e)=>{throw e;};return m;
}
async function returnOnce(ref){await ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1});await resolve();assert.equal(store.get(ref.path).resolved,true);const snap=clone([...store]);await resolve();eq([...store],snap);}
(async()=>{
 const red=process.argv[2];
 if(red?.startsWith('red-online-')){
  const kind=red.slice('red-online-'.length),{uni}=fixture({},kind==='owner'?{ownerUid:'u3'}:{});
  if(kind==='owner')store.set(t+'/players/u3',{serviceRevision:0,researches:{espionageTech:8}});
  const ships=kind==='legacy'?{smallCargo:1}:kind==='total'?{espionageProbe:1}:{espionageProbe:4};
  const {f,ref}=seed(uni,'red',ships,{metal:1,crystal:0,deuterium:0});
  if(kind==='retry'){
   let draws=0;spyRetryPath=target;await draw(()=>draws++===0?0:.99,resolve);
   assert.equal(draws,1,'one draw across transaction retry');eq(store.get(ref.path).ships,{espionageProbe:2});
  }else{
   const stale=clone(f);await draw(kind==='projection'?.99:0,resolve);
   if(kind==='total'){eq(store.get(ref.path).ships,{},'terminal contains no destroyed ships');eq(store.get(ref.path).cargo,zero());}
   if(kind==='debris')eq(store.get(target).debris,{metal:19,crystal:607},'actual lost probes must be accounted');
   if(kind==='legacy')assert(reports()[0].body.includes('scansione non effettuata'),'no report without physical probe');
   if(kind==='owner')assert.equal(reports().filter(x=>x.recipientUid==='u2').length,0,'no interception notification to obsolete defender');
   if(kind==='projection'){
    const expected=clone(uni.fleetsInFlight);assert.equal(expected[0].status,'returning');
    api.getLiveFleetDocs=()=>[{id:f.id,ref,data:()=>clone(stale)}];await resolve();eq(uni.fleetsInFlight,expected,'stale outbound callback must not remove returning projection');
   }
  }
  console.log('PASS',red);return;
 }
 let groups=0;
 for(const ships of [{espionageProbe:1},{espionageProbe:4},{espionageProbe:1,smallCargo:1},{espionageProbe:1,mothership:1}])for(const roll of [0,.99])for(const myEsp of [0,8,20]){
  const {uni}=fixture();const load={metal:1,crystal:0,deuterium:0};const manifest=ships.mothership?[{id:'mother-valid-1',fighters:12}]:[];
  const {f,ref}=seed(uni,'spy',ships,load,{attackerTech:{espionageTech:myEsp},carrierHangars:manifest});const before=clone(store.get(target)),homeBefore=clone(store.get(origin));
  const expected=logic.evaluateEspionage(ships.espionageProbe,myEsp,8,20,()=>roll),lost=expected.probesLost;
  await draw(roll,resolve);const after=clone(store.get(ref.path));const survivors={...ships,espionageProbe:ships.espionageProbe-lost};const alive=Object.values(survivors).some(n=>n>0);
  eq(store.get(target),{...before,debris:{metal:19,crystal:7+300*lost}});eq(store.get(origin),homeBefore);
  const attacker=reports().filter(x=>x.recipientUid==='u1'),defender=reports().filter(x=>x.recipientUid==='u2');assert.equal(attacker.length,1);assert.equal(defender.length,lost?1:0);
  assert(attacker[0].body.includes('Sonde perse: '+lost));assert.equal(attacker[0].body.includes('Flotta: non rilevata.'),expected.diff<0);assert.equal(attacker[0].body.includes('Difese: non rilevate.'),expected.diff<1);
  assert(!attacker[0].body.includes('mother-valid-1'));assert(!JSON.stringify(defender).includes('Risorse:'));
  if(alive){assert.equal(after.status,'returning');eq(after.ships,survivors);eq(after.fleet,survivors);eq(after.cargo,load);eq(after.carrierHangars,manifest);assert.equal(after.returnTime,after.arrivalTime);eq(uni.fleetsInFlight[0].ships,survivors);
   const snap=clone([...store]);await resolve();eq([...store],snap);await returnOnce(ref);
   const inbox=store.get(origin).inbox;for(const [id,n] of Object.entries(survivors))assert.equal(inbox.fleet?.[id]||0,n);eq({...zero(),...inbox.resources},load);if(manifest.length)eq(inbox.hangarReturns.spy,manifest);
  }else{assert.equal(after.status,'completed');assert.equal(after.resolved,true);eq(after.ships,{});eq(after.fleet,{});eq(after.cargo,zero());eq(store.get(origin),homeBefore);assert.equal(uni.fleetsInFlight.length,0);const snap=clone([...store]);await resolve();eq([...store],snap);}
  groups++;
 }
 console.log('PASS online matrix & return',groups);
 // Compare actual offline and online consumers on the very same inputs, not just their helper.
 for(const p of [1,4,9])for(const a of [0,8,50])for(const roll of [0,.99]){
  const tNow=Date.now();game.setTime(tNow);const off=game.uni(1);off.botMode='passive';off.researches.espionageTech=a;
  let slot;outer:for(let s=2;s<20;s++)for(let p=1;p<16;p++){const x=game.G.generateProceduralSlot(off,1,s,p);if(x.ownerType==='bot'){slot=x;break outer;}}
  assert(slot);off.galaxyDeltas[slot.key]={debris:{metal:19,crystal:7}};slot=game.G.generateProceduralSlot(off,slot.coords.g,slot.coords.s,slot.coords.p);
  const ships={espionageProbe:p,smallCargo:1},load={metal:1,crystal:0,deuterium:0};
  off.fleetsInFlight=[{id:'offline',mission:'spy',status:'outbound',originPlanetId:off.planets[0].id,originCoords:off.planets[0].coords,targetCoords:slot.coords,arrivalTime:tNow,returnTime:tNow+60000,fleet:clone(ships),ships:clone(ships),cargo:clone(load)}];
  await draw(roll,()=>game.G.processFleetsAndBots(off,tNow));
  const {uni}=fixture({}, {resources:clone(slot.resources),fleet:clone(slot.fleet),defenses:clone(slot.defenses),buildings:clone(slot.buildings),growthEnabled:false});
  store.set(t+'/players/u2',{serviceRevision:0,researches:{espionageTech:slot.tech.espionageTech}});
  const {ref}=seed(uni,'parity',ships,load,{attackerTech:{espionageTech:a}});await draw(roll,resolve);
  eq(store.get(ref.path).ships,off.fleetsInFlight[0].ships);eq(store.get(ref.path).cargo,off.fleetsInFlight[0].cargo);eq(store.get(target).debris,off.galaxyDeltas[slot.key].debris);
  const body=reports().find(x=>x.recipientUid==='u1').body,rep=off.spyReports[0];assert.equal(body.includes('Flotta: non rilevata.'),rep.fleet===null);assert.equal(body.includes('Difese: non rilevate.'),rep.defenses===null);
  groups++;
 }
 console.log('PASS actual offline/online same inputs: 18 pairs');
 // No-probe legacy with escort, NPC target, old defender UID and empty target.
 for(const kind of ['legacy','npc','stale-owner','empty']){
  const {uni}=fixture({},kind==='npc'?{ownerUid:null,isNpc:true}:kind==='stale-owner'?{ownerUid:'u3'}:{});
  if(kind==='stale-owner')store.set(t+'/players/u3',{serviceRevision:0,researches:{espionageTech:8}});
  if(kind==='empty')store.delete(target);
  const ships=kind==='legacy'?{smallCargo:1}:{espionageProbe:4};const {ref}=seed(uni,'spy',ships,zero());await draw(0,resolve);const msg=reports();assert.equal(msg.filter(x=>x.recipientUid==='u1').length,1);assert.equal(msg.filter(x=>x.recipientUid!=='u1').length,0);
  if(kind==='legacy'){assert(msg[0].body.includes('scansione non effettuata'));assert(!msg[0].body.includes('Risorse:'));eq(store.get(ref.path).ships,ships);eq(store.get(target).debris,{metal:19,crystal:7});}
  if(kind==='npc'||kind==='stale-owner')eq(store.get(target).debris,{metal:19,crystal:607});
  if(kind==='empty')eq(store.get(ref.path).ships,ships);await returnOnce(ref);groups++;
 }
 // Real launch through the original API, planet and Galattica.
 for(const gal of [false,true]){
  const ships={espionageProbe:4,smallCargo:1},load={metal:3,crystal:2,deuterium:1};const {uni,p}=fixture(gal?{}:ships);const initial=clone(p.resources);let f;
  if(gal){uni.galattiche=[{id:'g-spy',name:'Galattica',coords:{g:1,s:5,p:1},resources:clone(initial),orbitingFleet:clone(ships),mothershipHangars:[]}];f=await api.launchGalattica(uni,'g-spy',{g:1,s:3,p:2},'spy',ships,load,{fuelPercent:50});}
  else f=await MP.launchOnlineFleet(uni,0,{g:1,s:3,p:2},'spy',ships,load,{fuelPercent:50});
  const ref=docRef(t+'/fleets/'+f.id),gpath=t+'/galattiche/u1~g-spy',read=()=>gal?store.get(gpath).state:store.get(origin);
  const launched=clone(read());assert(initial.deuterium-launched.resources.deuterium>load.deuterium);assert.equal(initial.metal-launched.resources.metal,load.metal);assert.equal(initial.crystal-launched.resources.crystal,load.crystal);
  const pre=store.get(ref.path),leg=pre.returnTime-pre.arrivalTime;await ref.update({arrivalTime:Date.now()-1,returnTime:Date.now()-1+leg});await draw(0,resolve);eq(store.get(ref.path).ships,{espionageProbe:2,smallCargo:1});await returnOnce(ref);
  if(gal){eq(read().orbitingFleet,{espionageProbe:2,smallCargo:1});eq(read().resources,{metal:initial.metal,crystal:initial.crystal,deuterium:launched.resources.deuterium+load.deuterium});}
  else{eq(read().inbox.fleet,{espionageProbe:2,smallCargo:1});eq({...zero(),...read().inbox.resources},load);}
  eq(store.get(target).debris,{metal:19,crystal:607});console.log('PASS actual launch/return',gal?'Galattica':'planet');groups++;
 }
 // A conflicting transaction retries the same draw; no extra debris/report.
 {
  const {uni}=fixture();const {ref}=seed(uni,'retry',{espionageProbe:4},zero());const count=spyConflicts;let draws=0;spyRetryPath=target;
  await draw(()=>draws++===0?0:.99,resolve);assert.equal(spyConflicts-count,1);assert.equal(draws,1);eq(store.get(ref.path).ships,{espionageProbe:2});eq(store.get(target).debris,{metal:19,crystal:607});assert.equal(reports().length,2);groups++;
 }
 // Transaction fault injection: before commit no state change; after real mock commit replay cannot repeat losses.
 for(const fault of ['before','after']){
  const {uni}=fixture();const {ref}=seed(uni,'fault',{espionageProbe:4},zero());const snap=clone([...store]);if(fault==='before')spyFailBefore=true;else spyFailAfter=true;
  await assert.rejects(()=>draw(0,resolve),/injected/);
  if(fault==='before'){eq([...store],snap);await draw(0,resolve);}else{const committed=clone([...store]);await draw(.99,resolve);eq([...store],committed);}
  eq(store.get(ref.path).ships,{espionageProbe:2});eq(store.get(target).debris,{metal:19,crystal:607});assert.equal(reports().length,2);await returnOnce(ref);assert.equal(store.get(origin).inbox.fleet.espionageProbe,2);groups++;
 }
 // Two independent resolver instances, same flight, shared versioned store.
 {
  const {uni}=fixture();const {f,ref}=seed(uni,'race',{espionageProbe:4},zero());const second=secondClient([f.id]);const count=spyConflicts;
  await draw(0,()=>Promise.all([resolve(),second.resolveArrivedOnlineFleets('F3',1)]));assert(spyConflicts>count);eq(store.get(ref.path).ships,{espionageProbe:2});eq(store.get(target).debris,{metal:19,crystal:607});assert.equal(reports().length,2);
  const snap=clone([...store]);await draw(0,()=>Promise.all([resolve(),second.resolveArrivedOnlineFleets('F3',1)]));eq([...store],snap);await returnOnce(ref);assert.equal(store.get(origin).inbox.fleet.espionageProbe,2);groups++;
 }
 // Two different resolutions touching the same orbital field: both losses once.
 {
  const {uni}=fixture();const a=seed(uni,'race-a',{espionageProbe:4},zero()),b=seed(uni,'race-b',{espionageProbe:4},zero());
  api.getLiveFleetDocs=()=>[{id:a.f.id,ref:a.ref,data:()=>clone(store.get(a.ref.path))}];const second=secondClient([b.f.id]);const count=spyConflicts;
  await draw(0,()=>Promise.all([resolve(),second.resolveArrivedOnlineFleets('F3',1)]));assert(spyConflicts>count);
  for(const item of [a,b])eq(store.get(item.ref.path).ships,{espionageProbe:2});eq(store.get(target).debris,{metal:19,crystal:1207});assert.equal(reports().length,4);
  const snap=clone([...store]);await draw(0,()=>Promise.all([resolve(),second.resolveArrivedOnlineFleets('F3',1)]));eq([...store],snap);groups++;
 }
 // A recycler may collect the new debris before or after a concurrent spy;
 // sum of field and cargo is invariant under either transaction order.
 {
  const {uni}=fixture();const a=seed(uni,'spy-a',{espionageProbe:4},zero()),b=seed(uni,'recycle-b',{recycler:1},zero(),{mission:'recycle'});
  api.getLiveFleetDocs=()=>[{id:a.f.id,ref:a.ref,data:()=>clone(store.get(a.ref.path))}];const second=secondClient([b.f.id]);const count=spyConflicts;
  await draw(0,()=>Promise.all([resolve(),second.resolveArrivedOnlineFleets('F3',1)]));assert(spyConflicts>count);const field=store.get(target).debris,cargo=store.get(b.ref.path).cargo;
  eq({metal:field.metal+cargo.metal,crystal:field.crystal+cargo.crystal},{metal:19,crystal:607});eq(store.get(a.ref.path).ships,{espionageProbe:2});groups++;
 }
 // Invalid/unrepresentable legacy field: no partial transaction or local loss.
 {
  const {uni}=fixture({}, {debris:{metal:19,crystal:Number.MAX_SAFE_INTEGER}});seed(uni,'overflow',{espionageProbe:4},zero());const before=clone([...store]),local=clone(uni.fleetsInFlight);
  await assert.rejects(()=>draw(0,resolve),/non rappresentabili/);eq([...store],before);eq(uni.fleetsInFlight,local);groups++;
 }
 // Stale listener snapshot after commit must not remove the returning local fleet.
 {
  const {uni}=fixture();const {f,ref}=seed(uni,'stale',{espionageProbe:4},zero());const stale=clone(f);await draw(.99,resolve);const expected=clone(uni.fleetsInFlight);assert.equal(expected[0].status,'returning');
  const snapshot=clone([...store]);api.getLiveFleetDocs=()=>[{id:f.id,ref,data:()=>clone(stale)}];await resolve();eq(uni.fleetsInFlight,expected);eq([...store],snapshot);groups++;
 }
 // Historical returning mission: no further intelligence, RNG or debris.
 {
  const {uni}=fixture();const {ref}=seed(uni,'old',{espionageProbe:2},zero(),{status:'returning'});await returnOnce(ref);eq(store.get(target).debris,{metal:19,crystal:7});assert.equal(reports().length,1);assert(!reports()[0].body.includes('Risorse:'));assert.equal(store.get(origin).inbox.fleet.espionageProbe,2);groups++;
 }
 console.log('PASS F-SPY online groups',groups);
})().catch(e=>{console.error('F-SPY ONLINE FAIL',e.stack);process.exit(1);});
`;
const m=new Module(path.join(__dirname,'fspy-online-harness.js'),module);m.filename=path.join(__dirname,'fspy-online-harness.js');m.paths=module.paths;m._compile(bootstrap+online,m.filename);
