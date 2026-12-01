// Test della logica Fase 5 con un Firestore finto in memoria.
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

// ---------- Firestore finto ----------
const store = new Map();
const versions = new Map();
const bump = (path) => versions.set(path, (versions.get(path) || 0) + 1);
const clone = (o) => JSON.parse(JSON.stringify(o));
const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v) && !v.__op;
const FV = { increment: (n) => ({ __op: 'inc', n }), delete: () => ({ __op: 'del' }), serverTimestamp: () => clock };

function mergeDeep(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (v && v.__op === 'del') delete target[k];
    else if (v && v.__op === 'inc') target[k] = (Number(target[k]) || 0) + v.n;
    else if (isPlain(v)) {
      if (!isPlain(target[k])) target[k] = {};
      mergeDeep(target[k], v);
    } else target[k] = clone(v);
  }
}
function applyUpdate(doc, upd) {
  for (const [key, v] of Object.entries(upd)) {
    const parts = key.split('.');
    let cur = doc;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!isPlain(cur[parts[i]])) cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    const last = parts[parts.length - 1];
    if (v && v.__op === 'del') delete cur[last];
    else if (v && v.__op === 'inc') cur[last] = (Number(cur[last]) || 0) + v.n;
    else cur[last] = clone(v);
  }
}
const getPath = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);

function docRef(path) {
  const id = path.split('/').pop();
  const ref = {
    path, id,
    async get() {
      const exists = store.has(path);
      return { exists, id, ref, metadata:{fromCache:false,hasPendingWrites:false}, data: () => (exists ? clone(store.get(path)) : undefined) };
    },
    async update(upd) { const d = store.get(path); if (!d) throw new Error('no doc'); applyUpdate(d, upd); bump(path); },
    async set(data,opts) {if(opts?.merge){const d=store.get(path)||{};mergeDeep(d,data);store.set(path,d);}else store.set(path,clone(data));bump(path);},
    onSnapshot(cb){return ()=>{};},
    collection: (n) => colRef(path + '/' + n)
  };
  return ref;
}
function colRef(path) {
  const filters = [];
  let lim = Infinity;
  const q = {
    doc: (id) => docRef(path + '/' + (id || ('auto_' + String(store.size).padStart(6,'0')))),
    add: async (data) => { const ref=docRef(path+'/auto_'+String(store.size).padStart(6,'0'));store.set(ref.path,clone(data));bump(ref.path);return ref; },
    where(f, op, v) { filters.push([f, op, v]); return q; },
    limit(n) { lim = n; return q; },
    orderBy(){return q;},
    onSnapshot(cb){return ()=>{};},
    async get() {
      const docs = [];
      for (const [p, d] of store.entries()) {
        if (!p.startsWith(path + '/') || p.slice(path.length + 1).includes('/')) continue;
        const ok = filters.every(([f, op, v]) => {
          const x = getPath(d, f);
          if (op === '==') return x === v;
          if(op==='in') return v.includes(x);
          if(op==='array-contains') return Array.isArray(x)&&x.includes(v);
          if (op === '!=') return x !== undefined && x !== v;
          return true;
        });
        if (ok) docs.push({ id: p.split('/').pop(), ref: docRef(p), exists: true, metadata:{fromCache:false,hasPendingWrites:false}, data: () => clone(d) });
        if (docs.length >= lim) break;
      }
      return { docs, empty: docs.length === 0, metadata:{fromCache:false,hasPendingWrites:false} };
    }
  };
  return q;
}
const db = {
  collection: (n) => colRef(n),
  async runTransaction(fn) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const writes = [];
      const reads = new Map();
      let wrote = false;
      const tx = {
        get: async (ref) => {
          if (wrote) throw new Error('LETTURA DOPO SCRITTURA nella transazione');
          reads.set(ref.path, versions.get(ref.path) || 0);
          return ref.get();
        },
        set: (ref, data, opts) => { wrote = true; writes.push(() => {
          if (opts && opts.merge) { const d = store.get(ref.path) || {}; mergeDeep(d, data); store.set(ref.path, d); }
          else store.set(ref.path, clone(data));
          bump(ref.path);
        }); },
        update: (ref, upd) => { wrote = true; const serialized=clone(upd); writes.push(() => {
          const d = store.get(ref.path); if (!d) throw new Error('update su documento mancante: ' + ref.path);
          applyUpdate(d, serialized); bump(ref.path);
        }); }
      };
      await fn(tx);
      // Concorrenza ottimistica come Firestore: se un documento letto è cambiato, si ripete la transazione
      let conflict = false;
      for (const [path, v] of reads) if ((versions.get(path) || 0) !== v) conflict = true;
      if (conflict) continue;
      writes.forEach((w) => w());
      return;
    }
    throw new Error('Transazione abortita: troppi conflitti');
  }
};

