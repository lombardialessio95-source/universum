'use strict';

const path = require('node:path');
const {randomUUID, webcrypto} = require('node:crypto');
const {E, win, sb, uni, plain, assert, test, setTime} =
  require(path.join(process.env.UNIVERSUM_ROOT || path.resolve(__dirname,'..'),'tests/helpers/game'));
const H = win.UniversumHangars;
const advance = win.__UniversumEngineModules.advanceQueuesAtTimestamp;
sb.crypto = {randomUUID};
function world() {
  setTime(1_800_000_000_000);
  const u = uni(2);
  Object.assign(u.researches,{astrophysics:8,hyperspaceDrive:6,computerTech:12});
  for (const p of u.planets) {
    p.buildings.naniteFactory = 20;
    p.fleet.lightFighter = 12;
    p.mothershipHangars = [];
  }
  return u;
}
function build(u,count=1,index=0) {
  E.buildUnits(u,index,'mothership',count);
  return u.planets[index].shipyardQueue.at(-1);
}

test('controesempio H-SYNC: Madre in volo con 12 caccia, nuova nascita e rientro distinti',()=>{
  const u=world(),p=u.planets[0];
  p.fleet.mothership=1;
  const [original]=H.normalizePlanet(p);
  H.changeLoad(p,original.id,12);
  const inFlight=H.take(p,[{id:original.id,fighters:12}]);
  p.fleet.mothership--;
  u.fleetsInFlight=[{id:'original',carrierHangars:inFlight}];
  const birth=build(u);
  advance(u,birth.endTime);
  const [born]=H.normalizePlanet(p);
  assert.notEqual(born.id,original.id);
  assert.equal(p.fleet.mothership,1);
  assert.equal(born.fighters,0);
  p.fleet.mothership++;
  H.restore(p,inFlight);
  assert.deepEqual(plain(p.mothershipHangars),[{id:born.id,fighters:0},{id:original.id,fighters:12}]);
});

test('lotto aggregato, completamenti singoli e salvataggio intermedio sono identici',()=>{
  const u=world(),p=u.planets[0];
  const lot=build(u,4);
  const step=lot.unitDurationSec*1000;
  const first=lot.nextUnitEndTime;
  const end=lot.endTime;
  const snapshot=plain(u);
  advance(u,end);
  [first,first+step].forEach(t=>advance(snapshot,t));
  assert.equal(snapshot.planets[0].shipyardQueue[0].remaining,2);
  const reloaded=plain(snapshot);
  advance(reloaded,end);
  assert.deepEqual(plain(reloaded.planets[0].mothershipHangars),plain(p.mothershipHangars));
  assert.deepEqual(plain(p.mothershipHangars.map(h=>h.id)),[0,1,2,3].map(i=>lot.workId+'_'+i));
  assert.match(lot.workId,/^mh4_[a-f0-9-]{36}$/);
  assert(H.verifyManifest(p.mothershipHangars).every(h=>/^[\w-]{1,128}$/.test(h.id)));
});

test('lotti distinti con stessa scadenza, turbo, cancellazione e copia offline',()=>{
  const u=world(),a=u.planets[0],b=u.planets[1];
  const first=build(u,2),other=build(u,2,1);
  assert.equal(first.endTime,other.endTime);
  assert.notEqual(first.workId,other.workId);
  const cancelAt=first.nextUnitEndTime;
  advance(u,cancelAt);
  const firstShip=a.mothershipHangars[0].id;
  win.UniversumUI.changeWorkOrder(u,a,first.workId,'cancel',cancelAt);
  const oldEta=other.nextUnitEndTime;
  E.activateTurbo(u);
  const next=build(u);
  assert.notEqual(next.workId,first.workId);
  assert.equal(other.nextUnitEndTime,oldEta);
  const branched=plain(u);
  branched.id='offline-copy';
  advance(u,next.endTime);
  advance(branched,next.endTime);
  assert.deepEqual(plain(a.mothershipHangars),plain(branched.planets[0].mothershipHangars));
  assert.equal(a.mothershipHangars[0].id,firstShip);
  assert.notEqual(build(u).workId,build(branched).workId);
  assert(b.shipyardQueue.length || b.fleet.mothership>0);
});

