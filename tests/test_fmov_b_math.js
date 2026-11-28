'use strict';
// Production code, real catalog and fixed clock; reference model and matrix frozen from approved F-MOV-A.
const assert=require('node:assert/strict');
const {G,E,D,win,uni,plain,now,setTime}=require('./helpers/game');
const matrix=require('./helpers/fmov_a_matrix.json');
const {specsFromCatalog,proposed}=require('./helpers/fmov_a_model');
const C=win.UniversumMissionsCore,S=win.UniversumSiege;
const calc=win.__UniversumGalaxyModules.ordinaryFlightStats;
const origin={g:3,s:22,p:1},target={g:3,s:23,p:1};
let checks=0;
function eq(a,b,label){assert.deepEqual(plain(a),plain(b),label);checks++;}
function ok(v,l){assert.ok(v,l);checks++;}
function rejects(fn,re){assert.throws(fn,re);checks++;}
function fixture(fleet,tech={},speed=1,creativeMode=false){const u=uni(1);Object.assign(u,{speed,creativeMode,researches:{...tech},activeSieges:[],incomingSieges:[]});const p=u.planets[0];Object.assign(p,{coords:{...origin},fleet:{...fleet},resources:{metal:1e12,crystal:1e12,deuterium:1e12}});return u;}
const select=(u,f,d,p,m='transport')=>G.getFleetSpeedAndFuel(u,f,d,p,{planetaryMission:m});
function trip(u,mode,fleet,coords,cargo,options={},mission='transport'){
 return mode==='direct'?G.launchFleet(u,0,coords,mission,fleet,cargo,options):S.launchEnhancedFleet(u,0,coords,mission,fleet,cargo,options);
}
for(const row of matrix){const {fleet,tech,distance,speed,pct,fuelCost,capacity,minSpeed}=row;const durationSec=Math.max(10,row.durationSec);
 const u=fixture(fleet,tech,speed);
 eq(G.calculateDistance(origin,target),distance,'same distance');
 const q=select(u,fleet,distance,pct);
 eq(q,{ordinary:true,minSpeed,durationSec,fuelCost,capacity},'actual quote vs approved F-MOV-A '+row.case);
 for(const mode of ['direct','enhanced','online']){
   const preview=C.getAdjustedFlightStats(u,fleet,distance,pct,1,'transport',mode);
   eq([preview.durationSec,preview.fuelCost,preview.capacity],[durationSec,fuelCost,capacity],'preview '+mode);
   if(mode==='online')continue;
   const v=fixture(fleet,tech,speed),before=v.planets[0].resources.deuterium;
   const flight=trip(v,mode,fleet,target,{metal:capacity-fuelCost},{fuelPercent:pct});
   eq([flight.arrivalTime-flight.departureTime,flight.returnTime-flight.arrivalTime],[durationSec*1000,durationSec*1000],'both legs');
   eq(v.planets[0].resources.deuterium,before-fuelCost,'actual debit');
   eq(v.planets[0].resources.metal,1e12-(capacity-fuelCost),'cargo');
   eq(flight.cargo.metal,capacity-fuelCost,'exact stowage');
 }
}
console.log('54/54 frozen F-MOV-A cases; 162 previews, 108 real offline engine launches PASS');
const tech={combustionDrive:6,impulseDrive:4,hyperspaceDrive:4,computerTech:10,expeditionTech:4};
const ids=Object.keys(D.SHIPS).filter(id=>!['solarSatellite','invictus','crepuscolo','hephaestusForge','prometheusOracle'].includes(id));
const fleets=[...ids.map(id=>({[id]:1})),...ids.map(id=>({[id]:1000})),{cruiser:1,battleship:1,recycler:1},{espionageProbe:1000,deathStar:1},{lightFighter:1000,bomber:10},{smallCargo:1,largeCargo:1}];
let sweep=0,under5=0,under10=0,changed=0,blocked=0,legacyCarriers=0;
for(const fleet of fleets)for(const d of [5,1005,1075,2795,10000,39374,39375,50010,20000,160000])for(const speed of [1,2,5,10,100,1000])for(const pct of [10,20,30,40,50,60,70,80,90,100]){
 const model=proposed(specsFromCatalog(D,fleet,tech),d,pct/100,speed),u={speed,researches:tech};
 const q=calc(u,fleet,d,pct);sweep++;
 eq([q.durationSec,q.fuelCost,q.minSpeed],[Math.max(10,model.round),model.robust,model.v],'actual shared calculator vs independent model');
 ok(Number.isSafeInteger(q.fuelCost)&&Number.isSafeInteger(q.durationSec)&&q.durationSec>=10,'safe results');
 if(model.round<5)under5++;
 if(model.round<10)under10++;
 if(q.durationSec!==model.guarded)changed++;
 if(q.fuelCost>q.capacity)blocked++;
 if(fleet.mothership){legacyCarriers++;eq(G.usesOrdinaryTravel(u,fleet,'transport'),false,'carrier routing is legacy B');}
 else eq(select(u,fleet,d,pct),q,'production selection');
}
eq(sweep,18000,'sweep count');eq(under5,974,'historical min clamp count');eq(changed,under10,'only results below new floor change');console.log('B1 duration changed='+changed+'; fuel identical on 18000 cases');eq(blocked,2928,'capacity count');
console.log('18,000/18,000 production calculator vs independent reference; '+legacyCarriers+' carrier-only math comparisons (carrier dispatch legacy), '+blocked+' over capacity');
const base=fixture({smallCargo:1},tech,5),q=select(base,{smallCargo:1},2795,50),f=q.fuelCost;
for(const mode of ['direct','enhanced']){
 for(const offset of [-1,0,1]){
  const u=fixture({smallCargo:1},tech,5),before=plain(u),load=5000-f+offset;
  if(offset>0){rejects(()=>trip(u,mode,{smallCargo:1},target,{metal:load},{fuelPercent:50}),/Capacità/);eq(u,before,'rejection no mutation');}
  else {trip(u,mode,{smallCargo:1},target,{metal:load},{fuelPercent:50});eq(u.planets[0].resources.metal,1e12-load,'exact +/- stowage');}
 }
 for(const offset of [-1,0,1]){
  const u=fixture({smallCargo:1},tech,5);u.planets[0].resources.deuterium=f+offset;const before=plain(u);
  if(offset<0){rejects(()=>trip(u,mode,{smallCargo:1},target,{}, {fuelPercent:50}),/insufficienti/);eq(u,before,'no D mutation');}
  else {trip(u,mode,{smallCargo:1},target,{}, {fuelPercent:50});eq(u.planets[0].resources.deuterium,offset,'exact +/- D');}
 }
 for(const p of [10,100]){const u=fixture({espionageProbe:1},tech,1),dest={g:11,s:22,p:1},before=plain(u);rejects(()=>trip(u,mode,{espionageProbe:1},dest,{}, {fuelPercent:p},'spy'),/Capacità/);eq(u,before,'probe cannot launch over stiva');}
 const u=fixture({smallCargo:1},tech,5),before=plain(u);rejects(()=>trip(u,mode,{smallCargo:1},target,{metal:Number.MAX_SAFE_INTEGER+1},{fuelPercent:50}),/non rappresentabile/);eq(u,before,'unsafe cargo before mutation');
}
const probe=fixture({espionageProbe:1},tech,1);eq(calc(probe,{espionageProbe:1},39374,100).fuelCost,5,'probe exact threshold');eq(calc(probe,{espionageProbe:1},39375,100).fuelCost,6,'probe threshold +1');
rejects(()=>calc(base,{mothership:Number.MAX_SAFE_INTEGER},160000,100),/non rappresentabile/);rejects(()=>calc(base,{smallCargo:Infinity},2795,100),/non valida/);rejects(()=>calc(base,{smallCargo:1},NaN,100),/non validi/);rejects(()=>calc({...base,speed:Infinity},{smallCargo:1},2795,100),/non validi/);
eq(calc(base,{},2795,100),{ordinary:true,minSpeed:0,durationSec:0,fuelCost:0,capacity:0},'empty preview');
// Separate military accessor intentionally retains effective values, including turbo; ignore Suprema field.
const clock=now(),u=fixture({smallCargo:1},tech,5);u.militarySpeed=123;u.turboUntil=clock+1000;
eq(E.getEffectiveMilitarySpeed(u),10,'turbo');eq(E.getEffectiveSpeed(u),10,'economy unchanged');
eq(select(u,{smallCargo:1},2795,100).durationSec,calc({...u,speed:10,turboUntil:0},{smallCargo:1},2795,100).durationSec,'turbo travel');
setTime(clock+1000);eq(E.getEffectiveMilitarySpeed(u),5,'turbo expiry');eq(E.getEffectiveSpeed(u),5,'economy expiry');setTime(clock);
// Exploration keeps hold and loot logic; surcharge is still enhanced-only and occupies stiva, BH is separate.
for(const mode of ['direct','enhanced','online']){
 const v=fixture({smallCargo:1},tech,5),stats=C.getAdjustedFlightStats(v,{smallCargo:1},2795,50,3,'explore',mode);
 eq(stats.durationSec,q.durationSec,'explore trip');eq(stats.holdDurationSec,C.getExplorationHoldDurationSec(v,3),'unchanged hold');eq(stats.holdFuelCost,mode==='enhanced'?Math.ceil(f*.25*2):0,'existing path-specific hold rule');
 if(mode==='online')continue;
 const cap=5000-f-stats.holdFuelCost;
 const flight=trip(v,mode,{smallCargo:1},target,{metal:cap},{fuelPercent:50,exploreHours:3,blackHole:true},'explore');
 eq([flight.zoneArrivalTime-flight.departureTime,flight.arrivalTime-flight.zoneArrivalTime,flight.returnTime-flight.arrivalTime],[q.durationSec*1000,stats.holdDurationSec*1000,q.durationSec*1000],'separate persisted timeline');
 eq(v.planets[0].resources.deuterium,1e12-f-stats.holdFuelCost-50000,'distinct hold/fee debit');
 const no=fixture({smallCargo:1},tech,5),before=plain(no);rejects(()=>trip(no,mode,{smallCargo:1},target,{metal:cap+1},{fuelPercent:50,exploreHours:3},'explore'),/Capacità/);eq(no,before,'hold reserve capacity+1');
}
const c=fixture({smallCargo:1},tech,5,true);eq(G.getFleetSpeedAndFuel(c,{smallCargo:1},2795,50,{planetaryMission:'transport'}).durationSec,3,'creative direct unchanged');eq(C.getAdjustedFlightStats(c,{smallCargo:1},2795,50,1,'transport').durationSec,6,'creative enhanced unchanged');
for(const [fleet,mission] of [[{invictus:1},'attack'],[{crepuscolo:1},'attack'],[{mothership:1},'transport'],[{hephaestusForge:1},'deploy'],[{prometheusOracle:1,smallCargo:1},'deploy'],[{deathStar:1},'destroyGalattica'],[{smallCargo:1},'embargo'],[{smallCargo:1},'occupy'],[{mothership:1},'incursion']]){
 const v=fixture(fleet,tech,5);eq(select(v,fleet,2795,50,mission),G.getFleetSpeedAndFuel(v,fleet,2795,50),'explicit legacy path '+mission);
}
// B1: minimum applies to both legs of new ordinary flights only, without fuel changes.
for(const mode of ['direct','enhanced','online'])for(const [fleet,mission,fuel] of [[{espionageProbe:2},'spy',1],[{lightFighter:1},'attack',3]]){
 const v=fixture(fleet,tech,1000);v.planets[0].coords={g:1,s:1,p:2};const dest={g:1,s:1,p:3},d=G.calculateDistance(v.planets[0].coords,dest);
 const q=C.getAdjustedFlightStats(v,fleet,d,100,1,mission,mode);eq(q.durationSec,10,'B1 short preview');eq(q.fuelCost,fuel,'B1 fuel unchanged');
 if(mode==='online')continue;
 const flight=trip(v,mode,fleet,dest,{}, {fuelPercent:100,expectedFlightStats:q},mission);
 eq([flight.arrivalTime-flight.departureTime,flight.returnTime-flight.arrivalTime],[10000,10000],'B1 short legs');eq(v.planets[0].resources.deuterium,1e12-fuel,'B1 unchanged debit');
}
const oldShort={id:'old5',mission:'spy',status:'outbound',departureTime:clock-1000,arrivalTime:clock+4000,returnTime:clock+9000};
const oldWorld=fixture({espionageProbe:2},tech,1000);oldWorld.fleetsInFlight=[plain(oldShort)];eq(oldWorld.fleetsInFlight[0],oldShort,'old five second mission unchanged');eq(C.getRecallDurationMs(oldShort,clock),2000,'existing short recall unchanged');
// A stale preview after turbo expiry cannot debit with an unreviewed new ETA.
for(const mode of ['direct','enhanced']){
 const v=fixture({smallCargo:1},tech,5);v.turboUntil=clock+1000;
 const expected=C.getAdjustedFlightStats(v,{smallCargo:1},2795,100,1,'transport',mode);
 setTime(clock+1000);const before=plain(v);
 assert.throws(()=>trip(v,mode,{smallCargo:1},target,{}, {expectedFlightStats:expected}),{code:'flight-quote-changed'});checks++;
 eq(v,before,'stale quote no mutation');
 const fresh=C.getAdjustedFlightStats(v,{smallCargo:1},2795,100,1,'transport',mode);
 const flight=trip(v,mode,{smallCargo:1},target,{}, {expectedFlightStats:fresh});
 eq(flight.arrivalTime-flight.departureTime,fresh.durationSec*1000,'reviewed quote duration');
 ok(!('expectedFlightStats' in flight.options),'no transient quote in saved fleet');setTime(clock);
}
// Already stored fleet: recall depends only on frozen timestamps, not the new quote or changed drive research.
const legacy={id:'old',mission:'explore',status:'outbound',departureTime:clock-200000,arrivalTime:clock+3600000,returnTime:clock+3660000,exploreHours:3};const saved=plain(legacy),v=fixture({smallCargo:1},tech,5);v.fleetsInFlight=[plain(legacy)];v.speed=1000;v.researches.combustionDrive=999;
eq(v.fleetsInFlight[0],saved,'load existing saved mission untouched');eq(C.getRecallDurationMs(v.fleetsInFlight[0],clock),60000,'legacy recall uses original leg');C.recallFleet(v,'old');eq(v.fleetsInFlight[0].returnTime,clock+60000,'legacy recall preserves ETA');
console.log('F-MOV-B math/offline/preview/legacy '+checks+' assertions PASS');
