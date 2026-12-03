'use strict';
// Actual renderFleet handler, minimal DOM adapter; not a real browser.
const assert=require('node:assert/strict');
const {G,win,doc,uni,plain}=require('./helpers/game');
const UI=win.UniversumUI,C=win.UniversumMissionsCore,S=win.UniversumSiege;
const target={g:1,s:2,p:2},units=[{invictus:1},{crepuscolo:1},{invictus:1,crepuscolo:1,lightFighter:3,mothership:1}];
let tests=0;
function fixture(f,mode,dest=target,mission='transport'){
 const u=uni(2),p=u.planets[0];Object.assign(u,{speed:5,researches:{hyperspaceDrive:6,combustionDrive:6,computerTech:10},activeSieges:[],incomingSieges:[],galaxies:9,systemsPerGalaxy:499});p.bacinoSpaziale={status:'active',startedAt:123,invictusActive:4,crepuscolo:{status:'active'}};p.fleet={mothership:1,lightFighter:12};p.mothershipHangars=[{id:'m50',fighters:50}];
 const state={currentUniverse:u,isMultiplayerMode:mode==='online',fleetSelection:{...f},fleetHangarIds:f.mothership?['m50']:[],fleetHangarPlanetId:p.id,fleetTarget:{...dest},fleetFuelPercent:50,fleetMission:mission,fleetExploreHours:1,fleetCargo:{metal:0,crystal:0,deuterium:0}};
 const els={},fill={dataset:{resource:'deuterium'},addEventListener(k,v){this[k]=v;}};
 function make(id,value=''){els[id]={value:String(value),style:{},classList:{toggle(){}},addEventListener(k,v){this[k]=v;}};}
 for(const [id,value] of Object.entries({'flt-target-g':dest.g,'flt-target-s':dest.s,'flt-target-p':dest.p,'flt-fuel-slider':50,'flt-mission-select':mission,'flt-explore-hours':1,'flt-cargo-m':0,'flt-cargo-c':0,'flt-cargo-d':0,'btn-launch-fleet':'','flt-cargo-status':'','flt-cargo-meter-fill':'','flt-occupation-hours':''}))make(id,value);
 doc.getElementById=id=>els[id]||null;
 const viewport={innerHTML:'',querySelectorAll:s=>s==='.fleet-cargo-fill'?[fill]:s==='.fleet-cargo-input'?[els['flt-cargo-d']]:[],querySelector:()=>null};
 let errors=[],renders=0,captured;
 Object.assign(UI,{state,getActivePlanet:()=>p,getActivePlanetIndex:()=>0,escapeHTML:String,formatNum:String,formatDuration:String,svgIcon:()=>'',artTag:()=>'',resIconTag:()=>'',blockPendingMutation:()=>false,renderCurrentView:()=>{renders++},updateTopBarNumbers(){},playSound(){},switchView(){},toast(msg,kind){if(kind==='error')errors.push(msg)}});
 win.UniversumDB={save:async()=>{}};
 win.UniversumSiege=mode==='direct'?null:S;
 win.UniversumMP={launchOnlineFleet:async(...a)=>{captured=plain(a[6]);return {targetCoords:a[2]}}};
 UI.renderFleet(viewport);
 return {u,p,state,viewport,els,fill,errors,get renders(){return renders},get captured(){return captured}};
}
(async()=>{
 for(const mode of ['direct','enhanced','online'])for(const f of units){
  const t=fixture(f,mode),d=G.calculateDistance(t.p.coords,target),q=C.getAdjustedFlightStats(t.u,f,d,50,1,'transport',mode),j=G.getInvictusJumpCost(t.p.coords,target,f.invictus||0),fuel=q.fuelCost+j;
  assert(t.viewport.innerHTML.includes('>'+fuel+' D</strong>'));assert(t.viewport.innerHTML.includes('>'+q.durationSec+'</strong>'));assert(t.viewport.innerHTML.includes('Carico 0 / '+(q.capacity-fuel)+' · Carburante riservato '+fuel+' D'));
  if(j)assert(t.viewport.innerHTML.includes('(viaggio '+q.fuelCost+' + salto '+j+')'));
  t.fill.click();assert.equal(Number(t.els['flt-cargo-d'].value),q.capacity-fuel);t.els['flt-cargo-d'].value='7';const before=t.p.resources.deuterium;await t.els['btn-launch-fleet'].click();assert.deepStrictEqual(t.errors,[]);
  if(mode==='online'){assert.deepStrictEqual(t.captured.expectedFlightStats,{durationSec:q.durationSec,fuelCost:q.fuelCost,capacity:q.capacity,holdDurationSec:0,holdFuelCost:0,jumpFuel:j});}else assert.equal(t.p.resources.deuterium,before-fuel-7);
  tests++;
 }
 for(const mode of ['direct','enhanced']){const t=fixture({invictus:1},mode);const before=plain(t.u);t.els['flt-target-s'].value='5';await t.els['btn-launch-fleet'].click();assert(t.errors.some(e=>/Preventivo di viaggio cambiato/.test(e)));assert.equal(t.renders,1);assert.deepStrictEqual(plain(t.u),before);tests++;}
 for(const mode of ['direct','enhanced','online']){const t=fixture({invictus:1},mode,{g:2,s:1,p:2});assert(t.viewport.innerHTML.includes('Invictus: salto tra galassie vietato.'));assert(/id="btn-launch-fleet"[^>]*disabled/.test(t.viewport.innerHTML));tests++;}
 const mpModules=win.__UniversumMPModules;
 const before=mpModules.occupationV2Enabled;
 try {
  for(const [mode,flag,isV2] of [['enhanced',false,true],['online',false,false],['online',true,true]]){
   mpModules.occupationV2Enabled=flag;
   const t=fixture({invictus:1},mode,target,'occupy');
   const {innerHTML}=t.viewport;
   assert.equal(innerHTML.includes('saldo già contabilizzato'),isV2);
   assert.equal(innerHTML.includes('produzione non ancora contabilizzata'),isV2);
   assert.equal(innerHTML.includes('Prelievo periodico'),!isV2);
   t.els['flt-cargo-d'].value='5000';
   t.els['flt-cargo-d'].input();
   if(isV2) assert.equal(t.els['flt-occupation-hours'].textContent,'1.00 ore');
   else assert.equal(t.els['flt-occupation-hours'].textContent,undefined);
   tests++;
  }
 } finally {if(before===undefined) delete mpModules.occupationV2Enabled;else mpModules.occupationV2Enabled=before;}
 console.log('C2 UI DOM adapter scenarios',tests);
})().catch(e=>{console.error(e.stack);process.exit(1)});
