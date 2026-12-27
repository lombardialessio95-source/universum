/** AT05-I02: regressione mirata, Firestore simulato. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
async function runTests(fleetSource,syncSource,universesSource,galatticheSource) {
  const results=[];
  const cp=x=>JSON.parse(JSON.stringify(x));
  const eq=(x,y,label)=>{if(JSON.stringify(x)!==JSON.stringify(y))throw Error(label+": "+JSON.stringify(x)+" != "+JSON.stringify(y))};
  const ok=(x,label)=>{if(!x)throw Error(label)};
  const origin="1_1_1", own="1_1_2", enemy="1_1_3", empty="1_1_4";
  function fixture({versioned=true,queue=false,initial=10,uid="me",uniId="u",storageMap=new Map(),sharedStore=null,counter={next:0},recovery=false,realCatalog=false}={}) {
    const storageMode={};
    const localStorage={get length(){return storageMap.size},key:i=>[...storageMap.keys()][i]??null,getItem:k=>{if(storageMode.failGet)throw Error("storage read denied");return storageMap.get(k)??null},
      setItem:(k,v)=>{if(storageMode.failSet)throw Error("storage quota");if(!storageMode.dropWrite)storageMap.set(k,String(v))},
      removeItem:k=>{if(storageMode.failRemove)throw Error("storage remove denied");storageMap.delete(k)}};
    const auth={uid};
    const mk=(key,id)=>({id,name:key,coords:{g:1,s:1,p:Number(key.slice(-1))},ownerUid:uid,
      fleet:{lightFighter:initial,hephaestusForge:1,invictus:0,crepuscolo:0,mothership:1,deathStar:1,colonyShip:1,espionageProbe:1},
      resources:{metal:1000,crystal:1000,deuterium:100000},buildings:{},defenses:{},
      shipyardQueue:queue?[{id:"prometheusOracle",remaining:1}]:[],
      mothershipHangars:[{id:"hangar1",fighters:0}],
      bacinoSpaziale:{status:"active",startedAt:1,invictusActive:1,crepuscolo:{status:"active"}}});
    const p=mk(origin,"p1"), p2=mk(own,"p2"); p2.fleet.hephaestusForge=0;p2.shipyardQueue=[];
    const u={id:uniId,emperor:"test",planets:[p,p2],fleetsInFlight:[],researches:{},...(versioned?{serviceRevision:2}:{})};
    const root="online_universes/"+uniId, planets=root+"/planets/", fleets=root+"/fleets/", player=root+"/players/"+uid;
    const store=sharedStore || new Map([[root,{name:"test"}],[planets+origin,cp(p)],[planets+own,cp(p2)],[planets+enemy,{ownerUid:"enemy"}],[player,{joinedAt:1,...(versioned?{serviceRevision:2}:{}),specialistFlights:["existing"]}],[fleets+"existing",{resolved:false,ships:{prometheusOracle:1}}]]);
    const mode={fail:null,retry:false,attempts:0,commits:0,settles:0,reads:[],writes:[],calls:0};
    function snap(path){const data=store.has(path)?cp(store.get(path)):undefined;return {id:path.split("/").pop(),ref:ref(path),exists:data!==undefined,data:()=>data===undefined?undefined:cp(data),metadata:{fromCache:mode.cache===path,hasPendingWrites:mode.pendingWrite===path}}}
    function ref(path){return {path,id:path.split("/").pop(),collection:n=>col(path+"/"+n),
      get:async opts=>{if(mode.beforeGet)await mode.beforeGet(path);if(opts?.source==='server' && mode.readFail)throw Error('server unavailable');return snap(path)},update:async d=>store.set(path,{...store.get(path),...cp(d)})}}
    function col(path,filters=[],max=null){return {doc:id=>ref(path+"/"+(id??("new"+(++counter.next)))),
      where:(k,op,v)=>{eq(op,'==','query operator');return col(path,[...filters,[k,v]],max)},orderBy:()=>col(path,filters,max),limit:n=>col(path,filters,n),
      get:async opts=>{eq(opts?.source,'server','recovery reads server');if(mode.readFail)throw Error('server unavailable');let docs=[...store.keys()].filter(k=>k.startsWith(path+'/')&&!k.slice(path.length+1).includes('/')&&filters.every(([field,v])=>store.get(k)[field]===v)).map(snap);if(max!==null)docs=docs.slice(0,max);return {docs,metadata:{fromCache:mode.cache===path,hasPendingWrites:mode.pendingWrite===path}};},
      add:async d=>{mode.calls++;throw Error("La candidata non deve usare add")}}}
    const db={collection:n=>col(n),runTransaction:async cb=>{
      const count=mode.retry?2:1;
      for(let i=0;i<count;i++){
        mode.attempts++;
        const staged=[],readVersions=new Map();
        const tx={get:async r=>{mode.reads.push(r.path);const s=snap(r.path);readVersions.set(r.path,JSON.stringify(s.data()));return s;},
          set:(r,d,opt)=>{if(mode.fail==="create"&&r.path.startsWith(fleets))throw Error("create rejected");staged.push([r.path,cp(d),!!opt?.merge])},
          update:(r,d)=>staged.push([r.path,cp(d),true])};
        await mode.beforeCallback?.();
        const result=await cb(tx);
        await mode.afterCallback?.();
        if(mode.fail==="commit")throw Error("commit rejected");
        if(i+1<count)continue;
        for(const [key,data] of readVersions)if(JSON.stringify(store.get(key))!==data)throw Object.assign(Error('mock transaction conflict'),{code:'aborted'});
        if(!staged.length){mode.readTransactions=(mode.readTransactions || 0)+1;return result;}
        for(const [path,d,merge] of staged){store.set(path,merge?{...store.get(path),...d}:d);mode.writes.push(path)}
        mode.commits++;
        await mode.afterCommit?.();
        if(mode.fail==="lostAck")throw Error("commit acknowledged by server but response lost");
        return result;
      }
    }};
    const ids=["hephaestusForge","prometheusOracle"];
    const G={getAuth:()=>({currentUser:{uid:auth.uid,displayName:"test"}}),getDB:()=>db,coordsToKey:c=>`${c.g}_${c.s}_${c.p}`, _tsToMs:()=>0,
      galatticaMarkers:()=>({doc:()=>({get:async()=>({exists:true,id:"gal1",data:()=>({ownerUid:"enemy"})})})}),atGalatticaTarget:()=>true};
    const ships=Object.fromEntries(["lightFighter","hephaestusForge","prometheusOracle","invictus","crepuscolo","mothership","deathStar","colonyShip","espionageProbe"].map(id=>[id,{cargo:100000,cost:{metal:3000,crystal:1000,deuterium:0}}]));
    const W={localStorage,__UniversumMPModules:G,__UniversumMPVariables:{SYNC_MIN_INTERVAL_MS:0,_INBOX_RES_KEYS:["metal","crystal","deuterium"],_syncLastByUni:new Map(),_systemCache:new Map(),_systemPending:new Map(),FLEET_SCHEMA_VERSION:1,_mpErrorToastAt:new Map()},
      UniversumData:{...require('./helpers/game').D,SHIPS:ships},UniversumGalaxy:{calculateDistance:()=>1,getFleetSpeedAndFuel:()=>({fuelCost:40,durationSec:60}),getInvictusJumpCost:()=>5},
      UniversumMissionsCore:{getMaxFleetSlots:()=>100,getMaxExploreHours:()=>4,getExplorationHoldDurationSec:(u,h)=>h*3600,buildExplorationTimeline:(now,d,h)=>({departureTime:now,zoneArrivalTime:now+d*1000,explorationEndTime:now+(d+h)*1000,arrivalTime:now+(d+h)*1000,returnTime:now+(2*d+h)*1000,travelDurationMs:d*1000,explorationHoldMs:h*1000,returnTravelDurationMs:d*1000})},
      UniversumServices:{ids,forge:ids[0],oracle:ids[1],transfer:(u,m,t,ships)=>ids.some(id=>ships[id]),settlePlanet:()=>{mode.settles++}},
      UniversumHangars:{select:p=>cp(p.mothershipHangars),take:(p,hs)=>{p.mothershipHangars=p.mothershipHangars.filter(h=>!hs.some(x=>x.id===h.id))},normalizePlanet:()=>{},validateMission:()=>{},verifyManifest:x=>x}};
    W.UniversumHangars.mergeInboxManifest=require('./helpers/game').win.UniversumHangars.mergeInboxManifest;
    if (realCatalog) {
      W.__UniversumCatalog={}; W.__UniversumGalaxyModules={}; W.__UniversumEngineModules={};
      for (const file of ['modules/data/ships.js','modules/data/megastructures.js','data.js','modules/engine/timings.js','modules/galaxy/fleet-dispatch.js','modules/galaxy/megastructures.js'])
        new Function('window',fs.readFileSync(path.join(__dirname,'..',file),'utf8'))(W);
      W.UniversumEngine={...W.__UniversumEngineModules,normalizeResearchState:()=>{}};
      for (const id of ['calculateDistance','getFleetSpeedAndFuel','getInvictusJumpCost','usesOrdinaryTravel','usesSpecialistTravel','validateOrdinaryFlight','validateExpectedFlightQuote'])
        W.UniversumGalaxy[id]=W.__UniversumGalaxyModules[id];
      new Function('window',fs.readFileSync(path.join(__dirname,'..','missions-core.js'),'utf8'))(W);
    }
    const firebase={firestore:{FieldValue:{serverTimestamp:()=>null,delete:()=>null}}};
    new Function("window","firebase",syncSource)(W,firebase);
    new Function("window","firebase",fleetSource)(W,firebase);
    if(recovery){
      new Function("window","firebase",universesSource)(W,firebase);
      new Function("window","firebase",galatticheSource)(W,firebase);
      W.UniversumUI={state:{currentUniverse:u,isMultiplayerMode:true},startOnlineGame(fresh){if(mode.installFail==='throw')throw Error('install failed');if(mode.installFail==='skip')return;this.state.currentUniverse=fresh;this.state.isMultiplayerMode=true;if(mode.installFail==='partial')throw Error('partial install');},toast(){}};
    }
    const launch=(target=enemy,mission="attack",ships={lightFighter:3},cargo={metal:100,crystal:50,deuterium:20},options={})=>G.launchOnlineFleet(u,0,{g:1,s:1,p:Number(target.slice(-1))},mission,ships,cargo,options);
    const state=()=>({local:cp(p),remote:cp(store.get(planets+origin)),flights:u.fleetsInFlight.length,created:[...store.keys()].filter(k=>k.startsWith(fleets+"new")).length,player:cp(store.get(player))});
    return {G,u,p,mode,store,state,launch,planets,player,fleets,W,storageMap,storageMode,auth,counter,root};
  }
  async function rejected(f,label){let error;try{await f()}catch(e){error=e}ok(error,label+" expected rejection");return error}
  async function test(name,fn){try{await fn();results.push({name,pass:true})}catch(e){results.push({name,pass:false,error:String(e)})}}
  // The disabled-by-default Occupation pilot uses the genuine AT05 launch path.
  function occupationPilot({enabled=true}={}) {
    const f=fixture();
    const shared=require('./helpers/game').win;

    f.W.UniversumOccupation=shared.UniversumOccupation;
    const target=f.planets+enemy, gate=f.root+'/occupationConfig/v2';
    f.store.set(target,{id:'world-3',ownerUid:'enemy',fleet:{},defenses:{}});
    if (enabled!==null) f.store.set(gate,{enabled});
    return {...f,target,gate};
  }
  for(const enabled of [null,false,true]) await test(`I19 pilot gate ${enabled}: keeps AT05 debit, only enabled gets mode and identity`,async()=>{
    const f=occupationPilot({enabled}), visited=[];
    f.mode.beforeGet=key=>visited.push(key);
    const flight=await f.launch(enemy,'occupy');
    const remote=f.store.get(f.fleets+flight.id);
    eq(remote.occupationRulesVersion,enabled===true?2:undefined,'computed mode');
    eq(remote.occupationTargetId,enabled===true?'world-3':undefined,'frozen target identity');
    eq(remote.cargo,{metal:100,crystal:50,deuterium:20},'orbital reserve remains separate');
    eq(f.state().remote.resources,{metal:900,crystal:950,deuterium:99940},'travel plus cargo debit');
    eq(f.mode.commits,1,'one AT05 commit');
    eq(visited.filter(x=>x===f.gate).length,1,'gate read once');
  });
  for(const [name,version,elapsed,accepted] of [
    ['active',2,-3600000,false],['cooldown',2,86300000,false],
    ['legacy',1,86430000,false],['eligible rollover',2,86430000,true]
  ]) await test(`I20 new launch with ${name} marker keeps existing debit boundary`,async()=>{
    const f=occupationPilot(), planet=f.store.get(f.target);
    planet.occupation={version,endAt:Date.now()-elapsed,fleetId:'previous',epoch:'previous'};
    const before=f.state();
    if (accepted) {
      const flight=await f.launch(enemy,'occupy');
      eq(flight.occupationTargetId,'world-3','old marker does not alter target binding');
      eq(flight.occupationRulesVersion,2,'still ordinary AT05 dispatch with V2 mode');
      eq(f.mode.commits,1,'one commit');
      eq(f.store.get(f.target).occupation,planet.occupation,'departure never moves the marker');
    } else {
      const e=await rejected(()=>f.launch(enemy,'occupy'),'unsafe rollover');
      ok(/Bersaglio non disponibile/.test(e.message),'useful message');
      eq(f.state(),before,'no mutations');
      eq(f.mode.commits,0,'no writes');
      eq(f.storageMap.size,0,'no local receipt');
    }
  });
  await test('I19 attack never reads gate or trusts caller opt-in',async()=>{
    const f=occupationPilot(),hits=[];
    f.mode.beforeGet=key=>hits.push(key);
    const flight=await f.launch(enemy,'attack',undefined,undefined,{occupationRulesVersion:2,occupationTargetId:'ignored'});
    eq(hits.includes(f.gate),false,'no lookup');
    eq(flight.occupationRulesVersion,undefined,'no opt-in');
    eq(f.mode.commits,1,'unchanged dispatch');
  });
  for (const unsafe of ['cached-gate','offline-gate','cached-target']) {
    await test(`I19 ${unsafe}: reject before beginning debit or writing the local receipt`,async()=>{
      const f=occupationPilot(),before=f.state();
      if (unsafe==='cached-gate') f.mode.cache=f.gate;
      if (unsafe==='offline-gate') f.mode.readFail=true;
      if (unsafe==='cached-target') f.mode.cache=f.target;
      const e=await rejected(()=>f.launch(enemy,'occupy'),'unsafe admission');
      ok(/Occupazione|server unavailable/.test(e.message),'useful message');
      eq(f.state(),before,'state intact');
      eq(f.mode.commits,0,'no writes');
      eq(f.storageMap.size,0,'no receipt');
    });
  }
  await test('I23 V2: a defended planet launches atomically without changing the target',async()=>{
    const f=occupationPilot();
    f.store.get(f.target).fleet={lightFighter:12,mothership:1};
    f.store.get(f.target).defenses={gaussCannon:3};
    const initial=cp(f.store.get(f.target));
    const flight=await f.launch(enemy,'occupy');
    const remote=f.store.get(f.fleets+flight.id);
    eq(remote.occupationTargetId,'world-3','stable target identity');
    eq(remote.occupationRulesVersion,2,'gate respected');
    eq(f.mode.commits,1,'once through AT05');
    eq(f.store.get(f.target),initial,'no combat delta at departure');
  });
  await test('I19 recovery of existing legacy pending occupation does not read pilot gate or debit again',async()=>{
    const f=occupationPilot({enabled:false});
    f.mode.fail='lostAck';
    await rejected(()=>f.launch(enemy,'occupy'),'lost acknowledgement');
    const before=f.state(),hits=[];
    f.mode.beforeGet=key=>hits.push(key);
    f.store.set(f.gate,{enabled:true});
    await rejected(()=>f.launch(enemy,'occupy'),'still pending');
    eq(hits.includes(f.gate),false,'still no gate read');
    eq(f.state(),before,'no duplicate or reclassification');
    eq(f.mode.commits,1,'only original commit');
  });

  // R10: real catalog and travel formulas; only storage/transaction and service adapters are mocked.
  const r10=(f,cargo,ships={lightFighter:3},opts={},target={g:1,s:1,p:3},mission='attack')=>f.G.launchOnlineFleet(f.u,0,target,mission,ships,cargo,opts);
  const r10Fuel=(f,ships,target,pct=100)=>f.W.UniversumGalaxy.getFleetSpeedAndFuel(f.u,ships,f.W.UniversumGalaxy.calculateDistance(f.p.coords,target),pct,{planetaryMission:'attack'}).fuelCost;
  async function r10Reject(f,fn){const before=f.state(),storage=[...f.storageMap];const e=await rejected(fn,'R10');ok(/Capacità di carico|Capacità della stiva|Stiva Nave Madre/.test(e.message),'capacity rejection: '+e.message);eq(f.state(),before,'no local or remote mutation');eq([...f.storageMap],storage,'no reservation');eq([f.mode.attempts,f.mode.commits,f.mode.writes.length],[0,0,0],'no transaction');}
  await test('R10 real catalog exact boundary: 150 capacity - 8 fuel = 142',async()=>{const f=fixture({realCatalog:true});eq(r10Fuel(f,{lightFighter:3},{g:1,s:1,p:3}),8,'approved fuel');const d=await r10(f,{metal:142});eq(d.cargo.metal,142,'exact load');eq(f.state().remote.resources.deuterium,99992,'fuel debited');eq(f.mode.commits,1,'one commit');});
  await test('R10 real catalog boundary + 1 rejected before reservation',async()=>{const f=fixture({realCatalog:true});await r10Reject(f,()=>r10(f,{metal:143}));});
  await test('R10 mixed metal/crystal/deuterium exact',async()=>{const f=fixture({realCatalog:true});await r10(f,{metal:70,crystal:70,deuterium:2});eq(f.state().remote.resources,{metal:930,crystal:930,deuterium:99990},'actual debits');});
  await test('R10 mixed total + 1 rejected',async()=>{const f=fixture({realCatalog:true});await r10Reject(f,()=>r10(f,{metal:70,crystal:70,deuterium:3}));});
  await test('R10 low speed allows one more cargo when formula permits',async()=>{const f=fixture({realCatalog:true});eq(r10Fuel(f,{lightFighter:3},{g:1,s:1,p:3},10),3,'approved low speed fuel');await r10(f,{metal:147},{lightFighter:3},{fuelPercent:10});eq(f.state().remote.resources.deuterium,99997,'low speed debit');});
  await test('R10 intergalactic fighter without room even for fuel rejected',async()=>{const f=fixture({realCatalog:true});const target={g:9,s:1,p:3};const ships={lightFighter:1};ok(r10Fuel(f,ships,target)>50,'travel exceeds stowage');await r10Reject(f,()=>r10(f,{},ships,{},target));});
  await test('R10 black-hole fee not treated as cargo',async()=>{const f=fixture({realCatalog:true});const target={g:1,s:1,p:4};const fuel=r10Fuel(f,{lightFighter:3},target);await r10(f,{metal:150-fuel},{lightFighter:3},{blackHole:true},target,'explore');eq(f.state().remote.resources.deuterium,100000-fuel-50000,'separate fee');});
  await test('R10 empty specialist transfer retains zero-capacity exception',async()=>{const f=fixture({realCatalog:true});await r10(f,{}, {hephaestusForge:1},{},{g:1,s:1,p:2},'deploy');eq(f.state().remote.fleet.hephaestusForge,0,'specialist dispatched');});
  await test('R10 zero-capacity specialist with cargo rejected',async()=>{const f=fixture({realCatalog:true});await r10Reject(f,()=>r10(f,{metal:1},{hephaestusForge:1},{},{g:1,s:1,p:2},'deploy'));});
  await test('R10 Invictus supplement remains included',async()=>{const f=fixture({realCatalog:true});const target={g:1,s:4,p:1};const ships={invictus:1};const fuel=r10Fuel(f,ships,target)+f.W.UniversumGalaxy.getInvictusJumpCost(f.p.coords,target,1);const cap=f.W.UniversumData.SHIPS.invictus.cargo;eq(f.W.UniversumGalaxy.getInvictusJumpCost(f.p.coords,target,1),5000,'original supplement');f.p.resources.metal=cap*2;f.store.get(f.planets+origin).resources.metal=cap*2;await r10Reject(f,()=>r10(f,{metal:cap-fuel+1},ships,{},target));});
  await test('R10 carrier hangar does not enlarge resource stowage',async()=>{const f=fixture({realCatalog:true});const ships={mothership:1},target={g:1,s:1,p:3};const fuel=r10Fuel(f,ships,target);const cap=f.W.UniversumData.SHIPS.mothership.cargo;f.p.resources.metal=cap*2;f.store.get(f.planets+origin).resources.metal=cap*2;await r10Reject(f,()=>r10(f,{metal:cap-fuel+1},ships,{},target));});
  // Approved F-MOV-A frozen rows: actual new online launcher and AT05 transaction, real catalog.
  for(const row of require('./helpers/fmov_a_matrix.json')) await test(`F-MOV-B matrix ${row.case} ${row.speed}x ${row.pct}%`,async()=>{
    const f=fixture({realCatalog:true});f.u.speed=row.speed;f.u.researches={...row.tech};
    const target={g:1,s:2,p:1};f.p.fleet={...row.fleet};f.p.mothershipHangars=[];f.p.resources={metal:1e12,crystal:1e12,deuterium:1e12};
    f.store.set(f.planets+origin,cp(f.p));
    const q=f.W.UniversumGalaxy.getFleetSpeedAndFuel(f.u,row.fleet,row.distance,row.pct,{planetaryMission:'transport'});
    eq([q.durationSec,q.fuelCost,q.capacity],[Math.max(10,row.durationSec),row.fuelCost,row.capacity],'frozen matrix');
    const load=row.capacity-row.fuelCost;
    const d=await r10(f,{metal:load},row.fleet,{fuelPercent:row.pct},target,'transport');
    eq([d.arrivalTime-d.departureTime,d.returnTime-d.arrivalTime],[Math.max(10,row.durationSec)*1000,Math.max(10,row.durationSec)*1000],'actual ETA');
    eq(f.state().remote.resources,{metal:1e12-load,crystal:1e12,deuterium:1e12-row.fuelCost},'actual debit');
    eq([f.mode.commits,f.state().created,f.state().flights],[1,1,1],'atomic');
  });
  // B1 uses the existing real dispatch path, never a new transaction protocol.
  for(const [fleet,mission,fuel] of [[{espionageProbe:2},'spy',1],[{lightFighter:1},'attack',3]]) await test('F-MOV-B1 min 10 and fixed debit '+mission,async()=>{
    const f=fixture({realCatalog:true});f.u.speed=1000;f.u.researches={combustionDrive:6,impulseDrive:4,hyperspaceDrive:4,computerTech:10};
    f.p.fleet={...fleet};f.p.mothershipHangars=[];f.store.set(f.planets+origin,cp(f.p));
    const target={g:1,s:1,p:3},d=await r10(f,{},fleet,{fuelPercent:100},target,mission);
    eq([d.arrivalTime-d.departureTime,d.returnTime-d.arrivalTime],[10000,10000],'new minimum');
    eq(f.state().remote.resources.deuterium,100000-fuel,'same fuel');eq([f.mode.commits,f.state().created,f.state().flights],[1,1,1],'atomic');
  });
  const bFixture=()=>{const f=fixture({realCatalog:true});f.u.speed=5;return f;};
  await test('F-MOV-B P01/P02 capacity -1 and +1',async()=>{const a=bFixture();await r10(a,{metal:141});eq(a.state().remote.resources.deuterium,99992,'actual fuel');const b=bFixture();await r10Reject(b,()=>r10(b,{metal:143}));});
  for(const n of [7,8,9])await test('F-MOV-B P03/P04 deuterium '+n,async()=>{
    const f=bFixture();f.p.resources.deuterium=n;f.store.get(f.planets+origin).resources.deuterium=n;
    if(n===7){const before=f.state(),journal=[...f.storageMap];const e=await rejected(()=>r10(f,{}),'D-1');ok(/insufficienti/.test(e.message),'reason');eq(f.state(),before,'no mutation');eq([...f.storageMap],journal,'no journal');eq(f.mode.attempts,0,'no transaction');}
    else{await r10(f,{});eq(f.state().remote.resources.deuterium,n-8,'D boundary');eq(f.mode.commits,1,'one commit');}
  });
  await test('F-MOV-B P06 long spy probe exceeds capacity',async()=>{const f=bFixture();await r10Reject(f,()=>r10(f,{}, {espionageProbe:1},{},{g:9,s:1,p:1},'spy'));});
  await test('F-MOV-B P07 retry does not recompute original fuel or duration',async()=>{const f=bFixture();f.mode.retry=true;const q=f.W.UniversumGalaxy.getFleetSpeedAndFuel(f.u,{lightFighter:3},1010,100,{planetaryMission:'attack'});f.mode.afterCallback=()=>{f.u.speed=1000;f.u.researches.combustionDrive=99;};const d=await r10(f,{metal:10});eq([f.mode.attempts,f.mode.commits,f.state().created],[2,1,1],'retry');eq(f.state().remote.resources.deuterium,99992,'fixed debit');eq(d.arrivalTime-d.departureTime,q.durationSec*1000,'fixed duration');});
  await test('F-MOV-B P08 rejected commit preserves original stock',async()=>{const f=bFixture(),before=f.state();f.mode.fail='create';await rejected(()=>r10(f,{}),'create fail');eq(f.state(),before,'conservation');eq(f.mode.commits,0,'zero commits');});
  await test('F-MOV-B P09 lost acknowledgment remains pending, no duplicate debit',async()=>{const f=bFixture();f.mode.fail='lostAck';await rejected(()=>r10(f,{}),'lost response');eq(f.state().remote.resources.deuterium,99992,'one debit');await rejected(()=>r10(f,{}),'pending blocks new dispatch');eq(f.mode.commits,1,'one commit');eq(f.state().remote.resources.deuterium,99992,'no duplicate debit');});
  await test('F-MOV-B overflow rejected before mutation',async()=>{const f=bFixture(),before=f.state(),journal=[...f.storageMap];const e=await rejected(()=>r10(f,{metal:Number.MAX_SAFE_INTEGER+1}),'overflow');ok(/non rappresentabile/.test(e.message),'overflow reason');eq(f.state(),before,'no mutation');eq([...f.storageMap],journal,'no reservation');eq(f.mode.attempts,0,'no transaction');});
  await test('F-MOV-B stale preview rejected before reservation',async()=>{const f=bFixture(),before=f.state(),journal=[...f.storageMap];const expected={...f.W.UniversumGalaxy.getFleetSpeedAndFuel(f.u,{lightFighter:3},1010,100,{planetaryMission:'attack'}),holdDurationSec:0,holdFuelCost:0};f.u.speed=10;const e=await rejected(()=>r10(f,{}, {lightFighter:3},{expectedFlightStats:expected}),'stale');eq(e.code,'flight-quote-changed','reason');eq(f.state(),before,'no mutation');eq([...f.storageMap],journal,'no reservation');eq(f.mode.attempts,0,'no transaction');});
  // C3-I01A: actual B1/core + transaction mock. The ledger contract stays unchanged.
  const expShips={smallCargo:10},expTarget={g:1,s:2,p:16};
  function expFixture(speed=5){
    const f=fixture({realCatalog:true});f.u.speed=speed;
    f.u.researches={combustionDrive:6,impulseDrive:4,hyperspaceDrive:4,computerTech:10,expeditionTech:6};
    f.p.fleet={...expShips};f.p.mothershipHangars=[];
    f.p.resources={metal:100000,crystal:100000,deuterium:100000};
    f.store.set(f.planets+origin,cp(f.p));return f;
  }
  function expQuote(f,pct,hours,mission='explore'){
    const C=f.W.UniversumMissionsCore,G=f.W.UniversumGalaxy;
    const distance=G.calculateDistance(f.p.coords,expTarget),q=C.getAdjustedFlightStats(f.u,expShips,distance,pct,hours,mission,'online');
    const model=require('./helpers/fmov_a_model'),ind=model.proposed(model.specsFromCatalog(f.W.UniversumData,expShips,f.u.researches),distance,pct/100,f.W.UniversumEngine.getEffectiveMilitarySpeed(f.u));
    eq(q.fuelCost,ind.robust,'independent base');eq(q.durationSec,Math.max(10,ind.round),'independent travel');
    eq(q.holdFuelCost,Math.ceil(q.fuelCost*.25*(hours-1)),'independent hold fuel');
    eq(q.holdDurationSec,Math.max(15,Math.floor(hours*3600/Math.sqrt(f.u.speed))),'independent hold time');return q;
  }
  const expLaunch=(f,cargo,options={},mission='explore')=>r10(f,cargo,expShips,options,expTarget,mission);
  function expVerify(f,d,q,before,cargo={},fee=0){
    const total=q.fuelCost+q.holdFuelCost,expected=(cargo.deuterium||0)+total+fee;
    eq(f.state().remote.resources.deuterium,before-expected,'debit incl hold');
    eq(f.state().local.resources.deuterium,before-expected,'local debit');
    eq(f.state().remote.fleet.smallCargo,0,'stock');eq(f.state().created,1,'one fleet');
    eq(d.mission,'expedition','alias');eq(d.expeditionHours,q.exploreHours,'persisted hours');
    eq([d.zoneArrivalTime-d.departureTime,d.arrivalTime-d.zoneArrivalTime,d.returnTime-d.arrivalTime],[q.durationSec*1000,q.holdDurationSec*1000,q.durationSec*1000],'timeline');
    const op=f.store.get(f.root+'/ordinaryDispatchOps/'+d.id);eq(op.proof.resourcesDebit,{metal:cargo.metal||0,crystal:cargo.crystal||0,deuterium:expected},'unchanged debit proof exact total');
    eq(op.receipt.operationId,d.id,'ledger stable ID');eq(f.mode.commits,1,'one commit');
    ok(!JSON.stringify(f.store.get(f.fleets+d.id)).includes('holdFuelCost'),'no schema extension');
  }
  await test('C3-I01A 27 online matrix: 1/5/10x, 10/50/100%, 1/4/7h, exact proof and timeline',async()=>{
    for(const speed of [1,5,10])for(const pct of [10,50,100])for(const hours of [1,4,7]){
      const f=expFixture(speed),q=expQuote(f,pct,hours),cargo={metal:100,deuterium:7};
      const d=await expLaunch(f,cargo,{fuelPercent:pct,exploreHours:hours,expectedFlightStats:q});expVerify(f,d,q,100000,cargo);
    }
  });
  await test('C3-I01A 19+15=34, alias and normalized invalid hours',async()=>{
    for(const [raw,hours] of [[4,4],[4.9,4],[99,7],[-2,1],[0,1],[NaN,1],['bad',1],[Infinity,7],[undefined,1]]){
      const f=expFixture(),q=expQuote(f,50,hours,'expedition');if(hours===4)eq([q.fuelCost,q.holdFuelCost],[19,15],'C3 example');
      const d=await expLaunch(f,{}, {fuelPercent:50,expeditionHours:raw,expectedFlightStats:q},'expedition');expVerify(f,d,q,100000);
    }
  });
  await test('C3-I01A exact +/- stiva and D, fee outside hold',async()=>{
    for(const fee of [0,50000])for(const kind of ['capacity','D'])for(const delta of [-1,0,1]){
      const f=expFixture(),q=expQuote(f,50,4),total=q.fuelCost+q.holdFuelCost;
      const cargo=kind==='capacity'?{metal:q.capacity-total+delta}:{deuterium:7};
      if(kind==='D'){f.p.resources.deuterium=total+fee+7+delta;f.store.set(f.planets+origin,cp(f.p));}
      const before=f.p.resources.deuterium,opts={fuelPercent:50,exploreHours:4,blackHole:!!fee,expectedFlightStats:q};
      if(kind==='capacity'&&delta>0)await r10Reject(f,()=>expLaunch(f,cargo,opts));
      else if(kind==='D'&&delta<0){const state=f.state(),e=await rejected(()=>expLaunch(f,cargo,opts),'D');ok(/insufficienti/.test(e.message),'D error');eq(f.state(),state,'no mutation');eq(f.mode.attempts,0,'no transaction');}
      else expVerify(f,await expLaunch(f,cargo,opts),q,before,cargo,fee);
    }
  });
  await test('C3-I01A stale base/hold/ETA/capacity rejected without writes',async()=>{
    for(const change of [{holdFuelCost:0},{holdDurationSec:1},{fuelCost:20},{durationSec:1},{capacity:1}]){
      const f=expFixture(),q=expQuote(f,50,4),b=f.state();const e=await rejected(()=>expLaunch(f,{}, {fuelPercent:50,exploreHours:4,expectedFlightStats:{...q,...change}}),'stale');eq(e.code,'flight-quote-changed','quote');eq(f.state(),b,'no mutation');eq(f.mode.attempts,0,'no transaction');eq(f.storageMap.size,0,'no pending');
    }
  });
  await test('C3-I01A transaction retry once and lost ack blocks duplicate',async()=>{
    const f=expFixture(),q=expQuote(f,50,4);f.mode.retry=true;const opts={fuelPercent:50,exploreHours:4,expectedFlightStats:q};
    expVerify(f,await expLaunch(f,{},opts),q,100000);eq(f.mode.attempts,2,'two callbacks');
    const lost=expFixture();lost.mode.fail='lostAck';await rejected(()=>expLaunch(lost,{},opts),'lost ack');eq(lost.state().remote.resources.deuterium,99966,'one debit');const snapshot=lost.state();await rejected(()=>expLaunch(lost,{},opts),'pending');eq(lost.state(),snapshot,'no duplication');eq(lost.mode.commits,1,'one commit');
    const fail=expFixture(),before=fail.state();fail.mode.fail='create';await rejected(()=>expLaunch(fail,{},opts),'atomic failure');eq(fail.state(),before,'rollback');eq(fail.mode.commits,0,'no commit');
  });
  const debit={metal:900,crystal:950,deuterium:99940};
  await test("T01/T11 attack succeeds, atomic planet+fleet+player",async()=>{const f=fixture();const d=await f.launch();const s=f.state();eq(s.local.fleet.lightFighter,7,"local ships");eq(s.remote.fleet.lightFighter,7,"remote ships");eq(s.local.resources,debit,"local resources");eq(s.remote.resources,debit,"remote resources");eq([s.created,s.flights,f.mode.commits,f.mode.calls],[1,1,1,0],"one commit");ok(f.mode.writes.includes(f.fleets+d.id),"fleet in tx");ok(f.mode.writes.includes(f.planets+origin),"planet in tx");ok(f.mode.writes.includes(f.player),"player in tx");eq(d.defenderUid,"enemy","enemy destination");eq(s.player.specialistFlights,["existing"],"specialist registry");eq(f.mode.settles,0,"no new specialist upkeep");eq(s.player.points,f.G.computePlayerPoints(f.u),"points after debit");});
  await test("T02/T04/T05/T06 create fails, no losses",async()=>{const f=fixture();const before=f.state();f.mode.fail="create";await rejected(()=>f.launch(),"create");eq(f.state(),before,"full conservation");eq(f.mode.commits,0,"no commit");});
  await test("T03/T04/T05/T06 transaction fails, no losses",async()=>{const f=fixture();const before=f.state();f.mode.fail="commit";await rejected(()=>f.launch(),"commit");eq(f.state(),before,"full conservation");eq(f.mode.commits,0,"no commit");});
  await test("T07 new attempt after rejection",async()=>{const f=fixture();f.mode.fail="create";await rejected(()=>f.launch(),"create");f.mode.fail=null;await f.launch();const s=f.state();eq([s.local.fleet.lightFighter,s.remote.fleet.lightFighter,s.created,s.flights],[7,7,1,1],"one debit");eq(s.local.resources,debit,"one cargo and fuel");});
  await test("T08 transaction callback retry",async()=>{const f=fixture();f.mode.retry=true;await f.launch();const s=f.state();eq([s.local.fleet.lightFighter,s.remote.fleet.lightFighter,s.created,s.flights,f.mode.attempts,f.mode.commits],[7,7,1,1,2,1],"one commit despite two attempts");eq(s.local.resources,debit,"one debit");});
  await test("T12 empty destination and colony ship",async()=>{const f=fixture();f.u.researches.astrophysics=3;const d=await f.launch(empty,"colonize",{colonyShip:1},{});eq(d.defenderUid,null,"empty");eq(f.state().remote.fleet.colonyShip,0,"colonizer debited");});
  await test("T12/T19 expedition timeline and black hole cost",async()=>{const f=fixture();const d=await f.launch(empty,"explore",{lightFighter:1},{deuterium:20},{blackHole:true,exploreHours:2});eq(d.mission,"expedition","mission");eq(d.explorationEndTime-d.zoneArrivalTime,7200000,"hold");eq(d.returnTime-d.explorationEndTime,60000,"return");eq(f.state().remote.resources.deuterium,49940,"fuel+black hole+carried");});
  await test("T13 specialist destination and registry",async()=>{const f=fixture();const d=await f.launch(own,"deploy",{hephaestusForge:1},{});eq(f.state().remote.fleet.hephaestusForge,0,"specialist debit");eq(f.state().player.specialistFlights,["existing",d.id],"specialist registry");ok(f.mode.settles>0,"settlement retained");ok(f.mode.reads.includes(f.fleets+"existing"),"capacity check retained");});
  await test("T13 specialist rejected on enemy",async()=>{const f=fixture();const before=f.state();await rejected(()=>f.launch(enemy,"transport",{hephaestusForge:1},{}),"specialist");eq(f.state(),before,"no write");});
  await test("T14 Invictus and Crepuscolo",async()=>{const f=fixture();const d=await f.launch(enemy,"attack",{invictus:1,crepuscolo:1},{});eq(d.originPlanetId,"p1","birth origin");eq(f.state().local.bacinoSpaziale.invictusActive,0,"invictus");eq(f.state().remote.bacinoSpaziale.crepuscolo.status,"inMission","crepuscolo");eq(f.state().remote.resources.deuterium,99955,"invictus fuel");eq(f.state().player.specialistFlights,["existing"],"registry unchanged");});
  await test("T15 mother ship hangar and incursion",async()=>{const f=fixture();const d=await f.launch(enemy,"incursion",{mothership:1},{});eq(d.carrierHangars,[{id:"hangar1",fighters:0}],"manifest");eq(f.state().local.fleet.mothership,0,"carrier");eq(f.state().remote.mothershipHangars,[],"hangar moved");eq(f.state().player.specialistFlights,["existing"],"registry unchanged");});
  await test("T16 targeted Galattica attack",async()=>{const f=fixture();const d=await f.launch(enemy,"destroyGalattica",{deathStar:1},{},{targetGalatticaId:"gal1"});eq(d.targetGalatticaId,"gal1","target");eq(d.mission,"destroyMoon","normalized mission");eq(f.state().remote.fleet.deathStar,0,"death star");eq(f.state().player.specialistFlights,["existing"],"registry unchanged");});
  await test("T17 ordinary dispatch does not activate capacity by itself",async()=>{const f=fixture();await f.launch();ok(!f.mode.reads.includes(f.fleets+"existing"),"no specialist flight read");eq(f.state().player.specialistFlights,["existing"],"registry preserved");});
  await test("T17 ordinary dispatch preserves capacity triggered by queue",async()=>{const f=fixture({queue:true});await f.launch();ok(f.mode.reads.includes(f.fleets+"existing"),"queue-triggered capacity");eq(f.state().player.specialistFlights,["existing"],"no ordinary flight in registry");});
  await test("T19 unversioned checkpoint path",async()=>{const f=fixture({versioned:false});await f.launch();eq(f.state().remote.resources,debit,"legacy debit");eq(f.state().created,1,"legacy fleet");});
  await test("T01 missing checkpoint confirmation",async()=>{const f=fixture();f.G.syncPlayerState=async()=>undefined;const before=f.state();await rejected(()=>f.launch(),"not confirmed");eq(f.state(),before,"no local flight");});
  await test("T10 partial: stale revision rejected after another commit",async()=>{const f=fixture();const stale=cp(f.u);await f.launch();const before=f.state();await rejected(()=>f.G.launchOnlineFleet(stale,0,{g:1,s:1,p:3},"attack",{lightFighter:3},{}),"stale revision");eq(f.state(),before,"no second commit");});
  await test("T09 diagnostic: ambiguous acknowledgment leaves local stale",async()=>{const f=fixture();f.mode.fail="lostAck";await rejected(()=>f.launch(),"lost ack");const s=f.state();eq([s.created,s.flights,s.local.fleet.lightFighter,s.remote.fleet.lightFighter],[1,0,10,7],"ambiguity reproduced");});
  // AT05-I03-I01: persistenza locale e blocco; nessun recupero automatico.
  const pending=f=>f.G.ordinaryDepartureStatus(f.u);
  const gate=()=>{let open;const wait=new Promise(r=>open=r);return {open,wait}};
  const until=async condition=>{for(let i=0;i<200;i++){if(condition())return;await Promise.resolve()}throw Error("condizione non raggiunta")};
  await test("I01-01 original dispatch persists ID before transaction, then clears on known success",async()=>{
    const f=fixture();f.mode.beforeCallback=()=>{const p=pending(f);eq(p.operationId,"new1","original ID before tx");eq(p.expectedRevision,2,"revision");eq(f.storageMap.size,1,"durable");ok(f.G.ordinaryCheckpointBlocked(f.u,{ordinary:true,ref:{id:"new1"}}),"forged dispatch blocked")};
    const d=await f.launch();eq(d.id,"new1","same ID");eq(pending(f),null,"known success cleared");eq(JSON.parse([...f.storageMap.values()][0]).status,"settled","durable terminal");eq(f.mode.commits,1,"initial permitted");
    f.mode.beforeCallback=null;
    eq(await f.G.syncPlayerState(f.u,{force:true}),true,"normal sync resumes");
  });
  await test("I01-02 lost ack retained, original ID, no retries or stale saves",async()=>{
    const f=fixture();f.mode.fail="lostAck";const err=await rejected(()=>f.launch(),"lost ack");eq(err.code,"ordinary-departure-pending","typed error");
    const p=pending(f),before=f.state();eq(p.operationId,"new1","retained ID");eq(f.storageMap.size,1,"persisted");f.mode.fail=null;
    await rejected(()=>f.launch(),"no repeat");await rejected(()=>f.launch(own,"deploy",{hephaestusForge:1},{}),"special launch blocked");
    eq(await f.G.syncPlayerState(f.u,{force:true}),false,"forced sync blocked");eq(await f.G.syncPlayerState(cp(f.u),{force:false}),false,"other object blocked");
    eq(f.state(),before,"no changes");eq(f.mode.commits,1,"no duplicate");eq(pending(f),p,"same record");
  });
  await test("I01-03 page reload retains exact request; no dispatch authorization survives",async()=>{
    const f=fixture({versioned:false});f.mode.fail="lostAck";await rejected(()=>f.launch(),"lost ack");const saved=pending(f);eq(saved.expectedRevision,null,"legacy");
    const fresh=fixture({storageMap:f.storageMap,versioned:false});eq(pending(fresh),saved,"same durable ID after reload");
    await rejected(()=>fresh.launch(),"reload launch");eq(await fresh.G.syncPlayerState(fresh.u,{force:true}),false,"reload sync");eq(fresh.mode.commits,0,"no new commit");
  });
  await test("I01-04 pending isolated by account and universe",async()=>{
    const f=fixture();f.mode.fail="lostAck";await rejected(()=>f.launch(),"lost ack");const saved=pending(f);
    const other=fixture({uid:"other",storageMap:f.storageMap});eq(pending(other),null,"other account");await other.launch();eq(other.mode.commits,1,"other account dispatch");
    const universe=fixture({uniId:"other-universe",storageMap:f.storageMap});eq(pending(universe),null,"other universe");await universe.launch();eq(universe.mode.commits,1,"other universe dispatch");
    eq(pending(f),saved,"original unaffected");eq(f.storageMap.size,3,"one marker per account and universe");
  });
  await test("I01-05 storage unavailable before dispatch fails closed",async()=>{
    for(const mode of ["failGet","failSet","dropWrite"]){const f=fixture();f.storageMode[mode]=true;const before=f.state();
      const e=await rejected(()=>f.launch(),mode);eq(e.code,"ordinary-departure-storage",mode);eq(f.state(),before,"no debit");eq(f.mode.commits,0,"no tx commit");eq(f.mode.attempts,0,"no tx start");}
  });
  await test("I01-06 storage corrupt or unreadable blocks checkpoints",async()=>{
    const f=fixture();f.storageMode.failGet=true;eq(await f.G.syncPlayerState(f.u,{force:true}),false,"storage unavailable");
    f.storageMode.failGet=false;f.storageMap.set('universum:ordinary-departure:v1:'+JSON.stringify(["me","u"]),"{bad");
    eq(await f.G.syncPlayerState(f.u,{force:true}),false,"invalid record");await rejected(()=>f.launch(),"corrupt record");eq(f.mode.commits,0,"no writes");
  });
  await test("I01-07 failure persisting terminal marker after confirmed commit remains blocked",async()=>{
    const f=fixture();f.mode.afterCommit=()=>{f.storageMode.failSet=true};await rejected(()=>f.launch(),"terminal marker");eq(f.mode.commits,1,"commit known");eq(pending(f).operationId,"new1","retained");
    f.storageMode.failSet=false;await rejected(()=>f.launch(),"still blocked");eq(await f.G.syncPlayerState(f.u,{force:true}),false,"still blocked sync");eq(f.mode.commits,1,"no duplicate");
  });
  await test("I01-08 prequeued checkpoint blocked at execution",async()=>{
    const f=fixture(),hold=gate(),entered=gate();f.mode.beforeCallback=async()=>{if(f.mode.attempts===1){entered.open();await hold.wait}};
    const first=f.G.syncPlayerState(f.u,{force:true}).catch(e=>e);await entered.wait;
    const queued=f.G.syncPlayerState(f.u,{force:true});const launch=f.launch().catch(e=>e);await until(()=>f.storageMap.size===1);
    f.mode.fail="lostAck";hold.open();const a=await first;eq(a.code,"ordinary-departure-pending","inflight pre-callback blocked");eq(await queued,false,"queued blocked");
    eq((await launch).code,"ordinary-departure-pending","dispatch lost ack");eq(f.mode.attempts,2,"queued did not start tx");eq(f.mode.commits,1,"only original dispatch committed");
  });
  await test("I01-09 already submitted checkpoint precedes dispatch; actual revision persisted",async()=>{
    const f=fixture(),hold=gate(),entered=gate();f.mode.afterCallback=async()=>{if(f.mode.attempts===1){entered.open();await hold.wait}};
    const first=f.G.syncPlayerState(f.u,{force:true});await entered.wait;
    const launch=f.launch();await until(()=>f.storageMap.size===1);eq(pending(f).expectedRevision,2,"reservation revision");
    f.mode.beforeCallback=()=>{if(f.mode.attempts===2)eq(pending(f).expectedRevision,3,"actual dispatch revision")};
    hold.open();eq(await first,true,"prior checkpoint");await launch;eq(f.mode.commits,2,"two authorized commits");eq(pending(f),null,"clear success");
  });
  await test("I01-10 retry internal callback preserves original request",async()=>{
    const f=fixture();f.mode.retry=true;const observed=[];f.mode.beforeCallback=()=>observed.push(pending(f).operationId);await f.launch();eq(observed,["new1","new1"],"stable ID");eq(f.mode.commits,1,"single debit");
  });
  await test("I01-11 unknown commit failure remains pending even with missing fleet",async()=>{
    const f=fixture();f.mode.fail="commit";await rejected(()=>f.launch(),"uncertain");eq(f.state().created,0,"no doc in mock");eq(pending(f).operationId,"new1","no negative inference");
    f.mode.fail=null;await rejected(()=>f.launch(),"no retry");eq(f.mode.commits,0,"no commits");
  });
  await test("I01-12 definitive failure before commit permits new attempt",async()=>{
    const f=fixture();f.mode.fail="create";await rejected(()=>f.launch(),"known precommit");eq(pending(f),null,"definite failure");f.mode.fail=null;await f.launch();eq(f.mode.commits,1,"new attempt");
  });
  await test("I01-13 undefined confirmation remains pending",async()=>{
    const f=fixture();f.G.syncPlayerState=async()=>undefined;await rejected(()=>f.launch(),"no confirmation");eq(pending(f).operationId,"new1","retained");
  });
  await test("I01-14 authorization revoked after uncertain dispatch",async()=>{
    const f=fixture(),original=f.G.syncPlayerState;let options;
    f.G.syncPlayerState=(u,o)=>{options=o;return original(u,o)};f.mode.fail="lostAck";await rejected(()=>f.launch(),"lost");
    f.mode.fail=null;await rejected(()=>original(f.u,options),"same dispatch no longer authorized");eq(f.mode.commits,1,"no re-dispatch");
  });
  // I05: terminal receipts and actual E recovery path.
  const uncertain=async (mode='lostAck',versioned=true)=>{const f=fixture({recovery:true,versioned});f.mode.fail=mode;await rejected(()=>f.launch(),mode);f.mode.fail=null;return f;};
  const installed=f=>f.W.UniversumUI.state.currentUniverse;
  const verify=(f,options={})=>f.G.verifyOrdinaryDeparture(installed(f),options);
  const receipt=f=>f.store.get(f.player).ordinaryDispatchReceipt;
  await test("I05-01 commit receipt atomic; normal checkpoint acknowledges and preserves",async()=>{
    const f=fixture({recovery:true});const d=await f.launch();eq(receipt(f).operationId,d.id,"receipt ID");eq(receipt(f).status,"committed","terminal");eq(receipt(f).terminalRevision,3,"terminal revision");eq(receipt(f).acknowledged,false,"initial receipt protected");eq(f.mode.commits,1,"one dispatch commit");await f.G.syncPlayerState(f.u,{force:true});eq(receipt(f).acknowledged,true,"later checkpoint acknowledgement");eq(receipt(f).operationId,d.id,"preserved receipt");
  });
  await test("I05-02 lost ack, actual E recovers once, no new debit",async()=>{
    const f=await uncertain();const id=pending(f).operationId,old=f.u;eq(receipt(f).operationId,id,"same ID");const result=await verify(f);eq(result,{status:"committed",operationId:id},"verified result");eq(installed(f).planets[0].fleet.lightFighter,7,"authoritative stock");eq(installed(f).planets[0].resources,debit,"authoritative resources");eq(installed(f).fleetsInFlight.length,1,"mission recovered");eq(pending(f),null,"pending cleared");eq(await f.G.syncPlayerState(old,{force:true}),false,"retired state blocked");eq(f.mode.commits,1,"no repeated commit");eq(await f.G.syncPlayerState(installed(f),{force:true}),true,"fresh checkpoint resumes");eq(receipt(f).acknowledged,true,"receipt acknowledged");
  });
  await test("I05-03 completed and deleted fleet still provable after full reload",async()=>{
    const f=await uncertain();const id=pending(f).operationId;f.store.delete(f.fleets+id);
    const reload=fixture({recovery:true,storageMap:f.storageMap,sharedStore:f.store,counter:f.counter});const result=await verify(reload);eq(result.operationId,id,"persisted ID");eq(result.status,"committed","receipt proof");eq(installed(reload).fleetsInFlight.length,0,"no resurrected mission");eq(installed(reload).planets[0].fleet.lightFighter,7,"no second debit");eq(reload.mode.commits,0,"read-only recovery");
  });
  await test("I05-04 absent fleet and receipt do not unlock",async()=>{const f=await uncertain("commit");await rejected(()=>verify(f),"no positive proof");eq(pending(f).operationId,"new1","still pending");eq(f.mode.commits,0,"no cancellation without explicit action");});
  await test("I05-05 explicit fenced cancellation yields terminal negative without debit",async()=>{const f=await uncertain("commit");const before=cp(f.store.get(f.planets+origin));const result=await verify(f,{cancel:true});eq(result.status,"cancelled","negative terminal");eq(receipt(f).status,"cancelled","receipt");eq(receipt(f).terminalRevision,3,"barrier");eq(f.store.get(f.planets+origin),before,"stock unchanged");eq(f.state().created,0,"no mission");eq(installed(f).serviceRevision,3,"fresh revision");eq(pending(f),null,"safe release");});
  await test("I05-06 cancellation lost ack: retain request, later verify terminal",async()=>{const f=await uncertain("commit");f.mode.fail="lostAck";await rejected(()=>verify(f,{cancel:true}),"lost cancellation ack");eq(receipt(f).status,"cancelled","barrier committed");eq(pending(f).operationId,"new1","retained");f.mode.fail=null;eq((await verify(f)).status,"cancelled","terminal recovered");eq(f.mode.commits,1,"no duplicate barrier");});
  await test("I05-07 changed revision not evidence of cancellation",async()=>{const f=await uncertain("commit");f.store.get(f.player).serviceRevision++;await rejected(()=>verify(f,{cancel:true}),"revision changed");eq(pending(f).operationId,"new1","still pending");eq(receipt(f),undefined,"no fabricated negative");});
  await test("I05-08 replaced profile does not permit cancellation",async()=>{const f=await uncertain("commit");f.store.get(f.player).joinedAt=2;await rejected(()=>verify(f,{cancel:true}),"profile recreated");eq(pending(f).operationId,"new1","still pending");});
  await test("I05-09 legacy commit receipt recoverable; legacy negative remains uncertain",async()=>{const f=await uncertain("lostAck",false);eq(receipt(f).terminalRevision,null,"legacy terminal revision");f.store.delete(f.fleets+"new1");eq((await verify(f)).status,"committed","legacy positive");const n=await uncertain("commit",false);await rejected(()=>verify(n,{cancel:true}),"legacy no fence");eq(pending(n).operationId,"new1","legacy blocked");});
  await test("I05-10 read failure, cache and write metadata do not unlock",async()=>{const f=await uncertain();f.mode.readFail=true;await rejected(()=>verify(f),"server failure");f.mode.readFail=false;f.mode.cache=f.player;await rejected(()=>verify(f),"cache");f.mode.cache=null;f.mode.pendingWrite=f.player;await rejected(()=>verify(f),"pending metadata");eq(pending(f).operationId,"new1","same ID");eq(f.mode.commits,1,"no repeated dispatch");});
  await test("I05-11 mismatched proof or contradictory cancelled receipt rejected",async()=>{const f=await uncertain();receipt(f).originKey="bad";await rejected(()=>verify(f),"wrong origin");receipt(f).originKey=origin;receipt(f).status="cancelled";await rejected(()=>verify(f),"fleet contradicts cancellation");eq(pending(f).operationId,"new1","retained");});
  await test("I05-12 failed install or updater suppression retains pending",async()=>{for(const installFail of ['throw','skip','partial']){const f=await uncertain();f.mode.installFail=installFail;await rejected(()=>verify(f),installFail);eq(pending(f).operationId,"new1","retained");eq(await f.G.syncPlayerState(installed(f),{force:true}),false,"still blocked");f.mode.installFail=null;eq((await verify(f)).status,"committed","retry succeeds");}});
  await test("I05-13 duplicate verification and account switch",async()=>{const f=await uncertain(),hold=gate(),entered=gate();f.mode.beforeCallback=async()=>{entered.open();await hold.wait};const first=verify(f).catch(e=>e);await entered.wait;await rejected(()=>verify(f),"busy");f.auth.uid="other";hold.open();ok((await first) instanceof Error,"old account not installed");f.auth.uid="me";eq(pending(f).operationId,"new1","original still pending");});
  await test("I05-14 previous unacknowledged receipt cannot be overwritten without proof",async()=>{const f=fixture({recovery:true});await f.launch();const noStorage=fixture({recovery:true,sharedStore:f.store,counter:f.counter});noStorage.u.serviceRevision=3;await rejected(()=>noStorage.launch(),"protected slot");eq(receipt(f).operationId,"new1","receipt not replaced");eq(noStorage.mode.commits,0,"no new commit");const next=await f.launch();eq(next.id,"new3","known local receipt acknowledged separately before replacement");eq(f.store.get(f.root+"/ordinaryDispatchOps/new1").receipt.operationId,"new1","old terminal proof survives");eq(receipt(f).operationId,next.id,"one receipt slot");});
  await test("I05-15 recovery local storage failure keeps original request",async()=>{const f=await uncertain();f.storageMode.failSet=true;await rejected(()=>verify(f),"storage error");eq(pending(f).operationId,"new1","retained");f.storageMode.failSet=false;eq((await verify(f)).status,"committed","retry safe");});
  await test("I05-16 old I01 pending: only positive fleet proof releases",async()=>{const f=await uncertain();const key=[...f.storageMap.keys()][0];const p=JSON.parse(f.storageMap.get(key));delete p.protocol;delete p.armed;delete p.profileJoinedAt;delete p.previousReceiptId;f.storageMap.set(key,JSON.stringify(p));delete f.store.get(f.player).ordinaryDispatchReceipt;const reload=fixture({recovery:true,storageMap:f.storageMap,sharedStore:f.store,counter:f.counter});eq((await verify(reload)).status,"committed","old proof via fleet");});
  await test("I05-17 late original commit fenced by terminal cancellation",async()=>{const f=fixture({recovery:true}),hold=gate(),entered=gate();f.mode.afterCallback=async()=>{entered.open();await hold.wait};const original=f.launch().catch(e=>e);await entered.wait;const reload=fixture({recovery:true,storageMap:f.storageMap,sharedStore:f.store,counter:f.counter});eq((await verify(reload,{cancel:true})).status,"cancelled","barrier committed first");hold.open();ok((await original) instanceof Error,"old transaction rejected on changed read");eq(f.state().created,0,"no late fleet");eq(f.store.get(f.planets+origin).fleet.lightFighter,10,"no late debit");eq(receipt(f).status,"cancelled","terminal unchanged");});
  await test("I05-18 verify in lobby guarded; active change prevents stale install",async()=>{const f=await uncertain();f.W.UniversumUI.state.currentUniverse=null;f.W.UniversumUI.state.isMultiplayerMode=false;let current=true;const hold=gate(),entered=gate();f.mode.beforeCallback=async()=>{entered.open();await hold.wait};const first=f.G.verifyOrdinaryDeparture({id:f.u.id},{isCurrent:()=>current}).catch(e=>e);await entered.wait;current=false;hold.open();ok((await first) instanceof Error,"obsolete lobby entry rejected");eq(f.W.UniversumUI.state.currentUniverse,null,"no stale install");eq(pending(f).operationId,"new1","retained");f.mode.beforeCallback=null;eq((await f.G.verifyOrdinaryDeparture({id:f.u.id},{isCurrent:()=>true})).status,"committed","current lobby recovery");});
  await test("B/C01 direct rename, recall, hangar blocked before writes",async()=>{
    const f=fixture();f.mode.fail="lostAck";await rejected(()=>f.launch(),"lost ack");const before=JSON.stringify([...f.store]);
    await rejected(()=>f.G.renameOnlinePlanet(f.u.id,f.p.coords,"changed"),"rename");
    await rejected(()=>f.G.renameOnlineMoon(f.u.id,f.p.coords,"changed"),"moon");
    await rejected(()=>f.G.recallOnlineFleet(f.u,"new1"),"recall");
    await rejected(()=>f.G.changeOnlineMothershipHangar(f.u,0,"hangar1",1),"hangar");
    eq(JSON.stringify([...f.store]),before,"no direct writes");
  });
  await test("B/C02 admitted direct mutation excludes ordinary dispatch until release",async()=>{
    const f=fixture();const release=f.G.beginOrdinaryMutation(f.u);await rejected(()=>f.launch(),"busy direct mutation");eq(f.mode.commits,0,"no commit");eq(pending(f),null,"no pending record");release();release();await f.launch();eq(f.mode.commits,1,"normal dispatch resumes");
  });
  await test("B/C03 normal direct rename still works",async()=>{
    const f=fixture();await f.G.renameOnlinePlanet(f.u.id,f.p.coords,"changed");eq(f.store.get(f.planets+origin).name,"changed","normal rename");await f.launch();eq(f.mode.commits,1,"lock released");
  });
  await test("B/C04 ordinary join cannot bypass pending recovery",async()=>{
    const f=fixture({recovery:true});f.mode.fail="lostAck";await rejected(()=>f.launch(),"lost ack");const before=JSON.stringify([...f.store]);await rejected(()=>f.G.joinOnlineUniverse(f.u.id),"ordinary join");eq(JSON.stringify([...f.store]),before,"no normal join writes");
  });
  await test("I04A preflight admission blocks before the first server read",async()=>{
    const f=fixture(),hold=gate(),entered=gate();f.mode.beforeGet=async path=>{if(path===f.planets+origin){entered.open();await hold.wait;}};
    const first=f.launch();await entered.wait;ok(pending(f).admissionOnly,"visible early reservation");ok(f.G.ordinaryDepartureBusy(f.u),"busy");
    await rejected(()=>f.launch(),"double click before fleet id");await rejected(()=>f.G.renameOnlinePlanet(f.u.id,f.p.coords,"changed"),"direct mutation blocked");eq(await f.G.syncPlayerState(f.u,{force:true}),false,"checkpoint blocked");
    eq(f.storageMap.size,0,"no durable request before ID");f.mode.beforeGet=null;hold.open();await first;eq(f.mode.commits,1,"one commit");eq(pending(f),null,"admission released");
  });
  const oldJournalKey=(uid,uni,id)=>'universum.at05.v1:'+JSON.stringify([uid,uni])+':'+id;
  await test("Profonda journal migration: stable ID, positive proof, no redispatch",async()=>{
    const f=await uncertain();const record=pending(f),key=oldJournalKey('me','u',record.operationId);
    f.storageMap.clear();f.storageMap.set(key,JSON.stringify({id:record.operationId,originKey:record.originKey,revision:record.expectedRevision}));
    const reload=fixture({recovery:true,storageMap:f.storageMap,sharedStore:f.store,counter:f.counter});
    eq(pending(reload).operationId,record.operationId,"old ID");ok(!f.storageMap.has(key),"legacy copy removed only after new storage");
    eq((await verify(reload)).status,"committed","positive proof");eq(f.state().created,1,"no duplicate");eq(reload.mode.commits,0,"read-only recovery");
  });
  await test("Profonda journal migration: missing proof cannot cancel",async()=>{
    const f=fixture({recovery:true});const key=oldJournalKey('me','u','old1');f.storageMap.set(key,JSON.stringify({id:'old1',originKey:origin,revision:2}));
    eq(pending(f).operationId,'old1',"original ID");await rejected(()=>verify(f,{cancel:true}),"legacy cannot cancel");await rejected(()=>verify(f),"no positive proof");eq(f.mode.commits,0,"no writes");
  });
  await test("Profonda journal: failed persistent migration retains legacy record",async()=>{
    const f=fixture();const key=oldJournalKey('me','u','old1');f.storageMap.set(key,JSON.stringify({id:'old1',originKey:origin,revision:2}));f.storageMode.failSet=true;
    await rejected(()=>f.launch(),"storage blocked");ok(f.storageMap.has(key),"old record retained");eq(f.mode.commits,0,"no commit");f.storageMode.failSet=false;eq(pending(f).operationId,'old1',"recovered ID");
  });
  await test("Profonda journal: multiple records kept, other scope independent",async()=>{
    const f=fixture();for(const id of ['old1','old2'])f.storageMap.set(oldJournalKey('me','u',id),JSON.stringify({id,originKey:origin,revision:2}));
    await rejected(()=>f.launch(),"ambiguous records");eq(f.storageMap.size,2,"no lost journal");eq(pending(f).operationId,"old1","first pending");const g=fixture({uid:'other',storageMap:f.storageMap});await g.launch();eq(g.mode.commits,1,"other account independent");
  });
  await test("Profonda journal: two committed legacy requests recovered sequentially",async()=>{
    const f=await uncertain();const first=pending(f),doc=cp(f.store.get(f.fleets+first.operationId));
    delete f.store.get(f.player).ordinaryDispatchReceipt;f.store.delete(f.root+'/ordinaryDispatchOps/'+first.operationId);
    f.store.get(f.player).serviceRevision=4;f.store.set(f.fleets+'old2',doc);f.store.get(f.planets+origin).fleet.lightFighter=4;
    f.storageMap.clear();for(const [id,revision] of [[first.operationId,2],['old2',3]])f.storageMap.set(oldJournalKey('me','u',id),JSON.stringify({id,originKey:origin,revision}));
    const reload=fixture({recovery:true,storageMap:f.storageMap,sharedStore:f.store,counter:f.counter});
    eq((await verify(reload)).operationId,first.operationId,"first proof");eq(pending(reload).operationId,'old2',"second retained");
    eq((await verify(reload)).operationId,'old2',"second proof");eq(pending(reload),null,"all settled");eq(reload.mode.commits,0,"no duplicate or debit");eq(installed(reload).planets[0].fleet.lightFighter,4,"stock authoritative");
  });
  await test("Profonda journal: invalid modern terminal cannot erase legacy request",async()=>{
    const f=fixture(),old=oldJournalKey('me','u','old1'),modern='universum:ordinary-departure:v1:'+JSON.stringify(['me','u']);
    f.storageMap.set(old,JSON.stringify({id:'old1',originKey:origin,revision:2}));
    f.storageMap.set(modern,JSON.stringify({accountUid:'me',universeId:'u',operationId:'old1',originKey:origin,expectedRevision:2,status:'settled'}));
    await rejected(()=>f.launch(),"invalid terminal");ok(f.storageMap.has(old),"legacy record retained");eq(f.mode.commits,0,"no commit");
  });
  await test("Profonda session: callback from retired account cannot checkpoint",async()=>{
    const f=fixture();f.G.isOnlineSessionCurrent=()=>false;await rejected(()=>f.launch(),"retired session");eq(await f.G.syncPlayerState(f.u,{force:true}),false,"checkpoint blocked");eq(f.mode.commits,0,"no writes");
  });
  return results;
}
const root = path.join(__dirname, '..');
runTests(...['fleet-control.js','sync.js','universes.js','galattiche.js'].map(file=>fs.readFileSync(path.join(root,'modules/online',file),'utf8'))).then(results=>{for(const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.error?': '+r.error:''));if(results.some(r=>!r.pass)) process.exitCode=1;}).catch(e=>{console.error(e);process.exitCode=1;});