test('creative immediato e completamento manuale conservano seriali e caccia',()=>{
  const u=world(),p=u.planets[0];
  const lot=build(u,2);
  advance(u,lot.nextUnitEndTime);
  const saved=p.mothershipHangars[0].id;
  H.changeLoad(p,saved,12);
  u.creativeMode=true;
  E.applyCreativeCheat(u,0,'finish-queues');
  E.buildUnits(u,0,'mothership',3);
  assert.equal(p.fleet.mothership,5);
  assert.equal(p.shipyardQueue.length,0);
  assert.deepEqual(plain(p.mothershipHangars[0]),{id:saved,fighters:12});
  assert.equal(p.mothershipHangars[1].id,lot.workId+'_1');
  assert.equal(new Set(p.mothershipHangars.map(h=>h.id)).size,5);
  assert.equal(p.fleet.lightFighter,0);
});

test('fallback CSPRNG, sorgente assente e collisione nota rifiutati prima di addebitare',()=>{
  try {
    let calls=0;
    sb.crypto={getRandomValues:b=>{calls++;return webcrypto.getRandomValues(b);}};
    const u=world(),p=u.planets[0];
    const good=build(u);
    assert.equal(calls,1);
    assert.match(good.workId,/^mh4_\w{8}-\w{4}-4\w{3}-[89ab]\w{3}-\w{12}$/);
    let snap=plain(u);
    sb.crypto={};
    assert.throws(()=>build(u),/Generatore sicuro/);
    assert.deepEqual(plain(u),snap);
    sb.crypto={randomUUID:()=>good.workId.slice(4)};
    assert.throws(()=>build(u,1,1),/Token Nave Madre già presente/);
    const economy = p => [p.resources,p.shipyardQueue,p.fleet,p.mothershipHangars];
    assert.deepEqual(u.planets.map(p=>plain(economy(p))),snap.planets.map(economy));
    advance(u,good.endTime);
    const flight=H.take(p,p.mothershipHangars);
    p.fleet.mothership--;
    u.fleetsInFlight.push({carrierHangars:flight});
    snap=plain(u);
    assert.throws(()=>build(u),/Token Nave Madre già presente/);
    assert.deepEqual(plain(u),snap);
  } finally {sb.crypto={randomUUID};}
});

test('vecchio manifesto valido invariato, perdita e trasferimento mantengono le identità',()=>{
  const u=world(),p=u.planets[0],target=u.planets[1];
  p.fleet.mothership=1;
  p.mothershipHangars=[{id:'old-valid',fighters:12}];
  const lot=build(u,2);
  advance(u,lot.endTime);
  const [old,newA,newB]=p.mothershipHangars;
  assert.equal(old.id,'old-valid');
  assert.equal(old.fighters,12);
  p.fleet.mothership--;
  H.applyInbox(p,{hangarLosses:{battle:[newA.id]}},3);
  const sent=H.take(p,[newB]);
  p.fleet.mothership--;
  target.fleet.mothership=1;
  H.restore(target,sent);
  assert.deepEqual(plain(p.mothershipHangars),[{id:old.id,fighters:12}]);
  assert.deepEqual(plain(target.mothershipHangars),[{id:newB.id,fighters:0}]);
});

test('la nascita nuova lascia intatte lacune legacy e blocca un ordinale duplicato prima dello stock',()=>{
  const u=world(),p=u.planets[0];
  p.fleet.mothership=1;
  p.inbox={hangarReturns:{other:[{id:'legacy-return',fighters:12}]}};
  const lot=build(u,2);
  advance(u,lot.nextUnitEndTime);
  assert.equal(p.fleet.mothership,2);
  assert.deepEqual(plain(p.mothershipHangars),[{id:lot.workId+'_0',fighters:0}]);
  assert.equal(p.inbox.hangarReturns.other[0].fighters,12);
  lot.remaining=2;
  const before=plain(p);
  assert.throws(()=>advance(u,lot.nextUnitEndTime),/Identità Nave Madre già presente/);
  assert.deepEqual(plain(p),before);
});

test('lotto legacy privo di workId e manifesto già valido restano sul percorso precedente',()=>{
  const u=world(),p=u.planets[0];
  p.fleet.mothership=1;
  p.mothershipHangars=[{id:'legacy-existing',fighters:8}];
  p.shipyardQueue.push({id:'mothership',remaining:1,nextUnitEndTime:1800000001000,unitDurationSec:1});
  advance(u,1800000001000);
  assert.equal(p.fleet.mothership,2);
  assert.deepEqual(plain(p.mothershipHangars),[{id:'legacy-existing',fighters:8}]);
});