// ---------- Carica il multiplayer modulare ----------
const path = require('path');
const base = process.env.UNIVERSUM_ROOT || path.resolve(__dirname,'..');
const modulesOnline = ['context.js', 'foundation.js', 'galattiche.js', 'universes.js', 'sync.js', 'fleet-control.js', 'combat-resolver.js', 'sieges.js', 'communications.js', 'bots.js'];

const reconcileCalls = [];
const persistentRequests = new Map();
const win = {
  // Browser storage is part of the AT05 contract; each harness has its own store.
  localStorage: {getItem:k=>persistentRequests.get(k)??null,setItem:(k,v)=>persistentRequests.set(k,String(v)),removeItem:k=>persistentRequests.delete(k)},
  fbAuth: { currentUser: { uid: 'u1', displayName: 'Alice' } },
  fbDB: db,
  UniversumUI: { onOnlineReconciled: (info) => reconcileCalls.push(info), state: {} }
};
let clock=1800000000000; class Clock extends Date {static now(){return clock;}}
const sandbox = { window: win, firebase: { firestore: { FieldValue: FV } }, console, Date:Clock, Math, JSON, Promise, Set, Map, Number, Object, Array, String, Boolean, setTimeout, clearTimeout };
vm.createContext(sandbox);
for (const file of modulesOnline) {
  vm.runInContext(fs.readFileSync(path.join(base, 'modules', 'online', file), 'utf8'), sandbox, {filename:file});
}
vm.runInContext(fs.readFileSync(path.join(base, 'multiplayer.js'), 'utf8'), sandbox, {filename:'multiplayer.js'});
win.__mp = Object.fromEntries(['_effectivePlanetView','_snapshotForDiff','_writePlanetResult','_inboxCredit','_resolveCreditRef','_applyUnitDelta','_hasInbox','calculateLiveResources']
  .map(name => [name, win.__UniversumMPModules[name]]));
const MP = win.UniversumMP;
const I = win.__mp;

const P = (g, s, p) => `online_universes/U/planets/${g}_${s}_${p}`;
let passed = 0;
function ok(name, fn) { return Promise.resolve().then(fn).then(() => { passed++; console.log('  ✓', name); }); }


const game = require(base+'/tests/helpers/game');
game.sb.crypto = {randomUUID: require('node:crypto').randomUUID};
win.UniversumGalaxy=game.G;
win.__UniversumGalaxyModules=game.win.__UniversumGalaxyModules;
win.UniversumData=game.D;
win.UniversumEngine=game.E;
win.UniversumServices=game.win.UniversumServices;
win.UniversumMissionsCore=game.win.UniversumMissionsCore;
win.__UniversumEngineModules=game.win.__UniversumEngineModules;
win.UniversumHangars=game.win.UniversumHangars;
const H=win.UniversumHangars;
const t='online_universes/F3';
const api=win.__UniversumMPModules,UI=win.UniversumUI;
const noop=()=>{}; sandbox.document={addEventListener:noop,getElementById:()=>null,body:{classList:{add:noop,remove:noop}}};win.document=sandbox.document;
win.UniversumDB={renderLobbyList:async()=>{}};
vm.runInContext(fs.readFileSync(path.join(base,'modules/ui/runtime.js'),'utf8'),sandbox,{filename:'runtime.js'});
Object.assign(UI,{_ordinaryEntryGeneration:0,toast:(msg)=>console.log('TOAST',msg),stopChatListeners:noop,updateCommBadges:noop,configureGameShellUI:noop,refreshPlanetSelector:noop,updateTopBarNumbers:noop,switchView:noop,startGameLoop:noop,updateOrdinaryDeparturePanel:noop,refreshOnlineLobbyState:async()=>{},renderCurrentView:noop,_requestReconcileSync:noop});
function time(t){clock=t;game.setTime(t);}

