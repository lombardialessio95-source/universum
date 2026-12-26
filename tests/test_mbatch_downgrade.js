'use strict';

const {assert,D,E,win,uni,plain,test}=require('./helpers/game');
const online=win.__UniversumMPModules;
const plan=(u,p,id,level,isMoon=false)=>E.planEconomyChange(u,p,{kind:'downgrade',id,level,isMoon});

test('M03: esattamente un livello, piano puro, zero costi/rimborsi e rifiuto livello non confermato',()=>{
  const u=uni(),p=u.planets[0];
  p.buildings.metalMine=12;
  const before=plain(p);
  assert.throws(()=>plan(u,p,'metalMine',13),/Conferma/);
  const patch=plan(u,p,'metalMine',12);
  assert.equal(patch.buildings.metalMine,11);
  assert.deepEqual(Object.keys(patch),['buildings']);
  assert.deepEqual(plain(p),before);
  Object.assign(p,patch);
  assert.throws(()=>plan(u,p,'metalMine',12),/Conferma/);
  p.buildings.metalMine=0;
  assert.throws(()=>plan(u,p,'metalMine',0),/indisponibile/);
  assert.deepEqual(plain(p.resources),before.resources);
});

test('M03: calcolo punti canonico e legacy, una sola perdita di 150 punti',()=>{
  for (const buildings of [
    {deuteriumSynth:8},
    {deuteriumSynthesizer:8},
    {deuteriumSynth:8,deuteriumSynthesizer:7}
  ]) {
    const u=uni(),p=u.planets[0];
    Object.assign(p.buildings,buildings);
    const score=()=>online.computePointBreakdown(u).total;
    const before=score();
    const patch=plan(u,p,'deuteriumSynth',8);
    assert.equal(patch.buildings.deuteriumSynth,7);
    Object.assign(p,patch);
    assert.equal(before-score(),150);
  }
});

test('M03: Terraformer, campi lunari e prerequisiti lunari',()=>{
  const u=uni(),p=u.planets[0];
  u.researches={};
  p.fieldsMax=3;
  p.buildings={terraformer:1,metalMine:4};
  assert.throws(()=>plan(u,p,'terraformer',1),/Campi insufficienti/);
  p.buildings.metalMine=3;
  assert.equal(plan(u,p,'terraformer',1).buildings.terraformer,0);

  p.moon={fieldsMax:1,buildings:{lunarBase:2,sensorPhalanx:4},buildQueue:[]};
  assert.throws(()=>plan(u,p,'lunarBase',2,true),/Campi insufficienti/);
  p.moon.buildings.sensorPhalanx=3;
  assert.equal(plan(u,p,'lunarBase',2,true).moon.buildings.lunarBase,1);
  p.moon.buildings.secretShipyard=1;
  assert.throws(()=>plan(u,p,'lunarBase',2,true),/Cantiere Segreto/);
  assert.equal(p.moon.buildings.lunarBase,2);
});

test('M03: limite deposito inclusivo e nessun taglio delle risorse',()=>{
  const u=uni(),p=u.planets[0];
  p.buildings.metalStorage=2;
  p.resources.metal=D.getStorageCapacity(1);
  assert.equal(plan(u,p,'metalStorage',2).buildings.metalStorage,1);
  p.resources.metal+=1;
  assert.throws(()=>plan(u,p,'metalStorage',2),/deposito/i);
  assert.equal(p.resources.metal,D.getStorageCapacity(1)+1);
});

