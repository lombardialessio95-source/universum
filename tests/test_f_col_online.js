'use strict';

const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const Module=require('node:module');
const baseScript=readFileSync(join(__dirname,'test_fase3_online.js'),'utf8');
const marker='(async()=>{\n const {uni,p}=setup();';
if(!baseScript.includes(marker)) throw Error('Banco transazioni assente.');
const harness=baseScript.slice(0,baseScript.indexOf(marker))
 .replace('      let wrote = false;', '      let wrote = false, lunar=false;')
 .replace('        update: (ref, upd) => { wrote = true;', '        update: (ref, upd) => { lunar ||= Boolean(upd.lastLunarAction); wrote = true;')
 .replace('      writes.forEach((w) => w());', `      if (lunar && inject === 'before') { inject=null; throw Error('rete prima'); }
      writes.forEach((w) => w());
      if (lunar && inject === 'after') { inject=null; throw Error('ACK persa; Falange: validazione, privacy, ACK persa e un solo addebito'); }`);
const scenarios=String.raw`
let inject=null;
const origin=t+'/planets/1_1_2', dest=t+'/planets/1_2_2';
function fixture(){
 const {uni,p}=setup(), b=game.planet('B');
 const logic=game.win.__UniversumGalaxyModules;
 b.ownerUid='u1';b.fleet={mothership:1,smallCargo:2};b.mothershipHangars=[{id:'mother_b',fighters:15}];
 for(const item of [p,b]){item.moon=logic.makeMoon(item.name);item.moon.buildings.jumpGate=1;}
 p.fleet={mothership:1,smallCargo:3,hephaestusForge:1};
 p.mothershipHangars=[{id:'mother_a',fighters:41}];
 Object.assign(p.resources,{deuterium:50000});
 uni.planets.push(b);store.set(origin,clone(p));store.set(dest,clone(b));
 win.UniversumUI.state.currentUniverse=uni;
 return {uni,p,b};
}
(async()=>{
 for(const failure of [null,'after','before']){
  const {uni,p,b}=fixture();const D=p.resources.deuterium;
  inject=failure;
  if(failure==='before'){
   await assert.rejects(MP.jumpOnlineMoon(uni,0,1),/Esito lunare/);
   assert.equal(store.get(origin).resources.deuterium,D);
   assert.equal(store.get(dest).fleet.smallCargo,2);
  } else {
   const result=await MP.jumpOnlineMoon(uni,0,1);
   assert.equal(result.movedCount,5);
   assert.equal(store.get(origin).resources.deuterium,D-10000);
   assert.equal(p.resources.deuterium,D-10000);
   assert.equal(store.get(dest).fleet.smallCargo,5);
   assert.equal(b.fleet.smallCargo,5);
   assert.deepEqual(clone(b.mothershipHangars),[{id:'mother_b',fighters:15},{id:'mother_a',fighters:41}]);
   assert.deepEqual(clone(store.get(dest).mothershipHangars),clone(b.mothershipHangars));
   assert.equal(p.moon.jumpGateCooldownUntil,b.moon.jumpGateCooldownUntil);
   await assert.rejects(MP.jumpOnlineMoon(uni,1,0),/ricarica/);
   assert.equal(store.get(origin).resources.deuterium,D-10000);
  }
 }
 {
   const {uni,p}=fixture(), D=p.resources.deuterium;
   const pair=await Promise.allSettled([MP.jumpOnlineMoon(uni,0,1),MP.jumpOnlineMoon(uni,0,1)]);
   assert.equal(pair.filter(x=>x.status==='fulfilled').length,1);
   assert.equal(store.get(origin).resources.deuterium,D-10000);
   assert.equal(store.get(dest).mothershipHangars.length,2);
 }
 {
   const api=win.__UniversumMPModules,{uni,p}=fixture(),D=p.resources.deuterium;
   p.moon.buildings.sensorPhalanx=1;
   store.set(origin,clone(p));
   const base={status:'outbound',mission:'attack',attackerUid:'u2',defenderUid:'u1',
     arrivalTime:Date.now()+60000,targetCoords:{g:1,s:2,p:2},attackerName:'Visible',
     ships:{espionageProbe:9},cargo:{metal:123}};
   const flights=[base,{...base,attackerName:'Hidden',defenderUid:'u2'},{...base,mission:'transport'},
     {...base,status:'returning'},{...base,targetCoords:{g:1,s:2,p:10}}];
   api.getLiveFleetDocs=()=>flights.map((f,i)=>({id:'spy'+i,data:()=>f}));
   await assert.rejects(MP.scanOnlinePhalanx(uni,0,1,1.5),/Coordinate/);
   assert.equal(store.get(origin).resources.deuterium,D);
   inject='after';
   const request=MP.scanOnlinePhalanx(uni,0,1,2);
   await assert.rejects(MP.scanOnlinePhalanx(uni,0,1,2),/già in corso/);
   const scan=await request;
   assert.deepEqual(clone(scan.movements),[{attackerName:'Visible',targetCoords:{g:1,s:2,p:2},arrivalTime:base.arrivalTime}]);
   assert.equal(store.get(origin).resources.deuterium,D-5000);
   assert.equal(p.resources.deuterium,D-5000);
   api.getLiveFleetDocs=()=>null;
   assert.throws(()=>MP.scanOnlinePhalanx(uni,0,1,2),/sincronizzazione/);
   assert.equal(store.get(origin).resources.deuterium,D-5000);
 }
 console.log('PASS mock transazionale Portale, ricarica, manifesti, replay, guasto precommit e ACK persa; Falange: validazione, privacy, ACK persa e un solo addebito');
})().catch(err=>{console.error(err);process.exitCode=1;});
`;
const m=new Module(__filename,module);m.filename=__filename;m.paths=module.paths;
m._compile(harness+scenarios,__filename);
