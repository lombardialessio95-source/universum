'use strict';
// B-COL-01: giochi reali su fixture in memoria. Per SDK/Rules usare smoke_mbatch_col_emulator.js.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const game=require('./helpers/game');
const source=path.join(__dirname,'test_fase3_online.js');
const model=new Module(source,module);
model.filename=source;model.paths=module.paths;
model._compile(fs.readFileSync(source,'utf8').split('\n(async()=>{')[0]
  .replace('await fn(tx);','const result=await fn(tx);')
  .replace('writes.forEach((w) => w());\n      return;','writes.forEach((w) => w());\n      return result;')+
  '\nmodule.exports={setup,store,bump,clone,docRef,win,MP,t,db};',source);
const {setup,store,bump,clone,docRef,win,MP,t,db}=model.exports;
win.UniversumOccupation=game.win.UniversumOccupation;win.UniversumRaiders=game.win.UniversumRaiders;
const start=1_800_000_000_000,arrive=start+3_600_000,back=arrive+3_600_000;
const origin={g:1,s:1,p:2},dest={g:1,s:3,p:2},home=t+'/planets/1_1_2',target=t+'/planets/1_3_2';
const cargo={metal:30,crystal:20,deuterium:10},zero={metal:0,crystal:0,deuterium:0};
const colonyCargo={metal:1030,crystal:1020,deuterium:510};
const hangar={id:'mother-colonization',fighters:20};
let clock=start;
function time(at){clock=at;game.setTime(at);}
function fixture(ships,opts={}) {
  return {id:opts.id||'colony',mission:'colonize',status:'outbound',phase:'IN VIAGGIO',resolved:false,
    attackerUid:'u1',attackerName:'Alice',defenderUid:null,originPlanetId:'A',birthBacinoAt:123,
    originCoords:origin,originKey:'1_1_2',targetCoords:dest,targetKey:'1_3_2',
    departureTime:start,arrivalTime:arrive,returnTime:back,ships:clone(ships),fleet:clone(ships),
    cargo:clone(cargo),carrierHangars:ships.mothership?[clone(hangar)]:[]};
}
function offline(ships,{occupied=false,late=false}={}){
  const u=game.uni(1), flt=fixture(ships),p=u.planets[0];u.researches.astrophysics=1;
  p.bacinoSpaziale={status:'active',startedAt:123,invictusActive:0,crepuscolo:{status:'travelling'}};
  u.fleetsInFlight=[flt];
  const G=game.win.__UniversumGalaxyModules;
  const before=G.generateProceduralSlot;
  G.generateProceduralSlot=(u,g,s,p)=>({ownerType:occupied||u.planets.some(x=>x.coords.g===g&&x.coords.s===s&&x.coords.p===p)?'player':'empty',fieldsMax:200});
  const tick=(state,at)=>{time(at);game.G.processFleetsAndBots(state,at);};
  try{
    tick(u,arrive-1);
    assert.equal(u.fleetsInFlight.length,1);assert.equal(u.planets.length,1);
    tick(u,late?back+86_400_000:arrive);
    if(occupied||ships.colonyShip>1||ships.mothership){
      if(!late){
        assert.equal(u.fleetsInFlight.length,1);
        assert.equal(u.fleetsInFlight[0].status,'returning');
        assert.equal(u.fleetsInFlight[0].returnTime,back);
        assert.deepEqual(clone(u.fleetsInFlight[0].cargo),occupied?cargo:zero);
        assert.equal(u.fleetsInFlight[0].fleet.colonyShip,ships.colonyShip-(occupied?0:1));
      }
    } else assert.equal(u.fleetsInFlight.length,0);
    if(occupied)assert.equal(u.planets.length,1);
    else assert.deepEqual(clone(u.planets[1].resources),colonyCargo);
    const reloaded=clone(u);
    tick(reloaded,back+2*86_400_000);
    assert.equal(reloaded.fleetsInFlight.length,0);
    const home=reloaded.planets[0];
    assert.equal(home.fleet.colonyShip||0,ships.colonyShip-(occupied?0:1));
    assert.equal(home.resources.metal,p.resources.metal+(occupied && !late?cargo.metal:0));
    if(ships.mothership){
      assert.deepEqual(home.mothershipHangars,[hangar]);
      assert.equal(home.fleet.mothership,1);
      assert.equal(home.bacinoSpaziale.invictusActive,ships.invictus || 0);
      if(ships.crepuscolo) assert.equal(home.bacinoSpaziale.crepuscolo.status,'active');
    }
    const snapshot=clone(reloaded);
    tick(reloaded,back+3*86_400_000);
    assert.deepEqual(clone(reloaded),snapshot);
  }finally{G.generateProceduralSlot=before;}
}
function online(ships,opts={}) {
  time(start);
  const {uni}=setup(),f=fixture(ships,opts),key=t+'/fleets/'+f.id;
  uni.researches.astrophysics=1;store.get(t+'/players/u1').researches.astrophysics=1;
  const G=win.__UniversumMPModules;
  win.UniversumUI.state.currentUniverse=uni;
  uni.fleetsInFlight=[clone(f)];
  if(!opts.occupied){store.delete(target);bump(target);}
  store.set(key,clone(f));bump(key);
  async function docs() { return [await docRef(key).get()]; }
  async function tick(at,stale) {
    time(at);const snapshots=stale||await docs();G.getLiveFleetDocs=()=>snapshots;
    return MP.resolveArrivedOnlineFleets('F3',1);
  }
  return {f,key,uni,docs,tick};
}
const reports=()=>[...store.values()].filter(x=>x.type==='colonize'&&x.title.startsWith('Nuova Colonia Fondata'));
async function main(){
  if(!process.argv.includes('--online-only')) {
    offline({colonyShip:1});
    offline({colonyShip:2,mothership:1,invictus:1,crepuscolo:1},{late:true});
    offline({colonyShip:1},{occupied:true});
    console.log('PASS Offline: flotta sola terminale, assenza con scorta/hangar, fallimento e rilettura');
  }
  const previousDate=Date.now;Date.now=()=>clock;
  try {
    let c=online({colonyShip:1});
    await c.tick(arrive-1);
    assert.equal(store.has(target),false);
    assert.equal(store.get(c.key).status,'outbound');
    const stale=await c.docs();
    await c.tick(arrive,stale);
    assert.equal(store.get(c.key).status,'completed');assert.equal(store.get(c.key).resolved,true);
    assert.equal(store.get(c.key).ships.colonyShip,0);assert.equal(store.get(c.key).fleet.colonyShip,0);
    assert.deepEqual(store.get(c.key).cargo,zero);
    assert.deepEqual(store.get(target).resources,colonyCargo);
    assert.equal(c.uni.fleetsInFlight.length,0);
    const terminal=clone([...store]);
    await c.tick(back+86_400_000,stale);await c.tick(back+86_400_001);
    assert.deepEqual(clone([...store]),terminal);
    assert.equal(reports().length,1);
    console.log('PASS Online mock: timer, completamento immediato, stato locale e replay snapshot');
    c=online({colonyShip:2,mothership:1,invictus:1,crepuscolo:1});
    const convoy=await c.docs();
    const real=db.runTransaction;
    let lost=false;
    db.runTransaction=async function(fn){await real.call(this,fn);if(!lost){lost=true;throw Error('ACK simulato perso dopo commit');}};
    try{await c.tick(back+86_400_000,convoy);}finally{db.runTransaction=real;}
    assert.equal(store.get(c.key).status,'returning');
    assert.equal(store.get(c.key).returnTime,back);
    assert.equal(store.get(c.key).ships.colonyShip,1);
    assert.deepEqual(store.get(c.key).carrierHangars,[hangar]);
    assert.deepEqual(store.get(target).resources,colonyCargo);
    assert.deepEqual(store.get(c.key).cargo,zero);
    await c.tick(back+86_400_001);
    assert.equal(store.get(c.key).status,'completed');
    const inbox=store.get(home)?.inbox;
    assert.deepEqual(inbox.fleet,{colonyShip:1,mothership:1});
    assert.deepEqual(inbox.hangarReturns[c.f.id],[hangar]);
    assert.deepEqual(inbox.dockReturns[c.f.id].ships,{invictus:1,crepuscolo:1});
    assert.deepEqual(inbox.dockReturns[c.f.id].birthBacinoAt,123);
    assert.equal(inbox.resources,undefined);
    assert.equal(reports().length,1);
    const convoyTerminal=clone([...store]);
    await c.tick(back+86_400_002,convoy);
    assert.deepEqual(clone([...store]),convoyTerminal);
    console.log('PASS Online mock: due Colonizzatrici, nave madre, hangar e Bacino; ACK perso, ritorno all’ETA originaria');
    c=online({colonyShip:1},{occupied:true});
    const before=clone(store.get(target));
    await c.tick(back+86_400_000);
    assert.equal(store.get(c.key).status,'completed');
    assert.equal(store.get(c.key).returnTime,back);
    assert.deepEqual(store.get(target),before);
    assert.equal(store.get(home).inbox.fleet.colonyShip,1);
    assert.deepEqual(store.get(home).inbox.resources,cargo);
    assert.equal(reports().length,0);
    const failed=clone([...store]);
    await c.tick(back+86_400_001);
    assert.deepEqual(clone([...store]),failed);
    console.log('PASS Online mock: bersaglio occupato, una sola restituzione di nave e carico');
    c=online({colonyShip:1});
    const note=win.__UniversumMPModules._mpNotifyError;
    const run=db.runTransaction;
    const handled=[];
    const concurrentDenial=Object.assign(Error('Concorrenza simulata nel commit'),{code:'permission-denied'});
    win.__UniversumMPModules._mpNotifyError=(context,err)=>handled.push([context,err]);
    try{
      db.runTransaction=async ()=>{throw concurrentDenial;};
      await c.tick(arrive);
      assert.equal(handled.length,1);
      assert.equal(store.get(c.key).status,'outbound');
      assert.equal(store.has(target),false);
      db.runTransaction=async function(fn){await run.call(this,fn);throw concurrentDenial;};
      await c.tick(arrive+1);
      assert.equal(handled.length,1);
      assert.equal(store.get(c.key).status,'completed');
      assert.deepEqual(store.get(target).resources,colonyCargo);
      assert.equal(reports().length,1);
    }finally{
      db.runTransaction=run;
      win.__UniversumMPModules._mpNotifyError=note;
    }
    console.log('PASS Online mock: permesso negato non mascherato, salvo esito canonico confermato');
  }finally{Date.now=previousDate;}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
