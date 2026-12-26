'use strict';

const assert=require('node:assert/strict');
const {E,win,uni,plain,setTime}=require('./helpers/game');
const engine=win.__UniversumEngineModules;
const online=win.__UniversumMPModules;
const start=1800000000000;
const hour=3600000;
setTime(start+hour);
const zero=()=>({metal:0,crystal:0,deuterium:0});

function world() {
  const u=uni(2);
  Object.assign(u,{creativeMode:false,lastSeen:start,serviceRevision:4,speed:1,researches:{energyTech:20,plasmaTech:10}});
  for(const p of u.planets) {
    Object.assign(p,{lastUpdated:start,serviceRevision:4,maxTemp:30,resources:{metal:1000,crystal:1000,deuterium:1000}});
    Object.assign(p.buildings,{metalMine:10,crystalMine:10,deuteriumSynth:8,solarPlant:30,fusionReactor:0});
  }
  return u;
}

{
  const u=world(),p=u.planets[0];
  const legacy=plain(E.getPlanetProduction(p,u));
  p.mineProduction={metalMine:100,crystalMine:100,deuteriumSynth:100};
  assert.deepEqual(plain(E.getPlanetProduction(p,u)),legacy);
  p.mineProduction={metalMine:0,crystalMine:20,deuteriumSynth:0};
  const down=E.getPlanetProduction(p,u);
  assert.equal(down.metalPerHour,30);
  assert.ok(down.crystalPerHour<legacy.crystalPerHour);
  assert.equal(down.deuteriumPerHour,0);
  assert.ok(down.energyBalance>legacy.energyBalance);
  assert.equal(engine.minePercentage(plain(p),'crystalMine'),20);
  assert.equal(engine.minePercentage(u.planets[1],'crystalMine'),100);
  assert.equal(engine.minePercentage({mineProduction:{metalMine:91}},'metalMine'),100);
  console.log('PASS M01 parità default 100%, consumi e produzione per singolo pianeta');
}
{
  const u=world(),p=u.planets[0],change=start+30*60*1000;
  let amount=p.resources.metal;
  const before=E.getPlanetProduction(p,u).metalPerHour;
  E.processOfflineProgress(u,change,{exact:true});
  assert.equal(p.resources.metal,amount+before/2);
  Object.assign(p,E.planEconomyChange(u,p,{id:'metalMine',kind:'mineRate',value:0}));
  E.processOfflineProgress(u,start+hour,{exact:true});
  assert.equal(p.resources.metal,amount+(before+30)/2);
  // Riapertura online dall'ultimo checkpoint: si applica solo il nuovo tratto,
  // mai la nuova percentuale al periodo precedente al checkpoint.
  const source=world(), changed=source.planets[0];
  changed.lastUpdated=change;
  changed.resources.metal=amount+before/2;
  changed.mineProduction=plain(p.mineProduction);
  const projected=online.calculateLiveResources(changed,source.speed,{now:start+hour,researches:source.researches});
  assert.equal(projected.resources.metal,Math.floor(p.resources.metal));
  console.log('PASS M01 confine a due tratti, nessun effetto retroattivo e stessa produzione online/offline');
}
{
  const u=world(), p=u.planets[0], profile={serviceRevision:4,serviceCheckpoint:start};
  const max=E.getPlanetProduction(p,u).caps.metal;
  p.resources.metal=max-4;
  const a=plain(u),b=plain(u), tracker=online.buildAbsenceTracker(a.planets,profile,start,start+hour);
  assert.equal(tracker.size,2);
  online.restoreServices(a,a.planets,profile,start+hour,{production:tracker});
  online.restoreServices(b,b.planets,profile,start+hour);
  assert.deepEqual(plain(a.planets),plain(b.planets));
  assert.equal(tracker.get(p.id).metal,4);
  assert.equal(a.planets[0].resources.metal,max);
  assert.equal(a.planets[0].resources.crystal,Math.floor(p.resources.crystal+tracker.get(p.id).crystal));
  console.log('PASS M07 tracking passivo, totale condizionato dal cap e formula identica con/senza report');
}
{
  const u=world(),p=u.planets[0],profile={serviceRevision:4,serviceCheckpoint:start};
  const spent=50;
  // Rimuovere risorse dopo metà intervallo non è produzione negativa: il
  // report integra i soli segmenti di produzione, senza contare il debit.
  p.inbox={resources:{metal:-spent},occupationDebits:{metal:spent},occupationEvents:{'occ-1':{at:start+hour/2,resources:{metal:-spent,crystal:0,deuterium:0}}}};
  const tracker=online.buildAbsenceTracker(u.planets,profile,start,start+hour);
  const predicted=E.getPlanetProduction(p,u).metalPerHour;
  online.restoreServices(u,u.planets,profile,start+hour,{production:tracker});
  assert.equal(Math.floor(tracker.get(p.id).metal),predicted);
  assert.equal(u.planets[0].resources.metal,1000+predicted-spent);
  console.log('PASS M07 debit Occupazione con data certa escluso dalla produzione');
}
{
  const u=world(), [a,b]=u.planets, profile={serviceRevision:4,serviceCheckpoint:start};
  a.inbox={resources:{metal:12}};
  b.inbox={fleet:{solarSatellite:1}};
  assert.equal(online.buildAbsenceTracker(u.planets,profile,start,start+hour).size,0);
  delete b.inbox;
  assert.equal(online.buildAbsenceTracker(u.planets,profile,start,start+hour).size,1);
  b.buildQueue=[{id:'metalMine',endTime:start+1300}];
  assert.equal(online.buildAbsenceTracker(u.planets,profile,start,start+hour).size,0);
  assert.equal(online.buildAbsenceTracker(u.planets,{...profile,researchQueue:{endTime:start+1}},start,start+hour).size,0);
  assert.equal(online.buildAbsenceTracker(u.planets,profile,start,start+20000).size,0);
  console.log('PASS M07 omette ore non dimostrabili, trasporti, satelliti e code');
}
{
  const u=world(),p=u.planets[0];
  Object.assign(p.buildings,{fusionReactor:12,deuteriumSynth:0});
  p.resources.deuterium=1;
  p.mineProduction={deuteriumSynth:0,metalMine:100,crystalMine:100};
  const tracker=new Map([[p.id,zero()]]);
  engine.trackProduction(u,tracker);
  engine.advancePlanetResources(p,u,3600);
  assert.equal(p.resources.deuterium,0);
  assert.equal(tracker.get(p.id).deuterium,0);
  assert.ok(tracker.get(p.id).metal>0);
  const previous=tracker.get(p.id).metal;
  engine.trackProduction(u,null);
  engine.advancePlanetResources(p,u,3600);
  assert.equal(tracker.get(p.id).metal,previous);
  console.log('PASS M07 esaurimento fusione, deuterio non inventato, tracker rimovibile');
}
{
  const u=world(),p=u.planets[0],forge=win.UniversumServices.forge;
  const profile={serviceRevision:4,serviceCheckpoint:start};
  p.fleet[forge]=1;
  const candidate=online.buildAbsenceTracker(u.planets,profile,start,start+hour);
  assert.equal(candidate.has(p.id),false);
  p.services={[forge]:{queue:[],at:start,fraction:{},suspended:false}};
  const tracker=online.buildAbsenceTracker(u.planets,profile,start,start+hour);
  assert.equal(tracker.has(p.id),true);
  const gross=E.getPlanetProduction(p,u).metalPerHour;
  const starting=p.resources.metal;
  online.restoreServices(u,u.planets,profile,start+hour,{production:tracker});
  const gained=tracker.get(p.id).metal;
  assert.equal(gained,Math.max(0,p.resources.metal-starting));
  assert.ok(gained<gross);
  console.log('PASS M07 manutenzione navi di servizio netta, senza fattura inventata se manca il checkpoint');
}
// A04: the report covers the verified checkpoint, not two browser readings.
for (const seconds of [484, 47*60]) {
  const u=world(),p=u.planets[0],end=start+seconds*1000;
  setTime(end);
  const profile={lastSeen:start,serviceRevision:4,serviceCheckpoint:start};
  const tracker=online.buildAbsenceTracker(u.planets,profile,profile.lastSeen,end);
  const rate=E.getPlanetProduction(p,u).crystalPerHour;
  assert.equal(tracker.size,2);
  online.restoreServices(u,u.planets,profile,end,{production:tracker});
  assert.equal(Math.floor(tracker.get(p.id).crystal),Math.floor(rate*seconds/3600));
  assert.equal(u.planets[0].resources.crystal,Math.floor(1000+rate*seconds/3600));
  console.log('PASS A04 checkpoint',seconds,'seconds, same rate',rate);
}
setTime(start+hour);
(async()=>{
  let state={lastSeen:start,nickname:'P',serviceRevision:4};
  let revision=0;
  const snap=(data,meta={fromCache:false,hasPendingWrites:false})=>({id:'player',exists:true,data:()=>({...data}),metadata:meta});
  const first=snap(state);
  // Mock di rilettura Firestore con retry CAS, non prova del Web SDK.
  let attempts=0;
  const db={async runTransaction(fn){
    for(let i=0;i<5;i++){
      attempts++;
      const prior=revision;
      const prev={...state};
      let update;
      const result=await fn({get:async()=>snap(prev),update(_ref,data){update=data;}});
      if(prior!==revision) continue;
      state={...state,...update};
      revision++;
      return result;
    }
    throw Error('retries');
  }};
  const results=await Promise.all([
    online.claimAbsenceWindow(db,{},first,start+hour,'P',()=>true),
    online.claimAbsenceWindow(db,{},first,start+hour+1000,'P',()=>true)
  ]);
  assert.equal(results.filter(Boolean).length,1);
  assert.ok(attempts>=3);
  assert.equal(state.lastSeen,start+hour+1000);
  const old=state.lastSeen;
  assert.equal(await online.claimAbsenceWindow(db,{},first,start+hour-1,'P',()=>true),false);
  assert.equal(state.lastSeen,old);
  await assert.rejects(online.claimAbsenceWindow(db,{},first,start+2*hour,'P',()=>false),/variato/);
  console.log('PASS M07 ritorni concorrenti in mock CAS: un solo rapporto, tempo non decrescente');
})().catch(err=>{console.error(err);process.exitCode=1;});
