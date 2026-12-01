'use strict';
// Actual offline launch paths and the existing in-memory online transaction fixture.
// This is not a Firebase SDK/Rules test.
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),Module=require('module');
const {G,D,win,uni,plain,setTime,now}=require('./helpers/game');
const S=win.UniversumSiege,C=win.UniversumMissionsCore,epoch=now();
const enemy={g:1,s:3,p:3},own={g:1,s:2,p:2},empty={g:1,s:1,p:3};
const manifest=[{id:'empty',fighters:0},{id:'one',fighters:1},{id:'full',fighters:50}];
const makeFleet=()=>Object.fromEntries(Object.keys(D.SHIPS).filter(k=>!['invictus','crepuscolo'].includes(k)).map(k=>[k,k==='mothership'?3:win.UniversumServices.ids.includes(k)?1:12]));
function fixture(){const u=uni(2),p=u.planets[0];u.speed=5;u.activeSieges=[];u.incomingSieges=[];Object.assign(u.researches,{computerTech:10,hyperspaceDrive:4});p.fleet=makeFleet();p.mothershipHangars=plain(manifest);p.bacinoSpaziale={status:'active',startedAt:123,invictusActive:2,invictusConstructions:[],crepuscolo:{status:'active'}};return u;}
const otherClasses=Object.keys(D.SHIPS).filter(id=>id!=='mothership'&&id!=='solarSatellite'&&!/suprema/i.test(id));
const bad=[
 {name:'Madre + caccia libero',ships:{mothership:1,lightFighter:1}},
 ...otherClasses.filter(id=>id!=='lightFighter').map(id=>({name:'Madre + '+id,ships:{mothership:1,[id]:1}})),
 ...otherClasses.map(id=>({name:'senza Madre: '+id,ships:{[id]:1}})),
 {name:'flotta vuota',ships:{}},{name:'solo satellite immobile',ships:{solarSatellite:1}},
 {name:'Madre oltre stock',ships:{mothership:4}},
 {name:'hangar vuoto esplicito',ids:['empty']},{name:'hangar inesistente',ids:['nope']},
 {name:'lista vuota',ids:[]},{name:'lista non array',ids:'one'},
 {name:'conteggio manifesto diverso',ships:{mothership:2},ids:['one']},
 {name:'ID duplicati nella scelta',ships:{mothership:2},ids:['full','full']},
 {name:'scelta automatica non abbastanza cariche',ships:{mothership:3},ids:null},
 {name:'scelta automatica nessuna carica',ids:null,hangars:[{id:'empty',fighters:0},{id:'one',fighters:0},{id:'full',fighters:0}]},
 {name:'hangar negativo',hangars:[{id:'one',fighters:-1}]},
 {name:'hangar oltre 50',hangars:[{id:'one',fighters:51}]},
 {name:'hangar frazionario',hangars:[{id:'one',fighters:1.5}]},
 {name:'ID hangar non valido',hangars:[{id:'one!',fighters:1}]},
 {name:'ID hangar duplicato',hangars:[{id:'one',fighters:1},{id:'one',fighters:50}]},
 {name:'più hangar che vettori',hangars:[...manifest,{id:'extra',fighters:1}]},
 {name:'colonia propria',target:'own'},{name:'slot vuoto',target:'empty'},
 {name:'pianeta distrutto',target:'destroyed'},
 {name:'origine stessa',target:'origin'},
 {name:'deuterio insufficiente',lowD:true}
];
const good=[{name:'minimo 1',ids:['one'],n:1},{name:'massimo 50',ids:['full'],n:1},
 {name:'automatico salta vuoto',ids:null,n:1},{name:'due manifesti espliciti in ordine inverso',ids:['full','one'],n:2},
 {name:'due manifesti automatici',ids:null,n:2},{name:'satellite immobile ignorato',ids:['one'],n:1,satellite:true}];
