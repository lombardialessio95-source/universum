'use strict';
// C2-I01 independent reproduction of the C2 diagnostic. Actual game VM + frozen A model.
const assert=require('node:assert/strict');
const {G,D,win,uni,plain,setTime}=require('./helpers/game');
const {specsFromCatalog,proposed}=require('./helpers/fmov_a_model');
const C=win.UniversumMissionsCore,S=win.UniversumSiege,api=win.__UniversumGalaxyModules;
const T=1800000000000,tech={hyperspaceDrive:6,combustionDrive:6,computerTech:10};
const origin={g:1,s:1,p:2},target={g:1,s:2,p:2};
const fleets=[{invictus:1},{crepuscolo:1},{invictus:2,lightFighter:3},{crepuscolo:1,lightFighter:3},{invictus:1,crepuscolo:1,lightFighter:3}];
const mixed={...fleets[4],mothership:1};
const routes=[{g:1,s:1,p:4},target,{g:1,s:5,p:2},{g:1,s:499,p:2},{g:2,s:1,p:2}];
const zero={metal:0,crystal:0,deuterium:0};
let checks=0;
function eq(a,b,label){assert.deepEqual(plain(a),plain(b),label);checks++}
function ok(v,label){assert.ok(v,label);checks++}
function fixture(speed=5){setTime(T);const u=uni(2);Object.assign(u,{speed,researches:{...tech},activeSieges:[],incomingSieges:[]});const p=u.planets[0];p.coords={...origin};u.planets[1].coords={...target};p.fleet={lightFighter:12,mothership:1};p.mothershipHangars=[{id:'m50',fighters:50}];p.bacinoSpaziale={status:'active',startedAt:123,invictusActive:4,invictusConstructions:[],crepuscolo:{status:'active'}};return u;}
function quote(u,f,dest,pct=50,mission='transport',mode='direct') {const d=G.calculateDistance(u.planets[0].coords,dest);const q=C.getAdjustedFlightStats(u,f,d,pct,1,mission,mode);return {...q,jumpFuel:f.invictus?G.getInvictusJumpCost(u.planets[0].coords,dest,f.invictus):0};}
const launch=(u,mode,f,dest,cargo={},opts={},m='transport')=>(mode==='direct'?G.launchFleet:S.launchEnhancedFleet)(u,0,dest,m,f,cargo,{fuelPercent:50,...(f.mothership?{carrierIds:['m50']}:{}),...opts});
function denied(u,fn,pattern){const before=plain(u);assert.throws(fn,pattern);eq(u,before,'rejection no mutation')}
let total=0,blocked=0,allowed=0,more=0,same=0,less=0;
for(const f of fleets)for(const dest of routes)for(const sm of [1,5,10])for(const pct of [10,50,100]){
 const u=fixture(sm),d=G.calculateDistance(origin,dest),model=proposed(specsFromCatalog(D,f,tech),d,pct/100,sm);
 const q=G.getFleetSpeedAndFuel(u,f,d,pct,{planetaryMission:'transport'}),j=5000*(f.invictus||0)*Math.ceil(Math.abs(dest.s-origin.s)/3),cap=Object.entries(f).reduce((a,[id,n])=>a+n*D.SHIPS[id].cargo,0);
 eq(q,{ordinary:true,minSpeed:model.v,durationSec:Math.max(10,model.round),fuelCost:model.robust,capacity:cap},'model');total++;
 const old=G.getFleetSpeedAndFuel(u,f,d,pct);
 for(const mode of ['direct','enhanced','online']){const pre=quote(u,f,dest,pct,'transport',mode);eq([pre.durationSec,pre.fuelCost,pre.capacity,pre.jumpFuel],[q.durationSec,q.fuelCost,cap,j],'preview parity');}
 if(f.invictus && dest.g!==origin.g){console.log('MATRIX',JSON.stringify({f,dest,sm,pct,d,duration:q.durationSec,fuel:q.fuelCost,j:null,cap,blocked:true}));blocked++;for(const mode of ['direct','enhanced']){const v=fixture(sm);denied(v,()=>launch(v,mode,f,dest,{}, {fuelPercent:pct}),/galassi/i);}continue;}
 allowed++;if(q.fuelCost>old.fuelCost)more++;else if(q.fuelCost===old.fuelCost)same++;else less++;
 for(const mode of ['direct','enhanced']){const v=fixture(sm),p=v.planets[0],before=p.resources.deuterium;const expected=quote(v,f,dest,pct,'transport',mode);ok(cap>=q.fuelCost+j,'empty stiva');const flight=launch(v,mode,f,dest,{deuterium:3},{fuelPercent:pct,expectedFlightStats:expected});eq(p.resources.deuterium,before-3-q.fuelCost-j,'one debit');eq([flight.arrivalTime-flight.departureTime,flight.returnTime-flight.arrivalTime],[q.durationSec*1000,q.durationSec*1000],'both legs');eq(flight.birthBacinoAt,123);ok(!JSON.stringify(flight).includes('expectedFlightStats'));}
 console.log('MATRIX',JSON.stringify({f,dest,sm,pct,d,duration:q.durationSec,fuel:q.fuelCost,j,cap,blocked:false}));
}
eq([total,blocked,allowed],[225,27,198]);console.log('MATRIX TOTAL',total,'blocked',blocked,'allowed',allowed,'F increase/equal/decrease',more,same,less);
for(const n of [1,4])for(const delta of [0,1,3,4,498])eq(G.getInvictusJumpCost(origin,{...origin,s:1+delta},n),5000*n*Math.ceil(delta/3),'J threshold');
for(const mode of ['direct','enhanced'])for(const f of [...fleets,mixed])for(const mission of ['transport','deploy','recall']){
 const u=fixture(),p=u.planets[0],dest=u.planets[1],b=plain(p),beforeDest=dest.resources.metal;
 const m=mission==='recall'?'transport':mission,expected=quote(u,f,dest.coords,50,m,mode);
 const flight=launch(u,mode,f,dest.coords,{metal:100},{expectedFlightStats:expected},m);
 eq(p.resources.deuterium,b.resources.deuterium-expected.fuelCost-expected.jumpFuel);eq(p.bacinoSpaziale.invictusActive,4-(f.invictus||0));
 if(f.crepuscolo)eq(p.bacinoSpaziale.crepuscolo.status,'inMission');
 if(f.mothership)eq(flight.carrierHangars,[{id:'m50',fighters:50}]);
 const saved=plain(u),s=saved.fleetsInFlight[0],storedReturn=s.returnTime;saved.speed=1000;saved.researches={hyperspaceDrive:99,computerTech:10};
 if(mission==='recall'){setTime(s.departureTime+1000);C.recallFleet(saved,s.id);}else{setTime(s.arrivalTime);G.processFleetsAndBots(saved);eq(s.returnTime,storedReturn);eq(saved.planets[1].resources.metal,beforeDest+100);}
 setTime(s.returnTime);G.processFleetsAndBots(saved);eq(saved.fleetsInFlight.length,0);eq(saved.planets[0].bacinoSpaziale.invictusActive,4);eq(saved.planets[0].bacinoSpaziale.crepuscolo.status,'active');ok(!saved.planets[0].fleet.invictus&&!saved.planets[1].fleet.crepuscolo);
 eq(saved.planets[0].fleet.lightFighter,12-(mission==='deploy'?(f.lightFighter||0):0));if(f.mothership)eq((mission==='deploy'?saved.planets[1]:saved.planets[0]).mothershipHangars,[{id:'m50',fighters:50}]);
 eq(saved.planets[0].resources.deuterium,b.resources.deuterium-expected.fuelCost-expected.jumpFuel);const snap=plain(saved.planets);G.processFleetsAndBots(saved);eq(saved.planets,snap,'replay');console.log('CYCLE',mode,mission,JSON.stringify(f));
}
for(const mode of ['direct','enhanced'])for(const f of [{invictus:1},{crepuscolo:1},mixed])for(const type of ['stiva','deuterio'])for(const offset of [-1,0,1]){
 const u=fixture(),p=u.planets[0],q=quote(u,f,target,50,'transport',mode),fuel=q.fuelCost+q.jumpFuel;let load=type==='stiva'?q.capacity-fuel+offset:7;
 if(type==='deuterio')p.resources.deuterium=load+fuel+offset;
 const fn=()=>launch(u,mode,f,target,{deuterium:load},{expectedFlightStats:q});if(type==='stiva'?offset>0:offset<0)denied(u,fn,/Capacità|insufficienti/);else {const before=p.resources.deuterium;fn();eq(p.resources.deuterium,before-fuel-load);}
}
for(const mode of ['direct','enhanced']){
 const u=fixture(),q=quote(u,mixed,target,50,'transport',mode);
 for(const changed of [{jumpFuel:q.jumpFuel+1},{fuelCost:q.fuelCost+1},{durationSec:q.durationSec+1},{capacity:q.capacity-1}])denied(u,()=>launch(u,mode,mixed,target,{}, {expectedFlightStats:{...q,...changed}}),{code:'flight-quote-changed'});
 u.speed=10;denied(u,()=>launch(u,mode,mixed,target,{}, {expectedFlightStats:q}),{code:'flight-quote-changed'});
 denied(u,()=>launch(u,mode,mixed,{...target,s:2.5}),/Coordinate/);
 denied(u,()=>launch(u,mode,mixed,target,{metal:Number.MAX_SAFE_INTEGER+1}),/non rappresentabile/);
 const v=fixture(100000);const pre=quote(v,{invictus:1},target);eq(pre.durationSec,10);const flight=launch(v,mode,{invictus:1},target,{}, {expectedFlightStats:pre});eq(flight.arrivalTime-flight.departureTime,10000);
}
for(const mission of ['attack','transport','deploy','spy','colonize','recycle','destroyMoon'])ok(G.usesOrdinaryTravel(fixture(),mixed,mission));
for(const mission of ['explore','expedition','incursion','embargo','occupy','destroyGalattica'])ok(!G.usesOrdinaryTravel(fixture(),mixed,mission));
for(const id of ['hephaestusForge','prometheusOracle'])ok(!G.usesOrdinaryTravel(fixture(),{...mixed,[id]:1},'transport'));
ok(!G.usesOrdinaryTravel({...fixture(),creativeMode:true},mixed,'transport'));
// Previously stored return (legacy times): no opt-in and no recomputation; directly exercise special dock resolver.
for(const kind of ['destroyed','replaced','repair','lost','limbo']){
 const u=fixture(),p=u.planets[0],f={originPlanetId:p.id,originCoords:{...origin},birthBacinoAt:123,crepuscoloDamaged:['repair','lost'].includes(kind)};
 p.bacinoSpaziale.invictusActive=3;p.bacinoSpaziale.crepuscolo.status='inMission';
 if(['destroyed','lost','limbo'].includes(kind))p.bacinoSpaziale=null;if(kind==='replaced')p.bacinoSpaziale.startedAt=124;
 const returning=kind==='destroyed'||kind==='replaced'?{invictus:1}:{crepuscolo:1};const legacy=G.getFleetSpeedAndFuel(u,{crepuscolo:1},G.calculateDistance(origin,p.coords));
 api.dockSpecialShips(u,f,returning,T);eq(returning,{});
 if(kind==='destroyed'||kind==='replaced'){const delta=Object.values(u.galaxyDeltas)[0];eq(delta.debris,{metal:1200000,crystal:720000});}
 if(kind==='repair'){eq(p.bacinoSpaziale.crepuscolo.status,'repairing');eq(p.bacinoSpaziale.crepuscolo.daysTotal,10);eq(p.bacinoSpaziale.crepuscolo.nextPaymentAt,T+86400000);}
 if(kind==='limbo')eq(u.crepuscoloLimbo.arrivalAt,T+legacy.durationSec*100000);
 if(kind==='lost')ok(!u.crepuscoloLimbo);
}
// Save fixtures generated by the restored C1-I01 checkpoint, not by C2.
for(const {mode,world,duration} of require('./helpers/fmov_c2_legacy.json')){
 const u=plain(world),f=u.fleetsInFlight[0],stored=plain(f),destBefore=u.planets[1].resources.metal,homeBefore=u.planets[0].resources.deuterium;
 u.speed=1000;u.researches={hyperspaceDrive:99,computerTech:10};eq(f.arrivalTime-f.departureTime,duration);setTime(f.arrivalTime);G.processFleetsAndBots(u);eq(f.returnTime,stored.returnTime);eq(u.planets[1].resources.metal,destBefore+100);setTime(stored.returnTime);G.processFleetsAndBots(u);eq(u.fleetsInFlight.length,0);eq(u.planets[0].bacinoSpaziale.invictusActive,4);eq(u.planets[0].bacinoSpaziale.crepuscolo.status,'active');eq(u.planets[0].mothershipHangars,[{id:'m50',fighters:50}]);eq(u.planets[0].fleet.lightFighter,12);eq(u.planets[0].resources.deuterium,homeBefore);const snapshot=plain(u.planets);G.processFleetsAndBots(u);eq(u.planets,snapshot);console.log('PASS C1-I01 original saved mission',mode,duration);
}
console.log('C2 OFFLINE assertions',checks);