test('annullamento di un lotto online in attesa respinto fino a conferma',()=>{
  const u=world(),p=u.planets[0];
  u.serviceRevision=1;
  const lot=build(u,2);
  assert.throws(()=>win.UniversumUI.changeWorkOrder(u,p,lot.workId,'cancel',lot.nextUnitEndTime),/Attendi la conferma/);
  assert.equal(p.shipyardQueue[0],lot);
  assert.equal(p.fleet.mothership,undefined);
  H.confirmBirth(p,[lot]);
  win.UniversumUI.changeWorkOrder(u,p,lot.workId,'cancel',lot.nextUnitEndTime);
  assert.equal(p.shipyardQueue.length,0);
  assert.equal(p.fleet.mothership,1);
  assert.deepEqual(plain(p.mothershipHangars),[{id:lot.workId+'_0',fighters:0}]);
});

test('R01: lotto legacy senza token e lotto nuovo scadono in ordine senza spostare le ETA',()=>{
  const u=world(),p=u.planets[0];
  u.serviceRevision=1;
  p.fleet.mothership=1;
  p.mothershipHangars=[{id:'storico',fighters:12}];
  const legacyDue=1800000001000;
  p.shipyardQueue.push({id:'mothership',remaining:1,total:1,unitDurationSec:1,nextUnitEndTime:legacyDue,endTime:legacyDue});
  const lot=build(u,2), following=build(u);
  const deadlines=[lot.nextUnitEndTime,lot.endTime,following.nextUnitEndTime,following.endTime];
  advance(u,following.endTime);
  assert.equal(p.fleet.mothership,2);
  assert.deepEqual([lot.nextUnitEndTime,lot.endTime,following.nextUnitEndTime,following.endTime],deadlines);
  assert.equal(lot.remaining,2);
  assert.equal(following.remaining,1);
  H.confirmBirth(p,H.snapshotBirthQueue(p).lots);
  advance(u,following.endTime);
  assert.equal(p.fleet.mothership,5);
  assert.equal(p.shipyardQueue.length,0);
  assert.deepEqual(plain(p.mothershipHangars),[{id:'storico',fighters:12},
    {id:lot.workId+'_0',fighters:0},{id:lot.workId+'_1',fighters:0},{id:following.workId+'_0',fighters:0}]);
});

test('R01: prefisso riservato malformato, ID ricevuto non valido, ordinale e stock ai limiti',()=>{
  const u=world(),p=u.planets[0],max=Number.MAX_SAFE_INTEGER;
  const lot=build(u);
  const correct=lot.workId;
  lot.workId='mh4_uuid-non-valido';
  const resources=plain(p.resources), due=lot.nextUnitEndTime;
  assert.throws(()=>advance(u,due),/identità valida/);
  assert.equal(p.fleet.mothership,undefined);
  assert.equal(lot.remaining,1);
  assert.deepEqual(plain(p.resources),resources);
  assert.throws(()=>H.verifyManifest([{id:correct+'_0/errore',fighters:12}]),/Manifesto/);
  assert.deepEqual(plain(H.verifyManifest([{id:'mh4_legacy_mother_0',fighters:12}])),
    [{id:'mh4_legacy_mother_0',fighters:12}]);
  lot.workId=correct;
  lot.total=max;
  advance(u,due);
  assert.equal(p.mothershipHangars[0].id,correct+'_'+(max-1).toString(36));
  const tooBig={...lot,remaining:1,total:max+1};
  assert.throws(()=>H.appendBornMothers(p,tooBig,1),/identità valida/);
  p.fleet.mothership=max;
  assert.throws(()=>H.appendBornMothers(p,{...lot,total:1,remaining:1},1),/identità valida/);
});

test('R01: una ricevuta con manifesto moderno conserva ID e caccia, un duplicato viene rifiutato',()=>{
  const u=world(),p=u.planets[0],lot=build(u);
  advance(u,lot.endTime);
  const id=p.mothershipHangars[0].id;
  const other=u.planets[1];
  other.fleet.mothership=1;
  H.applyInbox(other,{hangarReturns:{volo:[{id,fighters:12}]}},0);
  assert.deepEqual(plain(other.mothershipHangars),[{id,fighters:12}]);
  other.fleet.mothership=2;
  assert.throws(()=>H.applyInbox(other,{hangarReturns:{doppio:[{id,fighters:12}]}},1),/duplicato/);
  assert.deepEqual(plain(other.mothershipHangars),[{id,fighters:12}]);
});