function selectBad(u,c){const p=u.planets[0];if(c.hangars)p.mothershipHangars=plain(c.hangars);if(c.lowD)p.resources.deuterium=0;if(c.target==='destroyed')u.galaxyDeltas['1:3:3']={destroyed:true};return c.target==='own'?own:c.target==='empty'?empty:c.target==='origin'?p.coords:enemy;}
const dispatch=(mode,u,t,f,c,o)=>mode==='enhanced'?S.launchEnhancedFleet(u,0,t,'incursion',f,c,o):G.launchFleet(u,0,t,'incursion',f,c,o);
let negatives=0,positives=0,legacy=0,legacyValid=0,cycles=0;
assert.equal(G.generateProceduralSlot(fixture(),1,3,3).ownerType,'bot');assert.equal(G.generateProceduralSlot(fixture(),1,2,2).ownerType,'player');assert.equal(G.generateProceduralSlot(fixture(),1,1,3).ownerType,'none');
for(const mode of ['enhanced','direct'])for(const c of bad){const u=fixture(),t=selectBad(u,c),f=c.ships||{mothership:1};const before=plain(u);assert.throws(()=>dispatch(mode,u,t,f,{}, {carrierIds:c.ids===undefined?['one']:c.ids,fuelPercent:50}),undefined,mode+' '+c.name);assert.deepEqual(plain(u),before,mode+' rejected state '+c.name);negatives++;}
// Legacy unnormalized manifests: only enhanced is being changed. A denial must not
// install synthesized empty hangars, canonicalize values, or change any other field.
for(const h of [undefined,[],[{id:'one',fighters:1}],[{id:'one',fighters:'1'}]])for(const reason of ['composition','target','resource','empty']){
 const u=fixture(),p=u.planets[0];if(h===undefined)delete p.mothershipHangars;else p.mothershipHangars=plain(h);
 if(reason==='resource')p.resources.deuterium=0;const before=plain(u);
 assert.throws(()=>dispatch('enhanced',u,reason==='target'?empty:enemy,reason==='composition'?{mothership:1,lightFighter:1}:{mothership:1},{},{carrierIds:reason==='empty'?['empty']:null}));assert.deepEqual(plain(u),before);legacy++;
}
{const u=fixture(),before=plain(u);assert.throws(()=>dispatch('enhanced',u,enemy,{mothership:1},{},{originType:'galattica',carrierIds:['one']}),/solo da un pianeta/);assert.deepEqual(plain(u),before);legacy++;}
// Loaded legacy entries must still be usable; only a successful dispatch installs
// the existing normalizer's empty entries for the remaining carriers.
for(const ids of [null,['one']]){
 const u=fixture(),p=u.planets[0];p.mothershipHangars=[{id:'one',fighters:1}];const before=plain(p);const f=dispatch('enhanced',u,enemy,{mothership:1},{},{carrierIds:ids,fuelPercent:50});
 assert.deepEqual(plain(f.carrierHangars),[{id:'one',fighters:1}]);assert.equal(p.mothershipHangars.length,2);assert(p.mothershipHangars.every(h=>h.fighters===0));assert.equal(new Set(p.mothershipHangars.map(h=>h.id)).size,2);assert.deepEqual(plain(p.fleet),{...before.fleet,mothership:2});legacyValid++;
}
{const u=fixture();u.creativeMode=true;const before=plain(u);assert.throws(()=>dispatch('enhanced',u,enemy,{mothership:1,lightFighter:1},{},{carrierIds:['one']}),/solo Navi Madre/);assert.deepEqual(plain(u),before);legacy++;}
for(const creative of [false,true])for(const mode of ['enhanced','direct'])for(const c of good)for(const pct of [10,37.5,50,100]){
 const u=fixture(),p=u.planets[0];u.creativeMode=creative;const f={mothership:c.n,...(c.satellite?{solarSatellite:1}:{})},clean={mothership:c.n};const d=G.calculateDistance(p.coords,enemy),b=plain(p),cargo={metal:13,crystal:17,deuterium:19};const q=mode==='enhanced'?C.getAdjustedFlightStats(u,clean,d,pct,0,'incursion'):G.getFleetSpeedAndFuel(u,clean,d,pct,{planetaryMission:'incursion'});assert(!q.ordinary);
 const flight=dispatch(mode,u,enemy,f,cargo,{carrierIds:c.ids,fuelPercent:pct});const ids=c.ids||['one','full'].slice(0,c.n);
 assert.deepEqual(plain(flight.ships),clean);assert.deepEqual(plain(flight.carrierHangars),ids.map(id=>manifest.find(h=>h.id===id)));assert.deepEqual(plain(p.mothershipHangars),manifest.filter(h=>!ids.includes(h.id)));assert.deepEqual(plain(p.fleet),{...b.fleet,mothership:3-c.n});assert.deepEqual(plain(p.bacinoSpaziale),b.bacinoSpaziale);assert.equal(flight.arrivalTime-flight.departureTime,q.durationSec*1000);assert.equal(flight.returnTime-flight.arrivalTime,q.durationSec*1000);assert.deepEqual(plain(flight.cargo),cargo);
 for(const k of Object.keys(cargo))assert.equal(p.resources[k],b.resources[k]-(creative?0:cargo[k]+(k==='deuterium'?q.fuelCost:0)));assert.equal(u.fleetsInFlight.length,1);positives++;
}
// Run existing resolver, including its legacy ships/fleet alias hydration, on a
// genuine procedural BOT made undefended by an existing galaxy delta fixture.
for(const mode of ['enhanced','direct'])for(const n of [1,2]){
 const u=fixture(),p=u.planets[0],b=plain(p),ids=n===1?['full']:['one','full'];u.galaxyDeltas['1:3:3']={fleetOverride:{},defensesOverride:{},resourcesOverride:{metal:100000,crystal:100000,deuterium:100000}};
 const f=dispatch(mode,u,enemy,{mothership:n},{},{carrierIds:ids,fuelPercent:50});const charged=b.resources.deuterium-p.resources.deuterium;const saved=plain(u);setTime(f.arrivalTime);G.processFleetsAndBots(saved);const returning=saved.fleetsInFlight[0];assert.equal(returning.status,'returning');assert.equal(returning.returnTime,f.returnTime);assert.deepEqual(plain(returning.carrierHangars),manifest.filter(h=>ids.includes(h.id)));const loot=plain(returning.cargo);setTime(f.returnTime);G.processFleetsAndBots(saved);assert.equal(saved.fleetsInFlight.length,0);assert.deepEqual(plain(saved.planets[0].fleet),b.fleet);assert.deepEqual(plain(saved.planets[0].mothershipHangars).sort((a,b)=>a.id.localeCompare(b.id)),manifest.slice().sort((a,b)=>a.id.localeCompare(b.id)));for(const k of ['metal','crystal','deuterium'])assert.equal(saved.planets[0].resources[k],b.resources[k]+loot[k]-(k==='deuterium'?charged:0));const after=plain(saved);G.processFleetsAndBots(saved);assert.deepEqual(plain(saved.planets[0]),after.planets[0]);setTime(epoch);cycles++;
}
console.log('I01C offline denials',negatives,'valid',positives,'legacy/creative atomic denials',legacy,'legacy valid',legacyValid,'cycles',cycles);
// Reuse existing fake Firestore implementation and production online client.
const filename=path.join(__dirname,'test_fase3_online.js');let source=fs.readFileSync(filename,'utf8');const marker='(async()=>{\n const {uni,p}=setup();';assert(source.includes(marker));source=source.slice(0,source.indexOf(marker));source+=`\n(async()=>{
 const bad=${JSON.stringify(bad)},good=${JSON.stringify(good)},manifest=${JSON.stringify(manifest)},stock=${JSON.stringify(makeFleet())},O=t+'/planets/1_1_2',P=t+'/players/u1',target={g:1,s:3,p:2},dest=t+'/planets/1_3_2';let reject=0,valid=0;
 function fixture(){persistentRequests.clear();const {uni,p}=setup();uni.speed=5;p.fleet=clone(stock);p.mothershipHangars=clone(manifest);p.bacinoSpaziale={status:'active',startedAt:123,invictusActive:2,invictusConstructions:[],crepuscolo:{status:'active'}};store.set(O,clone(p));win.UniversumUI.state.currentUniverse=uni;return {uni,p};}
 for(const c of bad){const {uni,p}=fixture();if(c.hangars)p.mothershipHangars=clone(c.hangars);if(c.lowD)p.resources.deuterium=0;store.set(O,clone(p));let coords=target;if(c.target==='origin')coords=p.coords;if(c.target==='own')store.get(dest).ownerUid='u1';if(c.target==='empty'||c.target==='destroyed')store.delete(dest);
  const before=clone([...store]),local=clone(uni),ver=clone([...versions]);await assert.rejects(()=>MP.launchOnlineFleet(uni,0,coords,'incursion',c.ships||{mothership:1},{},{carrierIds:c.ids===undefined?['one']:c.ids,fuelPercent:50}),undefined,c.name);assert.deepStrictEqual([...store],before,c.name);assert.deepStrictEqual([...versions],ver);assert.deepStrictEqual(clone(uni),local);assert.equal(persistentRequests.size,0);reject++;
 }
 {const {uni,p}=fixture();const targetDoc=store.get(dest);targetDoc.ownerUid=null;targetDoc.isNpc=false;const before=clone([...store]),local=clone(uni),ver=clone([...versions]);await assert.rejects(()=>MP.launchOnlineFleet(uni,0,target,'incursion',{mothership:1},{},{carrierIds:['one']}),/pianeta nemico/);assert.deepStrictEqual([...store],before);assert.deepStrictEqual([...versions],ver);assert.deepStrictEqual(clone(uni),local);assert.equal(persistentRequests.size,0);reject++;}
 for(const targetKind of ['enemy','npc'])for(const c of good)for(const pct of [10,37.5,50,100]){const {uni,p}=fixture();if(targetKind==='npc'){const npc=store.get(dest);npc.ownerUid=null;npc.isNpc=true;}const before=clone(p),fleet={mothership:c.n,...(c.satellite?{solarSatellite:1}:{})},clean={mothership:c.n},cargo={metal:13,crystal:17,deuterium:19},q=game.G.getFleetSpeedAndFuel(uni,clean,game.G.calculateDistance(p.coords,target),pct,{planetaryMission:'incursion'});const out=await MP.launchOnlineFleet(uni,0,target,'incursion',fleet,cargo,{carrierIds:c.ids,fuelPercent:pct});const saved=store.get(t+'/fleets/'+out.id),home=store.get(O),ids=c.ids||['one','full'].slice(0,c.n);
 assert.deepStrictEqual(saved.ships,clean);assert.deepStrictEqual(saved.carrierHangars,ids.map(id=>manifest.find(h=>h.id===id)));assert.deepStrictEqual(home.mothershipHangars,manifest.filter(h=>!ids.includes(h.id)));assert.deepStrictEqual(home.fleet,{...before.fleet,mothership:3-c.n});assert.deepStrictEqual(home.bacinoSpaziale,before.bacinoSpaziale);assert.deepStrictEqual(saved.cargo,cargo);assert.equal(saved.arrivalTime-saved.departureTime,q.durationSec*1000);assert.equal(saved.returnTime-saved.arrivalTime,q.durationSec*1000);for(const k of Object.keys(cargo))assert.equal(home.resources[k],before.resources[k]-cargo[k]-(k==='deuterium'?q.fuelCost:0));assert.equal(store.get(P).serviceRevision,1);assert.equal([...store.keys()].filter(k=>k.startsWith(t+'/fleets/')).length,1);assert.equal([...store.keys()].filter(k=>k.startsWith(t+'/ordinaryDispatchOps/')).length,0);assert.equal(store.get(P).ordinaryDispatchReceipt,undefined);assert.equal(persistentRequests.size,0);valid++;
 }
 console.log('I01C online MOCK denials',reject,'valid',valid);
})().catch(e=>{console.error(e.stack);process.exit(1)});`;
const mod=new Module(filename,module);mod.filename=filename;mod.paths=Module._nodeModulePaths(path.dirname(filename));mod._compile(source,filename);
