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
test('Occupation human: tribute uses persisted owner research and room speed, canonically for either client',async()=>{
 const tech={energyTech:20,plasmaTech:10};
 const oldUser=win.fbAuth.currentUser,oldActive=win.UniversumUI.state.currentUniverse;
 let expected;
 try {
   for(const uid of ['u1','u2']) {
     occupationFixture();
     const target=store.get(botKey);
     Object.assign(target,{isNpc:false,ownerUid:'u2',lastUpdated:time-day,
       resources:{metal:1000,crystal:1000,deuterium:10000},
       buildings:{metalMine:15,crystalMine:12,deuteriumSynth:8,fusionReactor:15,
         metalStorage:15,crystalStorage:15,deuteriumTank:15}});
     store.get(t+'/players/u2').researches=tech;
     win.fbAuth.currentUser={uid};
     win.UniversumUI.state.currentUniverse={id:'F3',speed:uid==='u2'?5:1,researches:uid==='u2'?tech:{energyTech:1}};
     const canonical=I.calculateLiveResources(target,1,{now:time,researches:tech}).resources;
     expected=Object.fromEntries(Object.keys(canonical).map(k=>[k,Math.floor((canonical[k]+target.inbox.resources[k])*0.05)]));
     await api.processAllOccupations('F3',{onlyUid:'u1'});
     assert.deepEqual(store.get(home).inbox.resources,expected);
     assert.deepEqual(store.get(botKey).occupation.prelievoAccumulato,expected);
     await api.processAllOccupations('F3',{onlyUid:'u1'});
     assert.deepEqual(store.get(home).inbox.resources,expected);
   }
 } finally {win.fbAuth.currentUser=oldUser;win.UniversumUI.state.currentUniverse=oldActive;}
});
test('Occupation: invalid persisted room speed leaves a growing target and its recipient unchanged',async()=>{
 const {bot}=occupationFixture();
 bot.growthEnabled=true;
 store.get(t).speed=0;
 const before=clone(store.get(botKey));
 await api.processAllOccupations('F3',{onlyUid:'u1'});
 assert.deepEqual(store.get(botKey),before);
 assert.equal(store.get(home).inbox,undefined);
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
function embargoFixture(fuel=500){
 const {enemy}=setup();const id='emb1',key=t+'/fleets/'+id;
 const f={id,mission:'embargo',status:'embargo',phase:'IN EMBARGO',resolved:false,attackerUid:'u1',defenderUid:'u2',originCoords:{g:1,s:1,p:2},targetCoords:{...enemy.coords},targetKey:'1_3_2',ships:{smallCargo:1},fleet:{smallCargo:1},cargo:{metal:17,crystal:0,deuterium:500},siegeDeuterium:fuel,siegeStartedAt:time-3600000,lastSiegeTickAt:time-3600000};
 store.set(key,clone(f));store.get(botKey).embargo={fleetId:id,attackerUid:'u1',deuterium:fuel};return {f,key,id,doc:{id,ref:docRef(key),data:()=>clone(f)}};
}
test('Embargo: stale snapshot of returning fleet must not recreate or overwrite marker',async()=>{
 const {key,doc}=embargoFixture();Object.assign(store.get(key),{status:'returning',phase:'IN RITORNO',arrivalTime:time+1000,returnTime:time+1000});store.get(botKey).embargo={fleetId:'new',attackerUid:'u3',deuterium:777};
 const before=clone(store.get(key)),planet=clone(store.get(botKey));await api.processEmbargoFleets(docRef(t),[doc],time,1);assert.deepEqual(store.get(key),before);assert.deepEqual(store.get(botKey),planet);
});
test('Embargo: due expiry concurrent; one return, two notices, exact remaining cargo',async()=>{
 const {key,doc}=embargoFixture(20);await Promise.all([api.processEmbargoFleets(docRef(t),[doc],time,1),api.processEmbargoFleets(docRef(t),[doc],time,1)]);await api.processEmbargoFleets(docRef(t),[doc],time,1);
 const f=store.get(key);assert.equal(f.status,'returning');assert.equal(f.siegeDeuterium,0);assert.equal(store.get(botKey).embargo,null);assert.deepEqual(clone(api.returnCargoWithRansom(f)),{metal:17,crystal:0,deuterium:0});assert.equal([...store.keys()].filter(k=>k.startsWith(t+'/messages/')).length,2);
});
test('Embargo: expiry of former fleet must not remove different active embargo',async()=>{
 const {key,doc}=embargoFixture(20);const marker={fleetId:'new',attackerUid:'u3',deuterium:777};store.get(botKey).embargo=clone(marker);await api.processEmbargoFleets(docRef(t),[doc],time,1);assert.equal(store.get(key).status,'returning');assert.deepEqual(store.get(botKey).embargo,marker);
});
test('Embargo: burn from fresh state, same 40 D/hour floor, no repeat',async()=>{
 const {key,doc}=embargoFixture();await Promise.all([api.processEmbargoFleets(docRef(t),[doc],time,1),api.processEmbargoFleets(docRef(t),[doc],time,1)]);await api.processEmbargoFleets(docRef(t),[doc],time,1);assert.equal(store.get(key).siegeDeuterium,460);assert.equal(store.get(botKey).embargo.deuterium,460);assert.equal(store.get(key).lastSiegeTickAt,time);
});
test('Online reroute: snapshot drive tech, x20, no extra debit, one credit',async()=>{
 const {uni}=setup();const gal={id:'g1',name:'Galattica',coords:{g:1,s:5,p:1},resources:{metal:500,crystal:0,deuterium:1e8},orbitingFleet:{mothership:1},mothershipHangars:[{id:'mother_gal',fighters:9}]};uni.galattiche=[gal];
 const flight=await api.launchGalattica(uni,'g1',{g:1,s:6,p:3},'transport',{mothership:1},{metal:50},{});
 const gref=docRef(t+'/galattiche/u1~g1'),fref=docRef(t+'/fleets/'+flight.id);gal.coords.s=9;await MP.syncPlayerState(uni,{force:true});
 await fref.update({status:'returning',phase:'IN RITORNO',returnTime:time,arrivalTime:time});const stored=clone(store.get(fref.path)),stateBefore=clone(store.get(gref.path).state);
 const dur=win.UniversumGalaxy.getFleetSpeedAndFuel({speed:1,researches:stored.departureDriveTech || stored.attackerTech},stored.ships,win.UniversumGalaxy.calculateDistance(stored.targetCoords,stateBefore.coords)).durationSec;
 const prev=api.getLiveFleetDocs;api.getLiveFleetDocs=()=>[{id:flight.id,ref:fref,data:()=>clone(store.get(fref.path))}];
 try{await MP.resolveArrivedOnlineFleets('F3',1);const redirected=clone(store.get(fref.path));assert.equal(redirected.returnTime,time+Math.max(1,dur)*20000);assert.deepEqual(redirected.cargo,stored.cargo);assert.deepEqual(store.get(gref.path).state,stateBefore);
 await MP.resolveArrivedOnlineFleets('F3',1);assert.deepEqual(store.get(fref.path),redirected);await fref.update({returnTime:time,arrivalTime:time});await MP.resolveArrivedOnlineFleets('F3',1);await MP.resolveArrivedOnlineFleets('F3',1);
 assert.equal(store.get(fref.path).status,'completed');const fin=store.get(gref.path).state;assert.equal(fin.resources.metal,500);assert.equal(fin.resources.deuterium,stateBefore.resources.deuterium);assert.equal(fin.orbitingFleet.mothership,1);assert.deepEqual(fin.mothershipHangars,[{id:'mother_gal',fighters:9}]);}
 finally{api.getLiveFleetDocs=prev;}
});
test('Ransom with explicit fleetId: one debit, one identified return, no other fleet',async()=>{
 const {p,enemy}=setup();const ransom={metal:100,crystal:50,deuterium:25};const mk=id=>({id,mission:'embargo',status:'embargo',phase:'IN EMBARGO',resolved:false,attackerUid:'u2',defenderUid:'u1',originCoords:{...enemy.coords},targetCoords:{...p.coords},targetKey:'1_1_2',ships:{smallCargo:1},fleet:{smallCargo:1},cargo:{metal:17,crystal:0,deuterium:500},siegeDeuterium:300,siegeStartedAt:time-1000,lastSiegeTickAt:time-1000});
 const a=t+'/fleets/pay1',b=t+'/fleets/pay2';store.set(a,mk('pay1'));store.set(b,mk('pay2'));store.get(home).embargo={fleetId:'pay1',attackerUid:'u2',originCoords:enemy.coords,ships:{smallCargo:1},ransom,deuterium:300,startedAt:time-1000};const other=clone(store.get(b));
 await api.payOnlineSiegeRansom('F3',p.coords);assert.equal(store.get(home).embargo,null);assert.deepEqual(store.get(home).inbox.resources,{metal:-100,crystal:-50,deuterium:-25});assert.equal(store.get(a).status,'returning');assert.deepEqual(store.get(a).pendingRansom,ransom);assert.deepEqual(store.get(b),other);
 await assert.rejects(api.payOnlineSiegeRansom('F3',p.coords),/Nessun embargo/);assert.deepEqual(store.get(home).inbox.resources,{metal:-100,crystal:-50,deuterium:-25});
 const prev=api.getLiveFleetDocs,who=win.fbAuth.currentUser;win.fbAuth.currentUser={uid:'u2'};const ref=docRef(a);await ref.update({arrivalTime:time,returnTime:time});api.getLiveFleetDocs=()=>[{id:'pay1',ref,data:()=>clone(store.get(a))}];
 try{await MP.resolveArrivedOnlineFleets('F3',1);await MP.resolveArrivedOnlineFleets('F3',1);assert.equal(store.get(a).status,'completed');assert.deepEqual(store.get(botKey).inbox.resources,{metal:117,crystal:50,deuterium:325});assert.equal(store.get(botKey).inbox.fleet.smallCargo,1);assert.deepEqual(store.get(b),other);}
 finally{api.getLiveFleetDocs=prev;win.fbAuth.currentUser=who;}
});
test('Ransom with modern missing fleet: no debit or lost marker',async()=>{
 const {p,enemy}=setup();store.get(home).embargo={fleetId:'missing',attackerUid:'u2',originCoords:enemy.coords,ships:{smallCargo:1},ransom:{metal:100,crystal:50,deuterium:25},deuterium:300,startedAt:time-1000};const before=clone([...store]);await assert.rejects(api.payOnlineSiegeRansom('F3',p.coords),/Flotta|flotta/);assert.deepEqual([...store],before);
});
test('Lift with explicit fleetId: other siege fleet untouched',async()=>{
 const {p,enemy}=setup();const mk=id=>({id,mission:'occupy',status:'occupy',phase:'IN OCCUPAZIONE',resolved:false,attackerUid:'u1',defenderUid:'u2',originCoords:{...p.coords},targetCoords:{...enemy.coords},targetKey:'1_3_2',ships:{smallCargo:1},fleet:{smallCargo:1},cargo:{metal:17,crystal:0,deuterium:0},siegeDeuterium:0,siegeStartedAt:time-1000,lastSiegeTickAt:time-1000});const a=t+'/fleets/lift1',b=t+'/fleets/lift2';store.set(a,mk('lift1'));store.set(b,mk('lift2'));store.get(botKey).occupation={fleetId:'lift1',occupierUid:'u1',originCoords:p.coords,garrisonShips:{smallCargo:1},startedAt:time-1000};const other=clone(store.get(b));
 await api.liftOnlineSiege('F3',enemy.coords);assert.equal(store.get(botKey).occupation,null);assert.equal(store.get(a).status,'returning');assert.deepEqual(store.get(b),other);
});
test('Ransom with two explicit markers: existing occupation priority, one ransom only',async()=>{
 const {p,enemy}=setup();const ransom={metal:100,crystal:50,deuterium:25};const mk=(id,mission)=>({id,mission,status:mission,phase:mission==='occupy'?'IN OCCUPAZIONE':'IN EMBARGO',resolved:false,attackerUid:'u2',defenderUid:'u1',originCoords:{...enemy.coords},targetCoords:{...p.coords},targetKey:'1_1_2',ships:{smallCargo:1},fleet:{smallCargo:1},cargo:{metal:17,crystal:0,deuterium:500},siegeDeuterium:300,siegeStartedAt:time-1000,lastSiegeTickAt:time-1000});
 const a=t+'/fleets/occ-pay',b=t+'/fleets/emb-pay';store.set(a,mk('occ-pay','occupy'));store.set(b,mk('emb-pay','embargo'));const marker={originCoords:enemy.coords,startedAt:time-1000};store.get(home).occupation={...marker,fleetId:'occ-pay',occupierUid:'u2',ransom};store.get(home).embargo={...marker,fleetId:'emb-pay',attackerUid:'u2',ransom:{metal:777,crystal:0,deuterium:0}};
 await api.payOnlineSiegeRansom('F3',p.coords);assert.equal(store.get(home).occupation,null);assert.equal(store.get(home).embargo,null);assert.deepEqual(store.get(home).inbox.resources,{metal:-100,crystal:-50,deuterium:-25});assert.equal(store.get(a).status,'returning');assert.equal(store.get(b).status,'returning');assert.deepEqual(store.get(a).pendingRansom,ransom);assert.equal(store.get(b).pendingRansom,undefined);
});
function registeredSiegeFixture(action, withId=true) {
 const {p,enemy}=setup();const paying=action==='payOnlineSiegeRansom';
 const planetKey=paying?home:botKey,coords=paying?p.coords:enemy.coords;
 const originCoords=paying?enemy.coords:p.coords,occupierUid=paying?'u2':'u1';
 const fleetId='occupy-v2',fleetKey=t+'/fleets/'+fleetId;
 const occupation={version:2,epoch:'epoch-13',endAt:time+day,startedAt:time-1000,occupierUid,originCoords,
   garrisonShips:{smallCargo:1},ransom:{metal:100,crystal:50,deuterium:25},...(withId?{fleetId}:{})};
 store.get(planetKey).occupation=occupation;
 store.get(planetKey).embargo=null;
 store.set(fleetKey,{id:fleetId,mission:'occupy',status:'occupy',phase:'IN OCCUPAZIONE',
   resolved:false,attackerUid:occupierUid,defenderUid:paying?'u1':'u2',originCoords,targetCoords:coords,
   targetKey:planetKey.split('/').pop(),ships:{smallCargo:1},cargo:{metal:17},siegeStartedAt:occupation.startedAt});
 return {coords,planetKey,fleetKey,occupation};
}
for(const action of ['payOnlineSiegeRansom','liftOnlineSiege']) {
 for(const withId of [true,false]) test(action+': registered occupation never goes through the legacy terminal ('+withId+')',async()=>{
   const {coords}=registeredSiegeFixture(action,withId),before=clone([...store]);
   await assert.rejects(api[action]('F3',coords),/Occupazione V2/);
   assert.deepEqual([...store],before);
 });
 for(const withId of [true,false]) test(action+': re-checks registered occupation inside the transaction ('+withId+')',async()=>{
   const {coords,planetKey}=registeredSiegeFixture(action,withId);
   delete store.get(planetKey).occupation.version;
   const run=db.runTransaction;
   let expected;
   db.runTransaction=function(fn) {
     store.get(planetKey).occupation.version=2;bump(planetKey);
     expected=clone([...store]);
     return run.call(this,fn);
   };
   try {
     await assert.rejects(api[action]('F3',coords),/Occupazione V2/);
     assert.deepEqual([...store],expected);
   } finally {db.runTransaction=run;}
 });
}
test('An identified embargo may be lifted without touching a different registered occupation',async()=>{
 const {coords,planetKey,fleetKey,occupation}=registeredSiegeFixture('liftOnlineSiege');
 const targetKey=planetKey.split('/').pop(),embargo=t+'/fleets/legacy-embargo';
 const occupationFleet=clone(store.get(fleetKey));
 store.set(fleetKey,{...occupationFleet,attackerUid:'another-occupier'});
 store.get(planetKey).occupation={...occupation,occupierUid:'another-occupier'};
 store.set(embargo,{...occupationFleet,id:'legacy-embargo',mission:'embargo',status:'embargo',phase:'IN EMBARGO',targetKey});
 store.get(planetKey).embargo={fleetId:'legacy-embargo',attackerUid:'u1',originCoords:occupation.originCoords,
   startedAt:occupation.startedAt};
 const oldFleet=clone(store.get(fleetKey)),oldMarker=clone(store.get(planetKey).occupation);
 await api.liftOnlineSiege('F3',coords);
 assert.equal(store.get(embargo).status,'returning');
 assert.equal(store.get(planetKey).embargo,null);
 assert.deepEqual(store.get(fleetKey),oldFleet);
 assert.deepEqual(store.get(planetKey).occupation,oldMarker);
});
test('Legacy return by coordinates leaves a registered fleet alone after conquest',async()=>{
 const {coords,planetKey,fleetKey,occupation}=registeredSiegeFixture('liftOnlineSiege');
 const targetKey=planetKey.split('/').pop(),slotKey=t+'/occupationSlots/'+targetKey;
 const legacyFleetKey=t+'/fleets/legacy-occ';
 store.set(legacyFleetKey,{...clone(store.get(fleetKey)),id:'legacy-occ'});
 store.get(planetKey).occupation={occupierUid:'u1',originCoords:occupation.originCoords,startedAt:time-500};
 store.set(slotKey,{fleetId:'occupy-v2',epoch:occupation.epoch,endAt:time-1000,ownerUid:'u2',
   targetId:store.get(planetKey).id,forfeitedAt:time-500});
 const oldFleet=clone(store.get(fleetKey)),oldSlot=clone(store.get(slotKey));
 await api.liftOnlineSiege('F3',coords);
 assert.equal(store.get(legacyFleetKey).status,'returning');
 assert.deepEqual(store.get(fleetKey),oldFleet);
 assert.deepEqual(store.get(slotKey),oldSlot);
});
(async()=>{const old=Date.now;Date.now=()=>time;let bad=0;try{for(const [n,f] of tests){try{await f();console.log('PASS',n);}catch(e){bad++;console.error('FAIL',n,e.stack);}}}finally{Date.now=old;}console.log('M-RESIDUI ONLINE',tests.length-bad+'/'+tests.length);if(bad)process.exitCode=1;})();
