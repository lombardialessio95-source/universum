'use strict';
// Bozza diagnostica I08: test offline e motore comune, nessuna verifica Firestore.
const assert=require('node:assert/strict');
const {win,G,D,uni,plain,now,setTime}=require('./helpers/game');
const M=win.__UniversumGalaxyModules,S=win.UniversumSiege,O=win.UniversumOccupation;
const epoch=now(),H=3600000,DAY=24*H,MAX=7*DAY,keys=['metal','crystal','deuterium'];
const eq=(a,b)=>assert.deepEqual(plain(a),plain(b));
const cases=[];const test=(name,fn)=>cases.push([name,fn]);
const resources={metal:10000,crystal:20000,deuterium:30000};
function total(c){return keys.reduce((n,k)=>n+c[k],0)}
function arithmetic(ships,cargo,delta,stock=resources){
  const terms=O.start(ships,cargo,epoch);const out=O.settle({terms,ships,cargo,resources:stock,now:epoch+delta});
  // Oracolo indipendente: per gli input di questa matrice i prodotti sono piccoli, interi o frazioni semplici.
  const burn=Math.max(40,Object.entries(ships).reduce((a,[id,q])=>a+q*D.SHIPS[id].fuelConsumption,0));
  const cap=Object.entries(ships).reduce((a,[id,q])=>a+q*D.SHIPS[id].cargo,0);
  const elapsed=Math.min(delta,MAX,cargo.deuterium*H/burn);
  const spent=Math.max(0,Math.min(cargo.deuterium,Math.ceil(elapsed*burn/H-1e-10)));
  const expected={...cargo,deuterium:cargo.deuterium-spent};let space=Math.max(0,cap-total(expected));
  const loot={};for(const k of keys){loot[k]=Math.min(space,Math.floor(stock[k]*elapsed/(20*DAY)+1e-9));expected[k]+=loot[k];space-=loot[k];}
  eq(out.loot,loot);eq(out.cargo,expected);assert.equal(out.spentD,spent);assert.equal(out.capacity,cap);
  for(const k of keys)assert.equal(out.resources[k]+out.loot[k],stock[k]);
  assert.equal(total(out.cargo),total(cargo)-spent+total(loot));
  assert.ok(total(out.cargo)<=Math.max(cap,total(cargo)-spent));
  assert.equal(terms.endAt,epoch+Math.ceil(Math.min(MAX,cargo.deuterium*H/burn)));
  return out;
}
for(const ships of [{smallCargo:1},{largeCargo:1},{smallCargo:3,lightFighter:2},{mothership:1,crepuscolo:1}])
for(const d of [0,1,39,40,960,6720,9000])for(const dt of [0,1,H-1,H,DAY,7*DAY,12*DAY]){
  const cargo={metal:17,crystal:19,deuterium:d};
  test(`oracolo ${Object.keys(ships).join('+')} D=${d} t=${dt}`,()=>arithmetic(ships,cargo,dt));
}
test('sette giorni, ritardo resolver, D restituito e cap35%',()=>{
 const s={largeCargo:1},c={metal:0,crystal:0,deuterium:10000};const a=arithmetic(s,c,MAX,{metal:10000,crystal:10000,deuterium:10000});
 const b=arithmetic(s,c,MAX+DAY,{metal:10000,crystal:10000,deuterium:10000});eq(a,b);eq(a.loot,{metal:3500,crystal:3500,deuterium:3500});assert.equal(a.remainingD,1600);
});
test('stiva già eccedente: nessuna nuova risorsa e nessuna perdita arbitraria',()=>{
 const o=arithmetic({smallCargo:1},{metal:7000,crystal:0,deuterium:1},0);assert.equal(o.preexistingOverCapacity,true);assert.equal(total(o.loot),0);
});
test('rifiuto termini alterati e riserva incoerente',()=>{
 const ships={smallCargo:1},cargo={metal:0,crystal:0,deuterium:40},terms=O.start(ships,cargo,epoch);
 assert.throws(()=>O.clock({...terms,endAt:terms.endAt+1},epoch),/scadenza/);
 assert.throws(()=>O.settle({terms,ships,cargo:{...cargo,deuterium:41},resources,now:epoch}),/riserva/);
});
function fixture(kind='bot',cargo={metal:20,crystal:30,deuterium:960},ships={smallCargo:1},counted=true){
 setTime(epoch);const u=uni(kind==='planet'?2:1),p=u.planets[0];u.botMode='passive';
 const coords=kind==='planet'?{...u.planets[1].coords}:{g:1,s:7,p:2},key=O.key(coords);
 if(kind==='planet')u.planets[1].resources={...resources};
 else if(counted)u.galaxyDeltas[key]={resourcesOverride:{...resources}};
 const f={id:'occ-test',mission:'occupy',occupationVersion:1,status:'outbound',originPlanetId:p.id,originCoords:{...p.coords},targetCoords:coords,ships:{...ships},fleet:{...ships},cargo:{...cargo},departureTime:epoch-1000,arrivalTime:epoch,returnTime:epoch+100000,carrierHangars:[]};
 u.fleetsInFlight=[f];
 const old={gen:M.generateProceduralSlot,ggen:G.generateProceduralSlot,combat:M.resolveCombat,gcombat:G.resolveCombat};
 let calls=0;
 function slot(universe){return {ownerType:'bot',name:'BOT',emperor:'NPC',fleet:{},defenses:{},tech:{},resources:{...(universe.galaxyDeltas[key]?.resourcesOverride||resources)},debris:universe.galaxyDeltas[key]?.debris||{metal:0,crystal:0}};}
 M.generateProceduralSlot=G.generateProceduralSlot=slot;
 M.resolveCombat=G.resolveCombat=(f)=>{calls++;return {result:'attacker_win',attackerSurvivors:{...f},defenderFleetSurvivors:{},repairedDefenses:{},attackerLosses:{},defenderLosses:{},debris:{metal:19,crystal:23},loot:{metal:0,crystal:0,deuterium:0},roundsPlayed:1,attackerTagsAlive:{mothership:['mother']},log:[],invictusLost:0};};
 return {u,p,f,coords,key,calls:()=>calls,stock:()=>kind==='planet'?u.planets[1].resources:u.galaxyDeltas[key]?.resourcesOverride||resources,close(){M.generateProceduralSlot=old.gen;G.generateProceduralSlot=old.ggen;M.resolveCombat=old.combat;G.resolveCombat=old.gcombat;setTime(epoch);}};
}
for (const mode of ['direct','enhanced']) {
 test(`I17 ${mode} BOT senza saldo contabilizzato: nessuna consolidazione speciale`,()=>{
  const f=fixture('bot',undefined,undefined,false);try {
   const slot=M.generateProceduralSlot;
   M.generateProceduralSlot=G.generateProceduralSlot=(...a)=>{
    const generated=slot(...a);
    if(!a[0].galaxyDeltas[f.key]?.resourcesOverride) generated.resources={metal:15000,crystal:30000,deuterium:45000};
    return generated;
   };
   arrive(f,mode);
   assert.equal(f.u.activeSieges.length,1);
   assert.equal(f.u.galaxyDeltas[f.key].resourcesOverride,undefined);
   const before=plain(G.generateProceduralSlot(f.u).resources);
   setTime(epoch+DAY);
   S.settleExpiredOccupations(f.u,now());
   assert.equal(f.u.galaxyDeltas[f.key].resourcesOverride,undefined);
   eq(G.generateProceduralSlot(f.u).resources,before);
   eq(f.u.fleetsInFlight[0].cargo,{metal:20,crystal:30,deuterium:0});
  }finally{f.close();}
 });
}
test('I17 pianeta: il saldo corrente si addebita, produzione non contabilizzata e inbox intatte',()=>{
 const f=fixture('planet',{metal:0,crystal:0,deuterium:17000},{largeCargo:2});
 try {
  arrive(f,'direct');
  const p=f.u.planets[1];
  p.resources={metal:100000,crystal:0,deuterium:0};
  p.inbox={resources:{metal:50000}};
  p.lastUpdated=epoch;
  setTime(epoch+7*DAY);
  S.settleExpiredOccupations(f.u,now());
  // 168 ore e stiva sufficiente: si prende esattamente il 35% di 100000 M.
  const ret=f.u.fleetsInFlight[0];
  assert.equal(ret.cargo.metal,35000);
  assert.equal(ret.cargo.deuterium,200);
  assert.equal(p.resources.metal,65000);
  assert.equal(p.lastUpdated,epoch);
  eq(p.inbox,{resources:{metal:50000}});
 }finally{f.close();}
});
function arrive(f,mode){if(mode==='direct') M.processFleetsAndBots(f.u,epoch);else S.tickSiegesAndMissions(f.u);}
for(const kind of ['bot','planet'])for(const mode of ['direct','enhanced']){
 test(`${mode}/${kind}: liquidazione a scadenza, riposo e replay`,()=>{
  const f=fixture(kind);try{arrive(f,mode);assert.equal(f.u.activeSieges.length,1);const s=f.u.activeSieges[0];assert.equal(s.occupationTerms.endAt,epoch+DAY);assert.equal(f.u.fleetsInFlight.length,0);const snapshot=plain(s);
   setTime(epoch+H);S.tickSiegesAndMissions(f.u);eq(f.u.activeSieges[0],snapshot);eq(f.stock(),resources);
   setTime(epoch+2*DAY);S.tickSiegesAndMissions(f.u);assert.equal(f.u.activeSieges.length,0);assert.equal(f.u.fleetsInFlight.length,1);const ret=f.u.fleetsInFlight[0];assert.equal(ret.id,'occ-test');assert.equal(ret.returnStartTime,epoch+DAY);eq(ret.cargo,{metal:520,crystal:1030,deuterium:1500});eq(f.stock(),{metal:9500,crystal:19000,deuterium:28500});
   const record=f.u.occupationCooldowns[f.key];eq(record,{fleetId:'occ-test',startedAt:epoch,endedAt:epoch+DAY});
   assert.equal(O.mayStart(f.u,f.coords,record.endedAt+DAY-1),false);assert.equal(O.mayStart(f.u,f.coords,record.endedAt+DAY),true);
   const saved=plain(f.u);assert.equal(O.mayStart(saved,f.coords,record.endedAt),false);delete saved.galaxyDeltas[f.key];assert.equal(O.mayStart(saved,f.coords,record.endedAt),false);
   S.withdrawSiege(f.u,s.id);S.tickSiegesAndMissions(f.u);assert.equal(f.u.fleetsInFlight.length,1);eq(f.stock(),{metal:9500,crystal:19000,deuterium:28500});
   const before=plain(f.p.resources);const oldCount=f.p.fleet.smallCargo||0;const due=Math.max(ret.returnTime,now());M.processFleetsAndBots(f.u,due);M.processFleetsAndBots(f.u,due+1);assert.equal(f.u.fleetsInFlight.length,0);assert.equal(f.p.fleet.smallCargo,oldCount+1);for(const k of keys)assert.equal(f.p.resources[k],before[k]+ret.cargo[k]);
  }finally{f.close();}
 });
 test(`${mode}/${kind}: ritiro anticipato e D residuo`,()=>{const f=fixture(kind);try{arrive(f,mode);const id=f.u.activeSieges[0].id;setTime(epoch+12*H);S.withdrawSiege(f.u,id);const ret=f.u.fleetsInFlight[0];eq(ret.cargo,{metal:270,crystal:530,deuterium:1230});eq(f.stock(),{metal:9750,crystal:19500,deuterium:29250});assert.equal(ret.returnStartTime,epoch+12*H);assert.equal(f.u.occupationCooldowns[f.key].endedAt,epoch+12*H); }finally{f.close();}});
 test(`${mode}/${kind}: cooldown intervenuto durante il volo, nessun secondo combattimento`,()=>{const f=fixture(kind);try{f.u.occupationCooldowns={[f.key]:{fleetId:'old',settledAt:epoch-1}};arrive(f,mode);assert.equal(f.calls(),0);assert.equal(f.u.fleetsInFlight[0].status,'returning');assert.equal((f.u.activeSieges||[]).length,0);eq(f.stock(),resources); }finally{f.close();}});
}
test('bersaglio umano sostituito: nessun prelievo dalla nuova colonia',()=>{const f=fixture('planet');try{arrive(f,'direct');const id=f.u.activeSieges[0].id;f.u.planets[1].id='other';setTime(epoch+12*H);S.withdrawSiege(f.u,id);eq(f.stock(),resources);eq(f.u.fleetsInFlight[0].cargo,{metal:20,crystal:30,deuterium:480});}finally{f.close();}});
test('attacco su BOT occupato: combattimento senza conquista o consumo colonizzatrice',()=>{const f=fixture('bot');try{arrive(f,'direct');f.u.fleetsInFlight=[{...f.f,id:'attack',mission:'attack',fleet:{colonyShip:1,smallCargo:1},ships:{colonyShip:1,smallCargo:1},cargo:{metal:0,crystal:0,deuterium:0},status:'outbound'}];M.processFleetsAndBots(f.u,epoch);assert.equal(f.calls(),2);assert.equal(f.u.planets.length,1);assert.equal(f.u.fleetsInFlight[0].fleet.colonyShip,1);assert.equal(f.u.activeSieges.length,1);}finally{f.close();}});
test('identità hangar e Bacino nel rientro di nuova Occupazione',()=>{const f=fixture('bot',{metal:20,crystal:30,deuterium:960},{mothership:1,crepuscolo:1});try{f.f.carrierHangars=[{id:'mother',fighters:33}];f.f.birthBacinoAt=123;f.f.crepuscoloDamaged=true;arrive(f,'direct');setTime(epoch+H);S.withdrawSiege(f.u,f.u.activeSieges[0].id);const ret=f.u.fleetsInFlight[0];eq(ret.carrierHangars,[{id:'mother',fighters:33}]);assert.equal(ret.birthBacinoAt,123);assert.equal(ret.crepuscoloDamaged,true);}finally{f.close();}});
// I09: after expiry the planet is free independently of return materialization.
for (const kind of ['bot','planet']) for (const mode of ['direct','enhanced']) {
 test(`I09 ${mode}/${kind}: logical end before any writer, exact 24h and delayed return`,()=>{
  const f=fixture(kind);try {arrive(f,mode); const s=f.u.activeSieges[0], end=s.occupationTerms.endAt;
   assert.ok(O.activeAt(f.u,f.coords,end-1));assert.equal(O.activeAt(f.u,f.coords,end),null);
   assert.equal(O.mayStart(f.u,f.coords,end+DAY-1),false);assert.equal(O.mayStart(f.u,f.coords,end+DAY),true);
   eq(f.stock(),resources); const save=plain(f.u);assert.equal(O.mayStart(save,f.coords,end+DAY),true);
   setTime(end+3*DAY);S.withdrawSiege(f.u,s.id);assert.equal(f.u.occupationCooldowns[f.key].endedAt,end);
   assert.equal(f.u.fleetsInFlight[0].returnStartTime,end);assert.equal(O.mayStart(f.u,f.coords,end+DAY),true);
  }finally{f.close();}
 });
 test(`I09 ${mode}/${kind}: earlier fleet pending after successor starts`,()=>{
  const f=fixture(kind);try{arrive(f,mode);const old=f.u.activeSieges[0],start=old.occupationTerms.endAt+DAY;
   setTime(start);const replacement={...f.f,id:'next',arrivalTime:start,returnTime:start+100000,status:'outbound'};
   f.u.fleetsInFlight.push(replacement);
   // Resolve only the arrival in the direct writer. Enhanced tick also settles the old flight.
   if(mode==='direct') M.processFleetsAndBots(f.u,start);else arrive(f,mode);const fresh=f.u.activeSieges.find(s=>s.occupationFleetId==='next');assert.ok(fresh);
   const record=plain(f.u.occupationCooldowns[f.key]);assert.equal(record.fleetId,'next');
   S.withdrawSiege(f.u,old.id);eq(f.u.occupationCooldowns[f.key],record);
   const ret=f.u.fleetsInFlight.find(r=>r.id==='occ-test');assert.ok(ret);eq(ret.cargo,{metal:20,crystal:30,deuterium:0});eq(f.stock(),resources);
  }finally{f.close();}
 });
}
test('I09 BOT conquest after expiry before settlement preserves colonizer rule, forfeits only old occupation loot',()=>{
 const f=fixture('bot');try{arrive(f,'direct');const s=f.u.activeSieges[0],end=s.occupationTerms.endAt;setTime(end);
 const attack={...f.f,id:'attackAfter',mission:'attack',fleet:{colonyShip:1,smallCargo:1},ships:{colonyShip:1,smallCargo:1},cargo:{metal:0,crystal:0,deuterium:0},status:'outbound',arrivalTime:end,returnTime:end+10000};
 f.u.fleetsInFlight.push(attack);M.processFleetsAndBots(f.u,end);assert.equal(f.u.planets.length,2);assert.equal(attack.fleet.colonyShip,0);assert.ok(s.occupationTargetInvalidated);
 // Even if the original BOT identity subsequently appears, no entitlement resurrection.
 f.u.planets.pop();delete f.u.galaxyDeltas[f.key];const before=plain(f.stock());S.withdrawSiege(f.u,s.id);eq(f.stock(),before);
 const ret=f.u.fleetsInFlight.find(r=>r.id==='occ-test');eq(ret.cargo,{metal:20,crystal:30,deuterium:0});assert.equal(ret.returnStartTime,end);
 assert.equal(O.mayStart(f.u,f.coords,end+DAY-1),false);assert.equal(O.mayStart(f.u,f.coords,end+DAY),true);
 }finally{f.close();}
});
test('I09 invalid or legacy marker fails closed, no fabricated deadline',()=>{
 const f=fixture('bot');try{f.u.activeSieges=[{type:'occupy',targetCoords:f.coords}];assert.ok(O.activeAt(f.u,f.coords,epoch+30*DAY));assert.equal(O.mayStart(f.u,f.coords,epoch+30*DAY),false);
 f.u.activeSieges[0].occupationTerms={version:1,endAt:epoch};assert.ok(O.activeAt(f.u,f.coords,epoch+30*DAY));}finally{f.close();}
});
for(const mode of ['direct','enhanced']){
 test(`I10 ${mode}: termini respinti prima di modificare flotta, hangar e bersaglio`,()=>{
  const f=fixture('planet',{metal:20,crystal:30,deuterium:960.5},{mothership:1,crepuscolo:1});
  try {
   f.f.carrierHangars=[{id:'mother',fighters:33}];
   const p=f.u.planets[1];
   p.fleet={mothership:1};p.mothershipHangars=[{id:'defender-carrier',fighters:12}];
   const local=plain(p),cargo=plain(f.f.cargo),manifest=plain(f.f.carrierHangars);
   arrive(f,mode);
   assert.equal(f.calls(),1);
   eq(p,local);eq(f.f.cargo,cargo);eq(f.f.carrierHangars,manifest);
   assert.equal(f.u.fleetsInFlight[0].status,'returning');
   assert.equal((f.u.activeSieges || []).length,0);
   assert.equal(f.u.occupationCooldowns,undefined);
  } finally {f.close();}
 });
}
test('I10 riscatto da salvataggio: in tempo conserva cooldown, tardivo senza addebito',()=>{
 const f=fixture('planet');
 try {
  const target=f.u.planets[1], terms=O.start({smallCargo:1},{deuterium:960},epoch);
  const occ={id:'orbital',type:'occupy',targetCoords:f.coords,occupationTerms:terms,occupationFleetId:'orbit',
    ransom:{metal:100,crystal:30,deuterium:20}};
  const save=plain({...f.u,incomingSieges:[occ]});
  const old=plain(save.planets[1].resources);
  setTime(terms.endAt);
  assert.throws(()=>S.payOccupationRansom(save,'orbital'),/scaduta/);
  assert.throws(()=>S.attackOrbitingSiege(save,'orbital'),/scaduta/);
  eq(save.planets[1].resources,old);
  assert.equal(save.incomingSieges.length,1);
  setTime(epoch+H);
  S.payOccupationRansom(save,'orbital');
  assert.equal(save.incomingSieges.length,0);
  assert.equal(save.planets[1].resources.metal,target.resources.metal-100);
  assert.equal(save.occupationCooldowns[f.key].endedAt,epoch+H);
  assert.equal(O.mayStart(save,f.coords,epoch+H+DAY-1),false);
  assert.equal(O.mayStart(save,f.coords,epoch+H+DAY),true);
 } finally {f.close();}
});
test('I17 riapertura di un salvataggio: il recupero produzione ordinario precede la liquidazione',()=>{
 const f=fixture('planet',{metal:0,crystal:0,deuterium:960},{largeCargo:1});
 const UI=win.UniversumUI, savedFns={};
 const names=['cleanupMultiplayerListeners','updateOrdinaryDeparturePanel','configureGameShellUI',
   'refreshPlanetSelector','updateTopBarNumbers','switchView','startGameLoop','openModal'];
 try {
  arrive(f,'direct');
  const end=f.u.activeSieges[0].occupationTerms.endAt;
  // Risorse contabilizzate a login dall'economia normale; niente checkpoint ad hoc.
  const target=f.u.planets[1];
  target.resources={metal:1000,crystal:1000,deuterium:0};
  target.buildings={...target.buildings,metalMine:3,crystalMine:2,solarPlant:15,metalStorage:8,crystalStorage:8};
  const fromDisk=plain(f.u), control=plain(f.u);
  control.activeSieges=[];
  setTime(end);win.UniversumEngine.processOfflineProgress(control,end);
  const postProduction=control.planets[1].resources;
  assert.ok(postProduction.metal>target.resources.metal);
  for(const name of names){savedFns[name]=UI[name];UI[name]=()=>{};}
  UI.startGame(fromDisk);
  const cargo=fromDisk.fleetsInFlight[0].cargo;
  assert.equal(cargo.metal,Math.floor(postProduction.metal*(end-epoch)/(20*DAY)));
  assert.equal(fromDisk.planets[1].resources.metal+cargo.metal,postProduction.metal);
  assert.equal(fromDisk.planets[1].resources.crystal+cargo.crystal,postProduction.crystal);
  assert.equal(fromDisk.lastSeen,end);
 }finally{for(const name of names) if(name in savedFns) UI[name]=savedFns[name];f.close();}
});
test('I19 riserva fusione: il limite per ora copre il consumo nominale reale senza riscrivere il motore',()=>{
 const u=uni(1),p=u.planets[0];
 p.resources.deuterium=1000000;
 u.researches.energyTech=10;
 for(const speed of [1,1.5,5,10,20]) for(let fusionLevel=0;fusionLevel<=32;fusionLevel++){
  u.speed=speed;p.buildings.fusionReactor=fusionLevel;
  const engine=win.UniversumEngine.getPlanetProduction(p,u);
  const observed=O.fusionReservedD({bookedD:1000000,fusionLevel,speed,elapsedMs:H});
  const nominal=win.__UniversumEngineModules.nominalPlanetFusionFuelPerHour(fusionLevel,speed);
  assert.equal(observed,nominal);
  assert.ok(observed>=engine.fusionFuelPerHour,`livello ${fusionLevel}; velocità ${speed}`);
  assert.ok(engine.deuteriumPerHour>=-observed);
 }
});
test('I19 riserva fusione: conserva il carburante impegnato, arrotonda e limita alla scorta',()=>{
 const args={bookedD:1000,fusionLevel:1,speed:1};
 assert.equal(O.fusionReservedD({...args,elapsedMs:MAX}),1000);
 assert.equal(O.fusionReservedD({...args,elapsedMs:0}),0);
 assert.equal(O.fusionReservedD({...args,elapsedMs:1}),1);
 assert.equal(O.fusionReservedD({...args,elapsedMs:H-1}),11);
 assert.equal(O.fusionReservedD({...args,elapsedMs:H}),11);
 assert.equal(O.fusionReservedD({...args,elapsedMs:H+1}),12);
 assert.equal(O.fusionReservedD({...args,elapsedMs:H+1,speed:5}),56);
 assert.equal(O.fusionReservedD({...args,elapsedMs:H,bookedD:0.25}),0.25);
 assert.equal(O.fusionReservedD({...args,elapsedMs:MAX,fixedNpc:true}),0);
 assert.equal(O.fusionReservedD({...args,elapsedMs:MAX,fusionLevel:0}),0);
 assert.equal(O.fusionReservedD({...args,elapsedMs:-1}),1000);
 assert.equal(O.fusionReservedD({...args,elapsedMs:H,speed:Infinity}),1000);
 assert.equal(O.fusionReservedD({...args,elapsedMs:H,fusionLevel:61}),1000);
 assert.equal(O.fusionReservedD({...args,elapsedMs:H,speed:1.5}),17);
});
test('I20 fusione senza sintetizzatore: il D protetto coincide con il consumo contabilizzabile',()=>{
 const u=uni(1),p=u.planets[0];
 p.resources.deuterium=10000;
 p.buildings.fusionReactor=12;
 p.buildings.deuteriumSynth=0;
 u.speed=1.25;
 const expected=O.fusionReservedD({bookedD:p.resources.deuterium,fusionLevel:12,speed:1.25,elapsedMs:H});
 const after=plain(p);
 win.__UniversumEngineModules.advancePlanetResources(after,u,H/1000);
 assert.equal(10000-Math.floor(after.resources.deuterium),expected);
 assert.equal(expected,471);
});
let failed=0;for(const [name,fn] of cases){try{fn();console.log('PASS',name);}catch(e){failed++;console.error('FAIL',name,e.stack);}}console.log('I08 offline/oracle',cases.length-failed+'/'+cases.length);if(failed)process.exitCode=1;