function setup(){
 store.clear();versions.clear();
 const uni=game.uni(1);uni.id='F3';uni.serviceRevision=0;uni.emperor='Alice';uni.researches.computerTech=12;uni.researches.hyperspaceDrive=4;
 const p=uni.planets[0];p.ownerUid='u1';p.ownerName='Alice';p.lastUpdated=Date.now();p.fleet={mothership:2,lightFighter:100};
 H.normalizePlanet(p);
 store.set(t,{speed:1});store.set(t+'/players/u1',{serviceRevision:0,researches:uni.researches});
 store.set(t+'/planets/1_1_2',clone(p));
 const enemy=game.planet('ENEMY');enemy.coords={g:1,s:3,p:2};enemy.ownerUid='u2';enemy.ownerName='Bob';enemy.isNpc=false;
 enemy.fleet={};enemy.defenses={};enemy.resources={metal:100000,crystal:100000,deuterium:100000};enemy.lastUpdated=Date.now();
 store.set(t+'/planets/1_3_2',clone(enemy));store.set(t+'/players/u2',{serviceRevision:0,researches:{}});
 return {uni,p,enemy};
}
const O=t+'/planets/1_1_2',K=t+'/planets/1_2_2',P1=t+'/players/u1',forge='hephaestusForge',oracle='prometheusOracle';
const stock=()=>clone([store.get(O),store.get(K)]),profile=()=>clone(store.get(P1));
function stableProfile(){const {lastSeen,nickname,...p}=profile();return p;}
function view(p){return {fleet:p.fleet,hangars:p.mothershipHangars,resources:p.resources,services:p.services,inbox:p.inbox,queue:p.shipyardQueue};}
function snapshot(){return clone([...store].filter(([k])=>k.startsWith(t+'/planets/')||k.startsWith(t+'/fleets/')));}
function log(label,o){console.log(label,JSON.stringify(o));}
function seed({sent=null,loaded=[0],resident=null,residentOrigin=null,other=0,build=false}={}){
 UI.cleanupMultiplayerListeners();UI.state.currentUniverse=null;UI.state.isMultiplayerMode=false; persistentRequests.clear();time(1800000000000);const {uni,p}=setup();
 uni.speed=5;uni.researchModelVersion=1;uni.specialistBuilt={[forge]:3,[oracle]:2};p.fleet={mothership:loaded.length+other,lightFighter:12,...(sent?{[sent]:1}:{}),...(residentOrigin?{[residentOrigin]:1}:{})};p.resources={metal:1e11,crystal:1e11,deuterium:1e11};p.mothershipHangars=loaded.map((n,i)=>({id:'m'+i,fighters:n})).concat(Array.from({length:other},(_,i)=>({id:'stay'+i,fighters:7})));
 if(build)p.shipyardQueue=[{id:'mothership',remaining:1,nextUnitEndTime:clock+1000,unitDurationSec:1}];
 const dest=game.planet('B');Object.assign(dest,{ownerUid:'u1',ownerName:'Alice',lastUpdated:clock,resources:{metal:1e11,crystal:1e11,deuterium:1e11},fleet:resident?{[resident]:1}:{},mothershipHangars:[]});p.lastUpdated=clock;uni.lastSeen=clock;uni.planets.push(dest);game.win.UniversumServices.settlePlanet(uni,p,clock);game.win.UniversumServices.settlePlanet(uni,dest,clock);
 store.set(t,{name:'R02 demo',speed:5,galaxies:3,systemsPerGalaxy:100});store.set(O,clone(p));store.set(K,clone(dest));store.delete(t+'/planets/1_3_2');store.set(P1,{uid:'u1',nickname:'Alice',serviceRevision:0,serviceCheckpoint:clock,checkpointPlanets:['1_1_2','1_2_2'],researchModelVersion:1,researches:uni.researches,specialistBuilt:uni.specialistBuilt,specialistFlights:[]});store.set('users/u1',{serverIds:['F3'],serverCount:1});return uni;
}
async function join(){const u=await api.joinOnlineUniverse('F3');UI.startOnlineGame(u);assert.strictEqual(UI.state.currentUniverse,u);return u;}
const oldLive=api.getLiveFleetDocs;api.getLiveFleetDocs=()=>[...store].filter(([k,d])=>k.startsWith(t+'/fleets/')&&!d.resolved).map(([k])=>({id:k.split('/').pop(),ref:docRef(k),data:()=>clone(store.get(k))}));
async function resolveAll(){await MP.resolveArrivedOnlineFleets('F3',5);}
async function send(u,mission,sent,loaded,offset=0){const f={mothership:loaded.length,...(sent?{[sent]:1}:{})};const out=await MP.launchOnlineFleet(u,0,{g:1,s:2,p:2},mission,f,{metal:100,crystal:21,deuterium:7},{fuelPercent:50,carrierIds:loaded.map((_,i)=>'m'+(i+offset))});return out;}
async function mature(out){const fp=t+'/fleets/'+out.id;let d=store.get(fp);time(d.arrivalTime+1);await resolveAll();d=store.get(fp);if(!d.resolved){assert.strictEqual(d.status,'returning');time(d.returnTime+1);await resolveAll();}assert.strictEqual(store.get(fp).resolved,true);}
let total=0,failed=0;async function run(name,fn){try{await fn();total++;console.log('CASE_OK',name);}catch(e){failed++;console.log('HARNESS_ERROR',name,e.stack);}}
async function checkpoint(u){try{await api.syncPlayerState(u,{force:true});return 'commit';}catch(e){return e.code||e.message;}}
function mothers(p){return Number(p.fleet?.mothership||0);}
function manifest(p){return clone((p.mothershipHangars||[]).map(h=>[h.id,h.fighters]));}

