'use strict';
// Actual renderFleet handler, minimal DOM adapter; not a real browser.
const assert=require('node:assert/strict');
const {G,win,doc,uni,plain}=require('./helpers/game');
const UI=win.UniversumUI,C=win.UniversumMissionsCore,S=win.UniversumSiege;
const target={g:1,s:2,p:2},units=[{invictus:1},{crepuscolo:1},{invictus:1,crepuscolo:1,lightFighter:3,mothership:1}];
let tests=0;
function fixture(f,mode,dest=target,mission='transport',uniId='unit'){
 const u=uni(2),p=u.planets[0];Object.assign(u,{id:uniId,speed:5,researches:{hyperspaceDrive:6,combustionDrive:6,computerTech:10},activeSieges:[],incomingSieges:[],galaxies:9,systemsPerGalaxy:499});p.bacinoSpaziale={status:'active',startedAt:123,invictusActive:4,crepuscolo:{status:'active'}};p.fleet={mothership:1,lightFighter:12};p.mothershipHangars=[{id:'m50',fighters:50}];
 const state={currentUniverse:u,currentView:'fleet',isMultiplayerMode:mode==='online',fleetSelection:{...f},fleetHangarIds:f.mothership?['m50']:[],fleetHangarPlanetId:p.id,fleetTarget:{...dest},fleetFuelPercent:50,fleetMission:mission,fleetExploreHours:1,fleetCargo:{metal:0,crystal:0,deuterium:0}};
 const els={},fill={dataset:{resource:'deuterium'},addEventListener(k,v){this[k]=v;}};
 function make(id,value=''){els[id]={value:String(value),style:{},classList:{toggle(){}},addEventListener(k,v){this[k]=v;}};}
 for(const [id,value] of Object.entries({'flt-target-g':dest.g,'flt-target-s':dest.s,'flt-target-p':dest.p,'flt-fuel-slider':50,'flt-mission-select':mission,'flt-explore-hours':1,'flt-cargo-m':0,'flt-cargo-c':0,'flt-cargo-d':0,'btn-launch-fleet':'','flt-cargo-status':'','flt-cargo-meter-fill':'','flt-occupation-hours':''}))make(id,value);
 doc.getElementById=id=>els[id]||null;
 let markup='',preview;
 const viewport={get innerHTML(){return markup},set innerHTML(html){
   markup=html;
   const body=html.match(/<span id="flt-occupation-preview">([^]*?)<\/span>/);
   preview=body?{innerHTML:body[1]}:null;
  },querySelectorAll:s=>s==='.fleet-cargo-fill'?[fill]:s==='.fleet-cargo-input'?[els['flt-cargo-d']]:[],
  querySelector:s=>s==='#flt-occupation-preview'?preview:null};
 let errors=[],renders=0,captured;
 Object.assign(UI,{state,getActivePlanet:()=>p,getActivePlanetIndex:()=>0,escapeHTML:String,formatNum:String,formatDuration:String,svgIcon:()=>'',artTag:()=>'',resIconTag:()=>'',blockPendingMutation:()=>false,renderCurrentView:()=>{renders++},updateTopBarNumbers(){},playSound(){},switchView(){},toast(msg,kind){if(kind==='error')errors.push(msg)}});
 win.UniversumDB={save:async()=>{}};
 win.UniversumSiege=mode==='direct'?null:S;
 win.UniversumMP={launchOnlineFleet:async(...a)=>{captured=plain(a[6]);return {targetCoords:a[2]}}};
 UI.renderFleet(viewport);
 return {u,p,state,viewport,els,fill,errors,get preview(){return preview},get renders(){return renders},get captured(){return captured}};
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
 const mpModules=win.__UniversumMPModules, oldAuth=win.fbAuth, oldDB=win.fbDB;
 const reader=mpModules.readOccupationV2LaunchMode, flush=()=>new Promise(resolve=>setImmediate(resolve));
 const check=(t,isV2)=>{
   const html=t.preview.innerHTML;
   assert.equal(html.includes('saldo già contabilizzato'),isV2);
   assert.equal(html.includes('produzione non ancora contabilizzata'),isV2);
   assert.equal(html.includes('resta riservata alla fusione'),isV2 && t.state.isMultiplayerMode);
   assert.equal(html.includes('deuterio già consumato dalla fusione'),isV2 && !t.state.isMultiplayerMode);
   assert.equal(html.includes('Prelievo periodico'),!isV2);
   t.els['flt-cargo-d'].value='5000';
   t.els['flt-cargo-d'].input();
   if(isV2) assert.equal(t.els['flt-occupation-hours'].textContent,'1.00 ore');
   else assert.equal(t.els['flt-occupation-hours'].textContent,undefined);
   tests++;
 };
 try {
  // La stessa funzione usata dal lancio esige dati server confermati.
  let dbRead=0,fromCache=false,hasPendingWrites=false,exists=true,enabled=true;
  const path=[];
  win.fbDB={collection(n){path.push(n);return this;},doc(n){path.push(n);return this;},
    async get(options){++dbRead;assert.equal(options.source,'server');
      return {metadata:{fromCache,hasPendingWrites},exists,data:()=>({enabled})}}};
  assert.equal(await reader('verified'),true);
  assert.deepEqual(path,['online_universes','verified','occupationConfig','v2']);
  fromCache=true;await assert.rejects(reader('cache'),/non verificata dal server/);
  fromCache=false;hasPendingWrites=true;await assert.rejects(reader('pending'),/non verificata dal server/);
  hasPendingWrites=false;exists=false;assert.equal(await reader('absent'),false);
  exists=true;enabled='true';assert.equal(await reader('invalid'),false);
  assert.equal(dbRead,5);tests++;

  win.fbAuth={currentUser:{uid:'pilot'}};
  const calls=[];
  let resolveFirst;
  mpModules.readOccupationV2LaunchMode=id=>{
   calls.push(id);
   if(id==='old')return new Promise(resolve=>{resolveFirst=resolve});
   if(id==='unknown')return Promise.reject(Error('server offline'));
   return id==='enabled';
  };
  check(fixture({invictus:1},'enhanced',target,'occupy'),true);
  assert.equal(calls.length,0);
  const old=fixture({invictus:1},'online',target,'occupy','old');
  assert.match(old.preview.innerHTML,/Verifica della modalità Occupazione/);
  UI.renderFleet(old.viewport);
  await flush();assert.deepEqual(calls,['old']);
  const active=fixture({invictus:1},'online',target,'occupy','enabled');
  assert.match(active.preview.innerHTML,/Verifica della modalità Occupazione/);
  resolveFirst(true);
  await flush();
  assert.match(old.preview.innerHTML,/Verifica della modalità Occupazione/);
  check(active,true);
  UI.renderFleet(active.viewport);await flush();
  assert.deepEqual(calls,['old','enabled']);
  assert.match(active.preview.innerHTML,/saldo già contabilizzato/);
  const disabled=fixture({invictus:1},'online',target,'occupy','disabled');
  await flush();check(disabled,false);
  const unknown=fixture({invictus:1},'online',target,'occupy','unknown');
  await flush();
  assert.match(unknown.preview.innerHTML,/non ancora verificata/);
  assert.doesNotMatch(unknown.preview.innerHTML,/Prelievo periodico|saldo già contabilizzato/);tests++;
  const same=fixture({invictus:1},'online',target,'occupy','enabled');
  await flush();check(same,true);
  const generation=UI._ordinaryEntryGeneration;
  UI._ordinaryEntryGeneration=(generation||0)+1;
  UI.renderFleet(same.viewport);await flush();
  assert.equal(calls.filter(id=>id==='enabled').length,3);
  UI._ordinaryEntryGeneration=generation;
  win.fbAuth.currentUser={uid:'second'};
  UI.renderFleet(same.viewport);await flush();
  assert.equal(calls.filter(id=>id==='enabled').length,4);tests++;
 } finally {mpModules.readOccupationV2LaunchMode=reader;win.fbAuth=oldAuth;win.fbDB=oldDB;}
 console.log('C2 UI DOM adapter scenarios',tests);
})().catch(e=>{console.error(e.stack);process.exit(1)});
