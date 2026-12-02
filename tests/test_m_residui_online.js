'use strict';
// Reuse the versioned Firestore mock (without running its unrelated scenarios).
const fs=require('fs'),path=require('path'),Module=require('module');
const file=path.join(__dirname,'test_fase3_online.js');
const prefix=fs.readFileSync(file,'utf8').split('\n(async()=>{')[0];
if(!prefix.includes('function setup()')) throw Error('Fixture F3 non trovata');
const harness=new Module(file,module);harness.filename=file;harness.paths=module.paths;
// Firestore runTransaction returns the committed callback's value.
harness._compile(prefix.replace('await fn(tx);','const result=await fn(tx);').replace('writes.forEach((w) => w());\n      return;','writes.forEach((w) => w());\n      return result;')+`\nmodule.exports={setup,store,versions,bump,clone,docRef,t,win,MP,I,db};`,file);
const {setup,store,versions,bump,clone,docRef,t,win,MP,I,db}=harness.exports;
const assert=require('node:assert/strict');const api=win.__UniversumMPModules;
const tests=[];function test(n,f){tests.push([n,f]);}
const time=Date.now();const home=t+'/planets/1_1_2',botKey=t+'/planets/1_3_2';
function botFixture(growth=true){const {uni,enemy}=setup();const bot={...clone(enemy),ownerUid:null,isNpc:true,botPersonality:'Pacifico',growthEnabled:growth,resources:{metal:300,crystal:200,deuterium:100},buildings:{metalMine:3,crystalMine:3,deuteriumSynthesizer:3,solarPlant:10},lastUpdated:time-3600000,inbox:{resources:{metal:20,crystal:1000,deuterium:30},fleet:{lightFighter:3}}};store.set(botKey,bot);return {uni,bot};}
for(const growth of [true,false]) test('BOT trade: stock, production, inbox, replay '+growth,async()=>{
 const {uni,bot}=botFixture(growth);const expected=clone(I._effectivePlanetView(bot,1).resources);const before=clone(I._effectivePlanetView(store.get(home),1).resources);
 const res=await api.tradeWithOnlineBot(uni,bot.coords,'metal',1500,'crystal');assert.equal(res.given,1500);assert.equal(res.received,1200);
 expected.metal+=1500;expected.crystal-=1200;assert.deepEqual(store.get(botKey).resources,expected);assert.deepEqual(store.get(botKey).inbox,{fleet:{lightFighter:3}});
 const actual=I._effectivePlanetView(store.get(home),1).resources;assert.equal(actual.metal,before.metal-1500);assert.equal(actual.crystal,before.crystal+1200);
 const after=clone(store.get(botKey));await assert.rejects(api.tradeWithOnlineBot(uni,bot.coords,'metal',150000,'crystal'),/BOT non ha abbastanza/);assert.deepEqual(store.get(botKey),after);
});
test('BOT raid concurrent launch: one fleet and one alert',async()=>{
 setup();const rnd=Math.random;Math.random=()=>0;
 try {const cfg={level:2,raids:true,personality:{hostile:100}};await Promise.all([api.maybeLaunchBotRaid('F3',cfg),api.maybeLaunchBotRaid('F3',cfg)]);const fleets=[...store.entries()].filter(([k])=>k.startsWith(t+'/fleets/'));const alerts=[...store.entries()].filter(([k,v])=>k.startsWith(t+'/messages/')&&v.type==='alert');assert.equal(fleets.length,1);assert.equal(alerts.length,1);} finally{Math.random=rnd;}
});
for(const type of ['missing','other-owner']) test('BOT raid stale target '+type+' no combat or recredit',async()=>{
 const {p}=setup();const id='npc_raid_u1_'+Math.floor(time/60000),key=t+'/fleets/'+id;
 const f={schemaVersion:2,mission:'attack',status:'outbound',phase:'IN VIAGGIO',attackerUid:'npc_raid_F3_'+time,attackerName:'Raid BOT',attackerTech:{},defenderUid:'u1',originCoords:{g:1,s:7,p:7},targetCoords:{...p.coords},targetKey:'1_1_2',ships:{lightFighter:5},fleet:{lightFighter:5},cargo:{metal:0,crystal:0,deuterium:0},departureTime:time-60000,arrivalTime:time-1,returnTime:time-1,resolved:false};store.set(key,f);
 if(type==='missing')store.delete(home);else store.get(home).ownerUid='u2';const before=type==='missing'?undefined:clone(store.get(home));
 const prev=api.getLiveFleetDocs,old=win.UniversumGalaxy.resolveCombat;let calls=0;api.getLiveFleetDocs=()=>[{id,ref:docRef(key),data:()=>clone(store.get(key))}];win.UniversumGalaxy.resolveCombat=()=>{calls++;throw Error('Combattimento su bersaglio non valido');};
 try{await MP.resolveArrivedOnlineFleets('F3',1);await MP.resolveArrivedOnlineFleets('F3',1);assert.equal(calls,0);assert.equal(store.get(key).status,'completed');assert.equal(store.get(key).resolved,true);assert.deepEqual(store.get(home),before);}
 finally{api.getLiveFleetDocs=prev;win.UniversumGalaxy.resolveCombat=old;}
});
const day=86400000;
function occupationFixture(){
 const {uni,bot}=botFixture(false);bot.resources={metal:1000,crystal:2000,deuterium:3000};bot.inbox={resources:{metal:100,crystal:200,deuterium:300},fleet:{lightFighter:3},defenses:{rocketLauncher:2}};
 bot.occupation={fleetId:'occ1',occupierUid:'u1',originCoords:{g:1,s:1,p:2},startedAt:time-day,lastTributeAt:time-day,prelievoAccumulato:{metal:0,crystal:0,deuterium:0}};store.set(botKey,bot);return {uni,bot};
}
test('Occupation NPC: tribute conserves resources and unrelated inbox; no replay',async()=>{
 occupationFixture();const before=clone(store.get(home));
 await Promise.all([api.processAllOccupations('F3',{onlyUid:'u1'}),api.processAllOccupations('F3',{onlyUid:'u1'})]);
 await api.processAllOccupations('F3',{onlyUid:'u1'});
 const bot=store.get(botKey);assert.deepEqual(bot.resources,{metal:1045,crystal:2090,deuterium:3135});assert.deepEqual(bot.inbox,{fleet:{lightFighter:3},defenses:{rocketLauncher:2}});
 assert.deepEqual(bot.occupation.prelievoAccumulato,{metal:55,crystal:110,deuterium:165});assert.equal(bot.occupation.lastTributeAt,time);
 assert.deepEqual(store.get(home).inbox.resources,{metal:55,crystal:110,deuterium:165});assert.deepEqual(store.get(home).fleet,before.fleet);
});
test('Occupation: recipient changed before transaction; no debit or wrong credit',async()=>{
 occupationFixture();const before=clone(store.get(botKey));const original=api._resolveCreditRef;
 api._resolveCreditRef=async(...args)=>{const ref=await original(...args);store.get(home).ownerUid='u2';bump(home);return ref;};
 try{await api.processAllOccupations('F3',{onlyUid:'u1'});assert.deepEqual(store.get(botKey),before);assert.equal(store.get(home).inbox,undefined);}
 finally{api._resolveCreditRef=original;}
});
test('Occupation: replacement siege between query and transaction; no old-route debit',async()=>{
 occupationFixture();const original=api._resolveCreditRef;let replacement;
 api._resolveCreditRef=async(...args)=>{const ref=await original(...args);const bot=store.get(botKey);bot.occupation.fleetId='occ2';bot.occupation.originCoords={g:1,s:4,p:2};replacement=clone(bot);bump(botKey);return ref;};
 try{await api.processAllOccupations('F3',{onlyUid:'u1'});assert.deepEqual(store.get(botKey),replacement);assert.equal(store.get(home).inbox,undefined);}
 finally{api._resolveCreditRef=original;}
});
(async()=>{const old=Date.now;Date.now=()=>time;let bad=0;try{for(const [n,f] of tests){try{await f();console.log('PASS',n);}catch(e){bad++;console.error('FAIL',n,e.stack);}}}finally{Date.now=old;}console.log('M-RESIDUI ONLINE',tests.length-bad+'/'+tests.length);if(bad)process.exitCode=1;})();