const canonical = value => JSON.stringify(value, (_,v) => {
  if (v && typeof v === 'object' && !Array.isArray(v))
    return Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]));
  return v;
});

const x={id:'mh4_12345678-1234-4234-8234-123456789abc_0',fighters:12};
const y={id:'mh4_12345678-1234-4234-8234-123456789abd_0',fighters:7};
const resident={id:'A_mother_0',fighters:2};
let exposed;
function setReturning(id, hangar, specialist, at) {
  const sub=t+'/fleets/'+id;
  const a={g:1,s:1,p:2}, b={g:1,s:2,p:2};
  const ships={...(hangar ? {mothership:1} : {}),...(specialist ? {[specialist]:1} : {})};
  assert(Object.keys(ships).length>0);
  store.set(sub,{id,attackerUid:'u1',defenderUid:'u1',universeId:'F3',mission:'transport',
    originCoords:a,targetCoords:b,originKey:'1_1_2',targetKey:'1_2_2',
    departureTime:at-3000,arrivalTime:at-1000,returnTime:at,status:'returning',
    phase:'IN RITORNO',resolved:false, ships, fleet:ships, cargo:{metal:0,crystal:0,deuterium:0},
    carrierHangars:hangar ? [hangar] : []});
}
async function resolveOne(id) {
  const sub=t+'/fleets/'+id, ref=docRef(sub);
  exposed=[{id,ref,data:()=>clone(store.get(sub))}];
  await resolveAll();
  assert.equal(store.get(sub).resolved,true,id);
}
// Oracolo puro. Le identità sono un input separato dalle quantità e il
// risultato viene catturato anche tra due commit con lo stesso Date.now.
function history(events, initialN, initial, initialFighters) {
  const rows=[];
  const onPlanet=new Map(initial.map(h=>[h.id,h.fighters]));
  let n=initialN;
  const credit=(amount,h) => {
    n+=amount;
    assert(n>=0);
    if(h && amount<0) assert(onPlanet.delete(h.id));
    if(h && amount>0) {
      assert(!onPlanet.has(h.id));
      onPlanet.set(h.id,h.fighters);
    }
    assert.equal(onPlanet.size,n);
  };
  for (const {id,amount,hangar} of events) {
    credit(amount,hangar);
    rows.push({id,n,identities:[...onPlanet].sort(),fighters:initialFighters+[...onPlanet.values()].reduce((a,b)=>a+b,0)});
  }
  return rows;
}
async function runHistory(order,spec,sameClock=true) {
  seed({loaded:[resident.fighters],residentOrigin:forge});
  const p=store.get(O);
  // Riutilizzo i saldi e la Forgia residente della fixture H-SYNC-PRE.
  // Escludo la vecchia collisione: nessun lotto legacy e tutti gli ID sono distinti.
  p.mothershipHangars=[resident];
  p.shipyardQueue=[];
  const t0=clock, due=t0+1000;
  let seq=0, realCrypto=game.sb.crypto;
  game.sb.crypto={randomUUID:()=> 'aaaaaaaa-aaaa-4aaa-8aaa-'+String(++seq).padStart(12,'0')};
  const savedResolver=api.getLiveFleetDocs;
  api.getLiveFleetDocs=()=>exposed;
  try {
    for(const [id,{hangar,specialist}] of Object.entries(spec))setReturning(id,hangar,specialist,due);
    const rawBefore=clone(p);
    const rawStages=[];
    for(const [number,id] of order.entries()){
      time(due+(sameClock ? 0 : number*1000));
      await resolveOne(id);
      rawStages.push(clone(store.get(O)));
    }
    const raw=clone(store.get(O));
    const q=await docRef(t).collection('fleets').where('attackerUid','==','u1').where('resolved','==',false).get();
    const closed=Object.fromEntries(Object.keys(spec).map(id=>[id,clone(store.get(t+'/fleets/'+id))]));
    const all=history(order.map(id=>({id,amount:spec[id].hangar?1:0,hangar:spec[id].hangar})),
      rawBefore.fleet.mothership,rawBefore.mothershipHangars,rawBefore.fleet.lightFighter);
    for (const [i,stage] of rawStages.entries()) {
      // Confronto indipendente della storia pura con le scritture del
      // resolver. Il conteggio viene dal delta numerico, non dal manifesto.
      const m = rawBefore.mothershipHangars.concat(Object.values(stage.inbox?.hangarReturns || {}).flat());
      assert.equal(Number(rawBefore.fleet.mothership)+Number(stage.inbox?.fleet?.mothership || 0),all[i].n);
      assert.equal(m.reduce((n,h)=>n+h.fighters,rawBefore.fleet.lightFighter),all[i].fighters);
      assert.deepEqual(m.map(h=>[h.id,h.fighters]).sort(),all[i].identities);
      if (m.length) H.verifyManifest(m);
    }
    const observed={planet:raw,profile:profile(),active:q.docs.map(d=>d.data()),closed};
    return {rawBefore,rawStages,all,observed};
  } finally {api.getLiveFleetDocs=savedResolver;game.sb.crypto=realCrypto;}
}
(async()=>{
  const mix={
    'volo-alpha':{hangar:x,specialist:forge},
    'volo-beta':{hangar:y,specialist:forge}
  };
  const names=Object.keys(mix);
  const a=await runHistory(names,mix), b=await runHistory(names.slice().reverse(),mix);
  assert.notEqual(canonical(a.observed),canonical(b.observed));
  function capture(result) {
    const raw=clone(result.observed.planet), u=game.uni(1), seen=[];
    u.researchModelVersion=1;
    const services=win.UniversumServices;
    const original=services.settlePlanet;
    let fleetCount=(raw.fleet[forge]||0)+(raw.fleet[oracle]||0);
    services.settlePlanet=(u,p,at)=>{
      const count=(p.fleet[forge]||0)+(p.fleet[oracle]||0);
      if (count!==fleetCount) seen.push({ids:manifest(p).sort(),fighters:(p.fleet.lightFighter||0)+p.mothershipHangars.reduce((sum,h)=>sum+h.fighters,0)});
      fleetCount=count;
      return original(u,p,at);
    };
    try { api.restoreServices(u,[raw],{serviceCheckpoint:clock-1000},clock); }
    finally { services.settlePlanet=original; }
    return {u,seen,raw};
  }
  for(const [result,ids] of [[a,names],[b,names.slice().reverse()]]) {
    const events=result.observed.planet.inbox.serviceEvents;
    ids.forEach((id,index)=>assert.equal(events['hs_return_'+id].order,index+1));
    const {seen,raw}=capture(result);
    assert.deepEqual(seen.map(r=>r.ids),result.all.map(r=>r.identities));
    assert.deepEqual(seen.map(r=>r.fighters),result.all.map(r=>r.fighters));
    assert.equal(raw.fleet.mothership,3);
  }
  console.log('PASS A: stati distinti al primo rientro, stessi ID e caccia alla fine');

  const simple={'solo-madre':{hangar:x},'solo-oracolo':{specialist:oracle}};
  const c=await runHistory(['solo-madre','solo-oracolo'],simple);
  const d=await runHistory(['solo-oracolo','solo-madre'],simple);
  assert.notEqual(canonical(c.observed),canonical(d.observed));
  assert.equal(Object.keys(c.observed.planet.inbox.serviceEvents).length,2);
  assert.deepEqual(capture(c).seen[0].ids,[...c.all.at(-1).identities]);
  assert.deepEqual(capture(d).seen[0].ids,[...d.all[0].identities]);
  console.log('PASS B: il rientro della sola Madre è visibile al giusto confine di Oracolo');

  // Rientro e distruzione nello stesso millisecondo, stock base e netto invariati.
  seed({loaded:[resident.fighters],residentOrigin:forge});
  store.get(O).mothershipHangars=[resident];
  setReturning('sopravvissuto',x,null,clock+1000);
  time(clock+1000);
  api.getLiveFleetDocs=()=>exposed;
  await resolveOne('sopravvissuto');
  const raw=await docRef(O).get();
  await db.runTransaction(async tx=> {
    const p=await api.combatPlanet(tx,docRef(t),raw,5,clock);
    const before=api._snapshotForDiff(p);
    assert.deepEqual(manifest(p).sort(),[[resident.id,2],[x.id,12]].sort());
    p.fleet.mothership--;
    p.mothershipHangars=p.mothershipHangars.filter(h=>h.id!==x.id);
    api._writePlanetResult(tx,docRef(O),before,p,'perdita');
  });
  assert.equal(store.get(O).inbox.fleet.mothership,0);
  assert.equal(store.get(O).inbox.serviceEvents.hs_loss_perdita.order,2);
  const fresh=await join();
  assert.deepEqual(manifest(fresh.planets[0]),[[resident.id,2]]);
  assert.equal(fresh.planets[0].fleet.mothership,1);
  assert.equal(await checkpoint(fresh),'commit');
  assert.equal(await checkpoint(fresh),'commit');
  assert.deepEqual(manifest(store.get(O)),[[resident.id,2]]);
  assert.equal(store.get(O).inbox,undefined);
  console.log('PASS rientro poi perdita: netto zero, rejoin, consumo e checkpoint ripetuto');

  // L'ID di un nuovo lotto non dipende dal numero di hangar già atterrati.
  seed({loaded:[resident.fighters],residentOrigin:forge});
  const baseTime=clock;
  const planet=store.get(O);
  const workId='mh4_92345678-1234-4234-8234-123456789abc';
  planet.mothershipHangars=[resident];
  planet.shipyardQueue=[{id:'mothership',workId,total:1,remaining:1,nextUnitEndTime:baseTime+2500,
    endTime:baseTime+2500,unitDurationSec:1}];
  setReturning('prima-del-lotto',y,null,baseTime+1500);
  time(baseTime+1500);
  await resolveOne('prima-del-lotto');
  time(baseTime+3500);
  const current=await join();
  assert.deepEqual(manifest(current.planets[0]).sort(),[[resident.id,2],[y.id,7],[workId+'_0',0]].sort());
  assert.equal(await checkpoint(current),'commit');
  assert.deepEqual(manifest(store.get(O)).sort(),manifest(current.planets[0]).sort());
  console.log('PASS costruzione durante i rientri: token H-ID e carichi conservati');

  // Un legacy con una sola associazione possibile viene letto senza migrazione.
  const legacy=clone(a.observed.planet);
  const [first,second]=Object.values(legacy.inbox.serviceEvents);
  delete first.hangarOp; delete second.hangarOp;
  assert.throws(()=>api.restoreServices(game.uni(1),[clone(legacy)],{},clock),e=>e.code==='service-conflict');
  delete legacy.inbox.serviceEvents['hs_return_'+names[1]];
  delete legacy.inbox.hangarReturns[names[1]];
  legacy.inbox.fleet.mothership=1;
  api.restoreServices(game.uni(1),[legacy],{},clock);
  assert.deepEqual(manifest(legacy).sort(),[[resident.id,2],[x.id,12]].sort());
  console.log('PASS legacy: caso univoco applicato, caso ambiguo preservato');
})().catch(err=>{console.error(err);process.exitCode=1;});
