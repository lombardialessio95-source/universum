'use strict';
// New ordinary planetary explorations only. Real offline engine and UI adapter;
// the online transaction tests are in test_atomic_dispatch.js.
const assert=require('node:assert/strict');
const {G,E,D,win,doc,uni,plain,now,setTime}=require('./helpers/game');
const C=win.UniversumMissionsCore,S=win.UniversumSiege,UI=win.UniversumUI;
const {proposed,specsFromCatalog}=require('./helpers/fmov_a_model');
const f={smallCargo:10},target={g:1,s:2,p:16},tech={combustionDrive:6,impulseDrive:4,hyperspaceDrive:4,computerTech:10,expeditionTech:6};
let tests=0;const epoch=now();
const eq=(a,b,msg)=>assert.deepEqual(plain(a),plain(b),msg);
function fixture(speed=5){const u=uni(1);Object.assign(u,{speed,researches:{...tech},activeSieges:[],incomingSieges:[],galaxies:9,systemsPerGalaxy:499});const p=u.planets[0];p.fleet={...f};return u;}
const launch=(u,path,cargo,opts,mission='explore')=>(path==='direct'?G.launchFleet:S.launchEnhancedFleet)(u,0,target,mission,f,cargo,opts);
function quote(u,pct,hours,mission='explore',path='direct'){
 const dist=G.calculateDistance(u.planets[0].coords,target),q=C.getAdjustedFlightStats(u,f,dist,pct,hours,mission,path);
 const ref=proposed(specsFromCatalog(D,f,u.researches),dist,pct/100,E.getEffectiveMilitarySpeed(u));
 eq([q.fuelCost,q.durationSec,q.holdFuelCost,q.holdDurationSec,q.exploreHours,q.capacity],[ref.robust,Math.max(10,ref.round),Math.ceil(ref.robust*.25*(hours-1)),Math.max(15,Math.floor(hours*3600/Math.sqrt(u.speed))),hours,50000],'independent formula');return q;
}
function verify(u,flight,q,before,cargo={},fee=0){
 eq(flight.mission,'explore');eq(flight.exploreHours,q.exploreHours);eq([flight.zoneArrivalTime-flight.departureTime,flight.arrivalTime-flight.zoneArrivalTime,flight.returnTime-flight.arrivalTime],[q.durationSec*1000,q.holdDurationSec*1000,q.durationSec*1000]);
 eq(u.planets[0].resources,{metal:before.metal-(cargo.metal||0),crystal:before.crystal-(cargo.crystal||0),deuterium:before.deuterium-(cargo.deuterium||0)-q.fuelCost-q.holdFuelCost-fee});eq(u.planets[0].fleet.smallCargo,0);eq(u.fleetsInFlight.length,1);assert(!JSON.stringify(flight).includes('expectedFlightStats'));assert(!JSON.stringify(flight).includes('holdFuelCost'));tests++;
}
function reject(u,fn,pattern){const before=plain(u);assert.throws(fn,pattern);eq(u,before,'rejection must not mutate');tests++;}
for(const speed of [1,5,10])for(const pct of [10,50,100])for(const hours of [1,4,7]){
 const u=fixture(speed),q=quote(u,pct,hours);
 for(const path of ['direct','enhanced','online'])eq(quote(u,pct,hours,'explore',path),q,'all previews');
 for(const path of ['direct','enhanced']){const v=fixture(speed),cargo={metal:100,crystal:21,deuterium:7},before=plain(v.planets[0].resources);verify(v,launch(v,path,cargo,{fuelPercent:pct,exploreHours:hours,expectedFlightStats:q}),q,before,cargo);}
}
console.log('54 offline launches, 81 matched previews (27 combinations)');
for(const path of ['direct','enhanced']){
 for(const [raw,hours] of [[4,4],[4.9,4],[99,7],[-2,1],[0,1],[NaN,1],['bad',1],[Infinity,7],[undefined,1]]){
  const u=fixture(),q=quote(u,50,hours,'expedition');if(hours===4)eq([q.fuelCost,q.holdFuelCost,q.capacity-q.fuelCost-q.holdFuelCost],[19,15,49966]);const before=plain(u.planets[0].resources);verify(u,launch(u,path,{}, {fuelPercent:50,expeditionHours:raw,expectedFlightStats:q},'expedition'),q,before);
 }
 for(const fee of [0,50000])for(const kind of ['capacity','D'])for(const delta of [-1,0,1]){
  const u=fixture(),q=quote(u,50,4),total=q.fuelCost+q.holdFuelCost;
  const cargo=kind==='capacity'?{metal:q.capacity-total+delta}:{deuterium:7};
  if(kind==='D')u.planets[0].resources.deuterium=total+fee+7+delta;
  const before=plain(u.planets[0].resources),opts={fuelPercent:50,exploreHours:4,blackHole:!!fee,expectedFlightStats:q};
  if(kind==='capacity'&&delta>0)reject(u,()=>launch(u,path,cargo,opts),/Capacità/);
  else if(kind==='D'&&delta<0)reject(u,()=>launch(u,path,cargo,opts),/insufficienti/);
  else verify(u,launch(u,path,cargo,opts),q,before,cargo,fee);
 }
 for(const change of [{holdFuelCost:0},{holdDurationSec:1},{fuelCost:20},{durationSec:1},{capacity:1}]){const u=fixture(),q=quote(u,50,4);reject(u,()=>launch(u,path,{}, {fuelPercent:50,exploreHours:4,expectedFlightStats:{...q,...change}}),{code:'flight-quote-changed'});}
 for(const afterZone of [false,true]){const u=fixture(),q=quote(u,50,4),p=u.planets[0],before=plain(p.resources),cargo={metal:100,deuterium:7};const flight=launch(u,path,cargo,{fuelPercent:50,exploreHours:4,expectedFlightStats:q});u.speed=100;u.researches.combustionDrive=999;const elapsed=afterZone?q.durationSec*1000:Math.floor(q.durationSec*500);setTime(afterZone?flight.zoneArrivalTime+5000:flight.departureTime+elapsed);C.recallFleet(u,flight.id);eq(flight.returnTime-now(),elapsed,'recall uses stored leg');setTime(flight.returnTime);G.processFleetsAndBots(u);eq(u.fleetsInFlight.length,0);eq(p.fleet.smallCargo,10);eq(p.resources,{...before,deuterium:before.deuterium-q.fuelCost-q.holdFuelCost});const snap=plain(p);G.processFleetsAndBots(u);eq(p,snap,'replay');setTime(epoch);tests++;}
}
const existing={id:'legacy',mission:'explore',status:'outbound',departureTime:epoch-400000,arrivalTime:epoch+3600000,returnTime:epoch+3660000,exploreHours:4};const old=fixture();old.fleetsInFlight=[plain(existing)];old.speed=100;old.researches.combustionDrive=999;quote(fixture(),50,4);eq(old.fleetsInFlight[0],existing);eq(C.getRecallDurationMs(old.fleetsInFlight[0],epoch),60000);tests++;
// UI's actual quote, assisted load and stale guard, no browser/SDK.
function uiFixture(mode,fee,availableD){
 const u=fixture(),p=u.planets[0];if(availableD!==undefined)p.resources.deuterium=availableD;const state={currentUniverse:u,isMultiplayerMode:mode==='online',fleetSelection:{...f},fleetHangarIds:[],fleetHangarPlanetId:p.id,fleetTarget:{...target},fleetFuelPercent:50,fleetMission:'explore',fleetExploreHours:4,fleetBlackHole:fee,fleetCargo:{metal:0,crystal:0,deuterium:0}};
 const els={},fill={dataset:{resource:'deuterium'},addEventListener(k,v){this[k]=v;}};
 function make(id,value=''){els[id]={value:String(value),style:{},classList:{toggle(){}},addEventListener(k,v){this[k]=v;}};}
 for(const [id,value] of Object.entries({'flt-target-g':target.g,'flt-target-s':target.s,'flt-target-p':target.p,'flt-fuel-slider':50,'flt-mission-select':'explore','flt-explore-hours':4,'flt-blackhole-chk':'','flt-cargo-m':0,'flt-cargo-c':0,'flt-cargo-d':0,'btn-launch-fleet':'','flt-cargo-status':'','flt-cargo-meter-fill':''}))make(id,value);
 els['flt-blackhole-chk'].checked=fee;doc.getElementById=id=>els[id]||null;
 const viewport={innerHTML:'',querySelectorAll:s=>s==='.fleet-cargo-fill'?[fill]:[],querySelector:()=>null};let errors=[],captured,renders=0;
 Object.assign(UI,{state,getActivePlanet:()=>p,getActivePlanetIndex:()=>0,escapeHTML:String,formatNum:String,formatDuration:String,svgIcon:()=>'',artTag:()=>'',resIconTag:()=>'',blockPendingMutation:()=>false,renderCurrentView:()=>{renders++},updateTopBarNumbers(){},playSound(){},switchView(){},toast(msg,kind){if(kind==='error')errors.push(msg)}});
 win.UniversumDB={save:async()=>{}};win.UniversumSiege=mode==='direct'?null:S;win.UniversumMP={launchOnlineFleet:async(...a)=>{captured=plain(a[6]);return {targetCoords:a[2]}}};
 UI.renderFleet(viewport);return {u,p,els,viewport,fill,errors,get captured(){return captured},get renders(){return renders}};
}
(async()=>{
 for(const mode of ['direct','enhanced','online'])for(const fee of [false,true]){
  const t=uiFixture(mode,fee),q=quote(t.u,50,4),total=q.fuelCost+q.holdFuelCost;assert(t.viewport.innerHTML.includes('>34 D</strong>'));assert(t.viewport.innerHTML.includes('(viaggio 19 + permanenza 15)'));assert(t.viewport.innerHTML.includes('Carico 0 / 49966 · Carburante riservato 34 D'));t.fill.click();eq(Number(t.els['flt-cargo-d'].value),49966);t.els['flt-cargo-d'].value='7';const before=t.p.resources.deuterium;await t.els['btn-launch-fleet'].click();eq(t.errors,[]);
  if(mode==='online'){eq(t.captured.expectedFlightStats,{durationSec:q.durationSec,fuelCost:q.fuelCost,capacity:q.capacity,holdDurationSec:q.holdDurationSec,holdFuelCost:q.holdFuelCost});eq(t.captured.blackHole,fee);}else eq(t.p.resources.deuterium,before-total-7-(fee?50000:0));tests++;
 }
 for(const mode of ['direct','enhanced','online'])for(const fee of [false,true]){const t=uiFixture(mode,fee,34+(fee?50000:0)+7);t.fill.click();eq(Number(t.els['flt-cargo-d'].value),7,'assisted load reserves fuel plus separate fee');tests++;}
 for(const mode of ['direct','enhanced']){const t=uiFixture(mode,false),b=plain(t.p);t.els['flt-explore-hours'].value='1';await t.els['btn-launch-fleet'].click();assert(t.errors.some(e=>/Preventivo di viaggio cambiato/.test(e)));eq(t.renders,1);eq(t.p,b);eq(t.u.fleetsInFlight.length,0);tests++;}
 console.log('C3-I01A offline/UI/legacy groups',tests,'PASS');
})().catch(e=>{console.error(e.stack);process.exit(1)});