test('M03: cantiere, voli, assedi, inventari e Bacino',()=>{
  const u=uni(),p=u.planets[0];
  u.researches={hyperspaceTech:8,megastructureEngineering:5};
  p.buildings.shipyard=12;
  p.bacinoSpaziale={status:'active',invictusActive:2};
  assert.throws(()=>plan(u,p,'shipyard',12),/Bacino Spaziale/);
  p.bacinoSpaziale=null;
  p.buildings.shipyard=4;
  const id='heavyCargo';
  // La Grande Stiva utilizza il livello 4; si prova una nave definita in catalogo.
  const key=Object.keys(D.SHIPS).find(k=>D.SHIPS[k].requirements?.buildings?.shipyard===4) || id;
  p.fleet[key]=1;
  assert.throws(()=>plan(u,p,'shipyard',4),/Livello richiesto/);
  delete p.fleet[key];
  u.fleetsInFlight=[{originCoords:p.coords,status:'returning',ships:{[key]:1}}];
  assert.throws(()=>plan(u,p,'shipyard',4),/Livello richiesto/);
  u.fleetsInFlight[0].status='completed';
  assert.equal(plan(u,p,'shipyard',4).buildings.shipyard,3);
  u.fleetsInFlight=[];
  u.activeSieges=[{originPlanetId:p.id,originCoords:{g:1,s:99,p:2},ships:{[key]:1}}];
  assert.throws(()=>plan(u,p,'shipyard',4),/Livello richiesto/);
  u.activeSieges[0].originGalatticaId='mobile';
  assert.equal(plan(u,p,'shipyard',4).buildings.shipyard,3);
});

test('M03: blocco code planetarie, lunari, ricerca e servizi',()=>{
  const u=uni(),p=u.planets[0];
  p.buildings.metalMine=2;
  p.moon={fieldsMax:2,buildings:{lunarBase:1},buildQueue:[]};
  for (const q of [p.buildQueue,p.shipyardQueue,p.defenseQueue,p.moon.buildQueue]) {
    q.push({id:'job'});
    assert.throws(()=>plan(u,p,'metalMine',2),/code/);
    q.pop();
  }
  u.researchQueue={id:'tech'};
  assert.throws(()=>plan(u,p,'metalMine',2),/code/);
  u.researchQueue=null;
  u.planets[1].localResearchQueue={id:'local-tech'};
  assert.throws(()=>plan(u,p,'metalMine',2),/code/);
  u.planets[1].localResearchQueue=null;
  p.services={legacyNull:null,feature:{queue:[{id:'service'}]}};
  assert.throws(()=>plan(u,p,'metalMine',2),/code/);
  p.services.feature.queue=[];
  assert.equal(plan(u,p,'metalMine',2).buildings.metalMine,1);
});

(async()=>{
  const u=uni(),p=u.planets[0];
  p.buildings.metalMine=7;
  const UI=win.UniversumUI;
  const messages=[], actions=[];
  let allow=false, confirmCount=0, click;
  UI.confirmAction=async ({message,accept})=>{assert.match(message,/dal livello 7 al livello 6.*Nessun rimborso/);assert.equal(accept,'Depotenzia');confirmCount++;return allow;};
  UI.state.currentUniverse=u;
  UI.getActivePlanet=()=>p;
  UI.toast=(msg)=>messages.push(msg);
  UI.renderCurrentView=()=>{};
  UI.updateTopBarNumbers=()=>{};
  UI.applyEconomyChange=async (universe,planet,action)=>actions.push({universe,planet,action});
  const button={dataset:{down:'metalMine',downLevel:'7'},addEventListener:(type,cb)=>{assert.equal(type,'click');click=cb;}};
  UI.bindEconomySettings({querySelectorAll:s=>s==='[data-down]'?[button]:[]},u,p);
  p.buildings.metalMine=8;
  await click();
  assert.equal(confirmCount,0);
  assert.match(messages[0],/livello è cambiato/);
  p.buildings.metalMine=7;
  await click();
  assert.equal(confirmCount,1);
  assert.equal(actions.length,0);
  allow=true;
  await click();
  assert.equal(confirmCount,2);
  assert.equal(actions.length,1);
  assert.equal(actions[0].action.level,7);
  assert.equal(actions[0].action.isMoon,false);
  // A completion while the confirmation is open must require a new confirmation.
  UI.confirmAction=async ()=>{p.buildings.metalMine=8;return true;};
  await click();
  assert.equal(actions.length,1);
  assert.match(messages.at(-1),/livello è cambiato/);
  console.log('OK M03: conferma grafica, annulla, livello cambiato durante attesa');
})().catch(error=>{console.error(error);process.exitCode=1;});
