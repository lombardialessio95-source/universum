/** UNIVERSUM / modules/online/sync.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';
  const G = window.__UniversumMPModules;
  const { SYNC_MIN_INTERVAL_MS, SYSTEM_CACHE_TTL_MS, _INBOX_RES_KEYS, _syncLastByUni, _systemCache, _systemPending } = window.__UniversumMPVariables;
  // Bridge lazy per le funzioni definite negli altri moduli.
  const _cacheGet = (...args) => G._cacheGet(...args);
  const _mpNotifyError = (...args) => G._mpNotifyError(...args);
  const coordsToKey = (...args) => G.coordsToKey(...args);
  const generatePlanetSpecs = (...args) => G.generatePlanetSpecs(...args);
  const getAuth = (...args) => G.getAuth(...args);
  const getDB = (...args) => G.getDB(...args);



  // The aggregate inbox still carries every debit. A local projection may
  // consume the timed part earlier, exactly once, at the validated event time.
  const appliedOccupationEvents = new WeakMap();
  function occupationEventMillis(at) {
    // Firestore Timestamp in a live snapshot, or its JSON-cloned form in
    // the local model. Older test/fixture records used integer epoch ms.
    if (Number.isSafeInteger(at)) return at;
    if (typeof at?.toMillis==='function') return Math.floor(at.toMillis());
    if (Number.isSafeInteger(at?.seconds) && Number.isInteger(at?.nanoseconds) &&
        at.nanoseconds>=0 && at.nanoseconds<1000000000) {
      return at.seconds*1000+Math.floor(at.nanoseconds/1000000);
    }
    return NaN;
  }
  function occupationResourceEvents(planet) {
    const source=planet.inbox?.occupationEvents;
    if (source===undefined) return [];
    if (!source || typeof source!=='object' || Array.isArray(source)) throw conflict();
    const sums={metal:0,crystal:0,deuterium:0};
    const entries=Object.entries(source).map(([id,e])=>{
      const at=occupationEventMillis(e?.at);
      if (!id || !e || Object.keys(e).length!==2 || !Number.isSafeInteger(at) || at<=0 ||
          !e.resources || Object.keys(e.resources).length!==_INBOX_RES_KEYS.length) throw conflict();
      const resources={};
      for (const k of _INBOX_RES_KEYS) {
        const d=e.resources[k];
        if (!Number.isSafeInteger(d) || d>0 || !Number.isSafeInteger(sums[k]-d)) throw conflict();
        resources[k]=d;
        sums[k]-=d;
      }
      return {id,at,resources};
    });
    for (const k of _INBOX_RES_KEYS) {
      const booked=planet.inbox.occupationDebits?.[k] ?? 0;
      const net=planet.inbox.resources?.[k] ?? 0;
      if (!Number.isSafeInteger(booked) || booked<sums[k] || !Number.isSafeInteger(net)) throw conflict();
    }
    return entries.sort((a,b)=>a.at-b.at || (a.id<b.id ? -1 : a.id>b.id ? 1 : 0));
  }
  function applyOccupationResourceEvent(planet,e) {
    for (const k of _INBOX_RES_KEYS) {
      const before=planet.resources[k];
      const next=before+e.resources[k];
      if (!Number.isFinite(before) || before<0 || next < -1e-8) throw conflict();
    }
    for (const k of _INBOX_RES_KEYS) planet.resources[k]=Math.max(0,planet.resources[k]+e.resources[k]);
    if (!appliedOccupationEvents.has(planet)) appliedOccupationEvents.set(planet,new Map());
    appliedOccupationEvents.get(planet).set(e.id,e);
  }
  function pendingOccupationInbox(p,data,inbox) {
    const applied=appliedOccupationEvents.get(p);
    const persisted=occupationResourceEvents(data);
    if ((applied?.size ?? 0)!==persisted.length) throw conflict();
    if (!persisted.length) return inbox;
    inbox.resources ||= {};
    for (const e of persisted) {
      const original=applied.get(e.id);
      if (original?.at!==e.at || _INBOX_RES_KEYS.some(k=>original.resources[k]!==e.resources[k])) throw conflict();
      for (const k of _INBOX_RES_KEYS) {
        const remaining=(inbox.resources[k] ?? 0)-e.resources[k];
        if (!Number.isSafeInteger(remaining)) throw conflict();
        inbox.resources[k]=remaining;
      }
    }
    return inbox;
  }

  function calculateLiveResources(planetDoc, speed = 10, recovery = null) {
    if (!planetDoc) return planetDoc;
    const now = recovery?.now ?? Date.now();
    const last = Number(planetDoc.lastUpdated || now);
    const elapsedHours = Math.max(0, (now - last) / 3600000);
    const events=occupationResourceEvents(planetDoc);
    const fixedNpc=events.length && planetDoc.isNpc===true && planetDoc.growthEnabled===false;
    if (events.length && (events.at(-1).at>now || (!fixedNpc &&
        (!Number.isSafeInteger(planetDoc.lastUpdated) || planetDoc.lastUpdated<=0 || events[0].at<last)))) throw conflict();
    const cloned = Object.assign({}, planetDoc, {
      resources: Object.assign({ metal: 0, crystal: 0, deuterium: 0 }, planetDoc.resources || {})
    });
    if ((elapsedHours > 0 || events.length) && !fixedNpc && window.UniversumEngine?.getPlanetProduction) {
      const active = window.UniversumUI?.state?.currentUniverse;
      const ownUid = window.fbAuth?.currentUser?.uid;
      // Use the ordinary economic inputs; the sole change is the timed debit.
      const researches = recovery ? recovery.researches : cloned.researches || (ownUid && cloned.ownerUid === ownUid && active?.researches) || {};
      const engine=window.__UniversumEngineModules;
      const model={speed,creativeMode:false,researches};
      if (recovery?.production) engine.trackProduction(model,recovery.production);
      const run=elapsedMs=>window.__UniversumEngineModules.advancePlanetResources(cloned,model,elapsedMs/1000);
      if (!events.length) run(elapsedHours*3600000);
      else {
        let start=last;
        for (const event of events) {
          run(event.at-start);
          applyOccupationResourceEvent(cloned,event);
          start=event.at;
        }
        run(now-start);
      }
      cloned.resources.metal=Math.floor(cloned.resources.metal);
      cloned.resources.crystal=Math.floor(cloned.resources.crystal);
      cloned.resources.deuterium=Math.max(0,Math.floor(cloned.resources.deuterium));
    } else if (fixedNpc) {
      for (const event of events) applyOccupationResourceEvent(cloned,event);
    } else if (events.length) throw conflict();

    cloned.lastUpdated = now;
    return cloned;
  }


  // Inventario logico dell'impero: una classe ha lo stesso peso ovunque
  // si trovi. Nessuna normalizzazione o modifica del salvataggio per i punti.
  function computePointBreakdown(universeObj, {online=Number.isSafeInteger(universeObj.serviceRevision),uid=null} = {}) {
    const Data = window.UniversumData;
    const ships = Object.create(null), defenses = Object.create(null);
    let buildingPts = 0, researchPts = 0;
    const add = (counts,id,qty) => {
      const n = Number(qty);
      if (Number.isSafeInteger(n) && n > 0) counts[id] = (counts[id] || 0) + n;
    };
    const units = (counts,map) => {
      for (const [id,n] of Object.entries(map || {})) add(counts,id,n);
    };
    const levels = map => Object.values(map || {}).reduce((n,lv)=>n+(Number(lv) || 0),0);
    // È un alias di salvataggio, non un secondo edificio.
    const buildingLevels = map => levels(map) -
      (map?.deuteriumSynth !== undefined ? (Number(map.deuteriumSynthesizer) || 0) : 0);
    const hangars = (stock,manifest) => {
      // I vettori sono già in stock. Il manifesto aggiunge solo gli imbarcati.
      // Un manifesto storico mancante è vuoto; non fabbricare ID o caccia.
      if (!Array.isArray(manifest)) return;
      const n = Number(stock?.mothership || 0);
      if (!Number.isSafeInteger(n) || n < 1 || manifest.length > n) return;
      const seen = new Set();
      for (const h of manifest) {
        if (!h || typeof h.id !== 'string' || seen.has(h.id)) continue;
        seen.add(h.id);
        if (Number.isSafeInteger(h.fighters) && h.fighters>=0 && h.fighters<=50) add(ships,'lightFighter',h.fighters);
      }
    };
    for (const p of universeObj.planets || []) {
      buildingPts += 150 * (buildingLevels(p.buildings) + levels(p.moon?.buildings));
      units(ships,p.fleet);
      units(defenses,p.defenses);
      hangars(p.fleet,p.mothershipHangars);
      const dock = p.bacinoSpaziale;
      if (dock?.status === 'active') {
        add(ships,'invictus',dock.invictusActive);
        const c = dock.crepuscolo;
        // inMission è un riferimento alla nave in viaggio, non una seconda nave.
        if (c?.status === 'active' || (['repairing','stopped'].includes(c?.status) &&
            (c.projectKind === 'battle' || c.repairKind === 'battle'))) add(ships,'crepuscolo',1);
      }
    }
    for (const g of universeObj.galattiche || []) {
      if (g.destroyed) continue;
      units(ships,g.orbitingFleet);
      units(defenses,g.defenses);
      hangars(g.orbitingFleet,g.mothershipHangars);
    }
    const seenFlights = new Set();
    for (const f of universeObj.fleetsInFlight || []) {
      if (!f || f.resolved || f.status === 'completed' || (uid && f.attackerUid !== uid)) continue;
      if (f.id && seenFlights.has(f.id)) continue;
      if (f.id) seenFlights.add(f.id);
      const stock = online ? (f.ships || f.fleet) : (f.fleet || f.ships);
      units(ships,stock);
      hangars(stock,f.carrierHangars);
    }
    // Gli assedi offline sono rimossi da fleetsInFlight al loro arrivo.
    // Online lo stesso stato rimane nel documento flotta: non sommarlo due volte.
    if (!online) for (const siege of universeObj.activeSieges || []) {
      units(ships,siege.ships);
      hangars(siege.ships,siege.carrierHangars);
    }
    if (['travelling','limbo'].includes(universeObj.crepuscoloLimbo?.status)) add(ships,'crepuscolo',1);
    researchPts = 350 * levels(universeObj.researches);
    const score = (counts,catalog) => Object.entries(counts).reduce((pts,[id,n])=>{
      const cost = catalog?.[id]?.cost;
      return pts + (cost ? Math.floor(((cost.metal + cost.crystal + cost.deuterium) / 1000) * n) : 0);
    },0);
    const fleetPts = score(ships,Data?.SHIPS), defensePts = score(defenses,Data?.DEFENSES);
    return {buildingPts,researchPts,fleetPts,defensePts,total:buildingPts+researchPts+fleetPts+defensePts};
  }

  function computePlayerPoints(universeObj,options) {
    return computePointBreakdown(universeObj,options).total;
  }


  function _applyUnitDelta(base, delta) {
    const out = Object.assign({}, base || {});
    for (const [id, d] of Object.entries(delta || {})) {
      const n = Number(d || 0);
      if (!n) continue;
      out[id] = Math.max(0, Math.floor(Number(out[id] || 0) + n));
    }
    return out;
  }


  const clone = value => JSON.parse(JSON.stringify(value));
  const appliedEvents = new WeakMap();
  // Solo ID già osservati dalle letture di ingresso/listener esistenti o da
  // un checkpoint confermato. Il registro è locale alla sessione e si svuota
  // con essa; non introduce query, listener o documenti persistenti.
  const pointRosters = new WeakMap();
  function recordPointFleetSnapshot(u, snapshot) {
    const roster = pointRosters.get(u) || {ids:new Set(), complete:false};
    for (const d of snapshot.docs || []) roster.ids.add(d.id);
    if (snapshot.metadata?.fromCache === false && !snapshot.metadata.hasPendingWrites) roster.complete=true;
    pointRosters.set(u,roster);
  }
  function pointFleetId(id) { return typeof id==='string' && id.length>0 && !id.includes('/'); }
  function ownActivePointFlight(data,uid) {
    return data && data.attackerUid===uid && !data.resolved && data.status!=='completed';
  }
  async function pointFlightsAtCheckpoint(tx, uniRef, u, uid, checked, newFlights) {
    const roster = pointRosters.get(u);
    // Senza una lista server iniziale il punteggio resta quello confermato.
    // Non pagare letture che non possono ancora produrre un totale affidabile.
    if (roster?.complete===false) return {flights:newFlights,readIds:[],activeIds:new Set(newFlights.map(f=>f.id)),complete:false};
    const ids = new Set(roster?.ids || []);
    for (const f of u.fleetsInFlight || []) {
      if ((!f.attackerUid || f.attackerUid===uid) && !f.resolved && f.status!=='completed' && pointFleetId(f.id)) ids.add(f.id);
    }
    for (const [id,snap] of checked) if (ownActivePointFlight(snap.data(),uid)) ids.add(id);
    const created = new Set(newFlights.map(f=>f.id));
    const readIds = [...ids].filter(id=>pointFleetId(id) && !created.has(id));
    // Letture puntuali necessarie: la lista del radar può essere obsoleta
    // proprio mentre una flotta viene accreditata nella inbox del pianeta.
    const docs = await Promise.all(readIds.map(id=>checked.get(id) || tx.get(uniRef.collection('fleets').doc(id))));
    const flights = docs.filter(d=>d.exists && ownActivePointFlight(d.data(),uid)).map(d=>({...d.data(),id:d.id}));
    flights.push(...newFlights);
    return {flights,readIds,activeIds:new Set(flights.map(f=>f.id)),complete:roster?.complete!==false};
  }
  function confirmPointFlights(u, result) {
    if (!result) return;
    const roster = pointRosters.get(u) || {ids:new Set(),complete:result.complete};
    for (const id of result.readIds) roster.ids.delete(id);
    for (const id of result.activeIds) roster.ids.add(id);
    pointRosters.set(u,roster);
  }
  const checkpoints = new WeakMap();
  const lunarActions = new WeakSet();
  function recordServiceEvent(upd, before, fleet, resources = {}, defenses = {}, previous = {}, hangarOp = null, battleId = null) {
    const services = window.UniversumServices;
    const economic = services?.ids.some(id=>before?.[id] || fleet[id]);
    if (!economic && !fleet.mothership) return;
    if (![fleet,resources,defenses].some(map=>Object.values(map).some(Number))) return;
    let at = Date.now(), order = 0;
    for (const event of Object.values(previous || {})) {
      at = Math.max(at,event.at);
      order = Math.max(order,event.order || 0);
    }
    const ordinal = order+1;
    const key = battleId ? 'occ_' + battleId : hangarOp ? 'hs_' + hangarOp.kind + '_' + hangarOp.id : services.uid();
    if (previous?.[key]) throw conflict();
    const event = economic ? {at,order:ordinal,fleet,resources,defenses}
      : {at,order:ordinal,fleet:{mothership:fleet.mothership},chronologyOnly:true};
    if (fleet.mothership) event.hangarOp = hangarOp || {kind:'stock'};
    upd['inbox.serviceEvents.' + key] = event;
  }

  const hangarMap = kind => kind === 'return' ? 'hangarReturns' : 'hangarLosses';
  function hangarPlan(inbox) {
    const events = Object.entries(inbox?.serviceEvents || {});
    const claimed = {hangarReturns:new Set(),hangarLosses:new Set()};
    const plan = new Map();
    function attach(key, op, delta) {
      if (!op) return;
      if (op.kind === 'stock') { plan.set(key,{kind:'stock'}); return; }
      if (op.kind !== (delta > 0 ? 'return' : 'loss') || !delta) throw conflict();
      const map = hangarMap(op.kind), items = inbox[map]?.[op.id];
      if (!Array.isArray(items) || items.length !== Math.abs(delta) || claimed[map].has(op.id)) throw conflict();
      claimed[map].add(op.id);
      plan.set(key,{kind:op.kind,id:op.id,items});
    }
    for (const [key,event] of events) if (event.hangarOp) attach(key,event.hangarOp,event.fleet?.mothership);
    // Non inferire movimenti con manifesto quando il saldo in inbox
    // mostra anche variazioni Madre non registrate nella cronologia.
    const legacy = events.filter(([,event])=>!event.hangarOp && event.fleet?.mothership);
    const ledgerDelta = events.reduce((n,[,event])=>n+Number(event.fleet?.mothership || 0),0);
    for (const [key,event] of legacy) {
      const delta = event.fleet.mothership;
      const kind = delta > 0 ? 'return' : 'loss', map = hangarMap(kind);
      const candidates = Object.entries(inbox?.[map] || {}).filter(([id])=>!claimed[map].has(id));
      if (!candidates.length) continue;
      const compatible = candidates.filter(([,items])=>items.length===Math.abs(delta));
      if (ledgerDelta!==Number(inbox.fleet?.mothership || 0) || compatible.length!==1 ||
          legacy.filter(([,other])=>other.fleet.mothership===delta).length!==1) throw conflict();
      attach(key,{kind,id:compatible[0][0]},delta);
    }
    return plan;
  }

  function applyServiceEvent(u, p, key, event, op, at, services) {
    const previous = Number(p.fleet?.mothership || 0);
    if (op?.kind==='loss') {
      // Un riferimento assente non è una seconda perdita da applicare:
      // può indicare una ricevuta storica senza ordine o un ID ambiguo.
      const ids = new Set(window.UniversumHangars.normalizePlanet(p).map(h=>h.id));
      if (new Set(op.items).size!==op.items.length || op.items.some(id=>!ids.has(id))) throw conflict();
    }
    for (const part of ['fleet','defenses']) p[part] = _applyUnitDelta(p[part],event[part]);
    if (op && op.kind !== 'stock') {
      window.UniversumHangars.applyInbox(p,{[hangarMap(op.kind)]:{[op.id]:op.items}},previous);
    }
    for (const [k,n] of Object.entries(event.resources || {})) p.resources[k] = Math.max(0,(p.resources[k] || 0)+n);
    if (!event.chronologyOnly) services.settlePlanet(u,p,at);
    const applied = appliedEvents.get(p) || {};
    applied[key] = {event,op};
    appliedEvents.set(p,applied);
  }
  function restoreServices(u, planets, player, now = Date.now(), {production=null} = {}) {
    const engine = window.UniversumEngine;
    const services = window.UniversumServices;
    const events = planets.flatMap(p=>Object.entries(p.inbox?.serviceEvents || {}).map(([key,event])=>({p,key,event})));
    const timed=planets.flatMap(p=>occupationResourceEvents(p).map(event=>({p,key:event.id,event,timed:true})));
    if (!engine || !services || (!events.some(({event})=>!event.chronologyOnly) && !services.hasServices({planets}))) {
      u.planets = planets.map(p=>{
        const local=calculateLiveResources(p,u.speed,{now,researches:u.researches || {},production});
        window.__UniversumGalaxyModules?.settleRaiderConstruction?.(local,now);
        return local;
      });
      return;
    }
    const plans = new Map(planets.map(p=>[p,hangarPlan(p.inbox)]));
    for (const p of planets) {
      appliedEvents.set(p,{});
      appliedOccupationEvents.delete(p);
    }
    u.planets = planets;
    u.lastSeen = player.serviceCheckpoint || Math.min(now,...planets.map(p=>Number(p.lastUpdated) || now));
    if (timed.some(({p,event})=>!Number.isSafeInteger(p.lastUpdated) || p.lastUpdated<=0 ||
        event.at<Math.max(p.lastUpdated,u.lastSeen) || event.at>now)) throw conflict();
    const between = [];
    function apply(item, at) {
      const {p,key,event} = item;
      if (item.timed) applyOccupationResourceEvent(p,event);
      else applyServiceEvent(u,p,key,event,plans.get(p).get(key),at,services);
    }
    window.__UniversumEngineModules?.trackProduction?.(u,production);
    try {
      for (const item of [...events,...timed].sort((a,b)=>a.event.at-b.event.at ||
          Number(!!a.timed)-Number(!!b.timed) || (a.event.order || 0)-(b.event.order || 0) || a.key.localeCompare(b.key))) {
        if (!item.timed && item.event.chronologyOnly) { between.push(item); continue; }
        const at = Math.min(now,Math.max(u.lastSeen,item.event.at));
        engine.processOfflineProgress(u,at);
        // I movimenti delle sole Madri non introducono intervalli economici.
        for (const move of between.splice(0)) apply(move,at);
        apply(item,at);
      }
      engine.processOfflineProgress(u,now);
      for (const move of between) apply(move,now);
    } finally { window.__UniversumEngineModules?.trackProduction?.(u,null); }
  }
  // Una battaglia vede anche le unità completate e i costi sostenuti durante
  // l’assenza. La lettura nella stessa transazione protegge da checkpoint concorrenti.
  async function combatPlanet(tx,uniRef,targetSnap,speed,now) {
    const target = targetSnap.data();
    const services = window.UniversumServices;
    if (!services || target.isNpc || !target.ownerUid ||
        (!services.hasServices({planets:[target]}) && !Object.values(target.inbox?.serviceEvents || {}).some(event=>!event.chronologyOnly))) {
      if (target.ownerUid && !target.isNpc && target.inbox?.occupationEvents) {
        // A resolver must not use its own technology to project somebody
        // else's pre-booking production before a conquest consolidates it.
        const profile=await tx.get(uniRef.collection('players').doc(target.ownerUid));
        if (!profile.exists) throw conflict();
        return _effectivePlanetView(target,speed,{now,researches:profile.data().researches || target.researches || {}});
      }
      return _effectivePlanetView(target,speed);
    }
    const profile = (await tx.get(uniRef.collection('players').doc(target.ownerUid))).data() || {};
    const keys = profile.checkpointPlanets || [targetSnap.id];
    const others = await Promise.all(keys.filter(key=>key!==targetSnap.id).map(key=>tx.get(uniRef.collection('planets').doc(key))));
    const byKey = new Map([targetSnap,...others].filter(d=>d.exists && d.data().ownerUid===target.ownerUid).map(d=>[d.id,d.data()]));
    const planets = [...new Set([...keys,targetSnap.id])].map(key=>byKey.get(key)).filter(Boolean);
    const u = {speed,planets,researches:profile.researches || {},researchQueue:profile.researchQueue || null,
      researchModelVersion:profile.researchModelVersion || 0,specialistBuilt:profile.specialistBuilt || {},
      serviceRevision:profile.serviceRevision || 0};
    restoreServices(u,planets,profile,now);
    const p = byKey.get(targetSnap.id);
    const inbox = pendingInbox(p,target);
    const oldCount=Number(p.fleet?.mothership || 0);
    for (const key of ['resources','fleet','defenses']) p[key] = _applyUnitDelta(p[key],inbox[key]);
    if (window.UniversumHangars && (oldCount || p.fleet?.mothership || inbox.hangarLosses || inbox.hangarReturns)) {
      window.UniversumHangars.applyInbox(p,inbox,oldCount);
    }
    return p;
  }
  function pendingInbox(p,data) {
    const inbox = clone(data.inbox || {});
    const applied = appliedEvents.get(p);
    const persistedEvents = inbox.serviceEvents || {};
    if (applied && Object.keys(applied).some(key=>!Object.hasOwn(persistedEvents,key))) throw conflict();
    if (!applied && Object.keys(persistedEvents).length) hangarPlan(inbox);
    const canonical = value => JSON.stringify(value,(_,v)=>v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
    for (const [key,original] of Object.entries(persistedEvents)) {
      const {event,op} = applied?.[key] || {};
      // Senza replay economico gli eventi di sola cronologia restano in
      // aggregato e vengono consumati insieme ai relativi manifesti.
      if (!applied && original.chronologyOnly) continue;
      if (!event || canonical(original)!==canonical(event)) throw conflict();
      if (op && op.kind !== 'stock') {
        const map = hangarMap(op.kind);
        if (canonical(inbox[map]?.[op.id])!==canonical(op.items)) throw conflict();
        delete inbox[map][op.id];
      }
      for (const part of ['resources','fleet','defenses']) {
        for (const [id,n] of Object.entries(event[part] || {})) {
          inbox[part] ||= {};
          inbox[part][id] = (inbox[part][id] || 0) - n;
        }
      }
    }
    return pendingOccupationInbox(p,data,inbox);
  }
  function conflict() {
    return Object.assign(new Error('Lo stato sul server è cambiato. Ricaricamento della partita in corso.'), {code:'service-conflict'});
  }
  function _hasInbox(data) {
    const ib = data && data.inbox;
    if (!ib || typeof ib !== 'object') return false;
    if (ib.occupationEvents!==undefined || Object.keys(ib.dockReturns || {}).length || Object.keys(ib.serviceEvents || {}).length || Object.keys(ib.hangarReturns || {}).length || Object.keys(ib.hangarLosses || {}).length) return true;
    for (const part of ['resources', 'fleet', 'defenses']) {
      const m = ib[part];
      if (m && Object.values(m).some((v) => Number(v) !== 0)) return true;
    }
    return false;
  }


  async function occupationStock(tx, uniRef, planet, speed, now) {
    // An unrelated occupation resolver must never supply its own research.
    // The target profile is part of the same transaction as the tribute.
    let researches=planet.researches || {};
    if (!planet.isNpc && planet.ownerUid) {
      const owner=await tx.get(uniRef.collection('players').doc(planet.ownerUid));
      // I documenti legacy possono avere ricerche sul pianeta e nessun profilo.
      if (owner.exists) researches=owner.data().researches || researches;
    }
    const view=planet.isNpc && planet.growthEnabled===false && planet.inbox?.occupationEvents===undefined
      ? {...planet,lastUpdated:now}
      : calculateLiveResources(planet,speed,{now,researches});
    const inbox=pendingOccupationInbox(view,planet,clone(planet.inbox || {}));
    const resources={};
    for (const k of _INBOX_RES_KEYS) {
      resources[k]=Math.max(0,Math.floor(Number(view.resources?.[k] || 0)+Number(inbox.resources?.[k] || 0)));
    }
    return {resources,lastUpdated:view.lastUpdated};
  }

  function _effectivePlanetView(planetDoc, speed = 10, recovery = null) {
    const live = planetDoc?.isNpc && planetDoc.growthEnabled === false && planetDoc.inbox?.occupationEvents===undefined
      ? Object.assign({}, planetDoc) : calculateLiveResources(planetDoc,speed,recovery);
    if (!live) return live;
    const inbox = pendingOccupationInbox(live,planetDoc,clone(planetDoc.inbox || {}));
    const res = Object.assign({ metal: 0, crystal: 0, deuterium: 0 }, live.resources);
    for (const k of _INBOX_RES_KEYS) {
      res[k] = Math.max(0, Math.floor(Number(res[k] || 0) + Number(inbox.resources?.[k] || 0)));
    }
    live.resources = res;
    if (!live.isNpc && live.bacinoSpaziale?.raiderConstruction)
      window.__UniversumGalaxyModules?.settleRaiderConstruction?.(live,recovery?.now ?? Date.now());
    live.fleet = _applyUnitDelta(live.fleet, inbox.fleet);
    if (window.UniversumHangars && (live.fleet.mothership || planetDoc.mothershipHangars?.length ||
        inbox.hangarReturns || inbox.hangarLosses)) {
      window.UniversumHangars.applyInbox(live,inbox,Number(planetDoc.fleet?.mothership || 0));
    }
    live.defenses = _applyUnitDelta(planetDoc.defenses, inbox.defenses);
    delete live.inbox;
    return live;
  }


  function _snapshotForDiff(p) {
    if (!p) return null;
    return JSON.parse(JSON.stringify({
      serviceEvents: p.inbox?.serviceEvents || {},
      hadServices: Boolean(p.services),
      resources: p.resources || {},
      fleet: p.fleet || {},
      mothershipHangars:p.mothershipHangars || [],
      defenses: p.defenses || {},
      debris: p.debris ?? null,
      embargo: p.embargo ?? null,
      occupation: p.occupation ?? null,
      moon: p.moon ?? null,
      ownerUid: p.ownerUid ?? null,
      ownerName: p.ownerName ?? null,
      isNpc: Boolean(p.isNpc)
    }));
  }


  function _writePlanetResult(tx, ref, before, after, resolutionFleetId = null, returningHangars = false, spyInterception = false, occupationBattle = false, raid = false) {
    if (!before || !after) return;
    const FV = firebase.firestore.FieldValue;
    const upd = {};
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

    for (const f of ['debris', 'embargo', 'occupation', 'moon']) {
      if (!same(before[f], after[f])) upd[f] = after[f] ?? null;
    }

    const ownerChanged = (before.ownerUid || null) !== (after.ownerUid || null);
    const floorMap = (m) => {
      const o = {};
      for (const [k, v] of Object.entries(m || {})) o[k] = Math.max(0, Math.floor(Number(v) || 0));
      return o;
    };

    if (ownerChanged) {
      if (resolutionFleetId) upd.lastResolutionFleetId = resolutionFleetId;
      upd.ownerUid = after.ownerUid ?? null;
      upd.ownerName = after.ownerName ?? null;
      upd.isNpc = Boolean(after.isNpc);
      upd.resources = floorMap(after.resources);
      upd.fleet = floorMap(after.fleet);
      upd.mothershipHangars=[];
      upd.defenses = floorMap(after.defenses);
      if (before.hadServices) upd.services = FV.delete();
      upd.buildQueue = [];
      upd.shipyardQueue = [];
      upd.defenseQueue = [];
      upd.lastUpdated = Date.now();
      upd.inbox = FV.delete();
    } else if (after.isNpc && (spyInterception || raid)) {
      if (!same(before.fleet,after.fleet)) upd.fleet=floorMap(after.fleet);
      if (!same(before.defenses,after.defenses)) upd.defenses=floorMap(after.defenses);
      if (raid) for (const k of _INBOX_RES_KEYS) {
        const d=Math.round(Number(after.resources?.[k] || 0)-Number(before.resources?.[k] || 0));
        if (d) upd[`inbox.resources.${k}`]=FV.increment(d);
      }
    } else if (after.isNpc && !occupationBattle) {
      upd.resources = floorMap(after.resources);
      upd.fleet = floorMap(after.fleet);
      upd.mothershipHangars=after.mothershipHangars || [];
      upd.defenses = floorMap(after.defenses);
      upd.lastUpdated = Date.now();
      upd.inbox = FV.delete();
    } else {
      const delta = {resources:{},fleet:{},defenses:{}};
      for (const k of _INBOX_RES_KEYS) {
        const d = Math.round(Number(after.resources?.[k] || 0) - Number(before.resources?.[k] || 0));
        if (d) { delta.resources[k] = d; upd[`inbox.resources.${k}`] = FV.increment(d); }
      }
      for (const part of ['fleet', 'defenses']) {
        const ids = new Set([...Object.keys(before[part] || {}), ...Object.keys(after[part] || {})]);
        for (const id of ids) {
          const d = Math.round(Number(after[part]?.[id] || 0) - Number(before[part]?.[id] || 0));
          if (d) { delta[part][id] = d; upd[`inbox.${part}.${id}`] = FV.increment(d); }
        }
      }
      let hangarOp = delta.fleet.mothership && resolutionFleetId
        ? {kind:returningHangars ? 'return' : 'stock',id:resolutionFleetId} : null;
      if (resolutionFleetId) {
        const survivorIds=new Set((after.mothershipHangars || []).map(h=>h.id));
        const losses=(before.mothershipHangars || []).filter(h=>!survivorIds.has(h.id)).map(h=>h.id);
        if (losses.length) {
          upd[`inbox.hangarLosses.${resolutionFleetId}`]=losses;
          hangarOp = {kind:'loss',id:resolutionFleetId};
        }
      }
      recordServiceEvent(upd,before.fleet,delta.fleet,delta.resources,delta.defenses,before.serviceEvents,hangarOp,occupationBattle ? resolutionFleetId : null);
    }
    if (occupationBattle) upd.lastResolutionFleetId=resolutionFleetId;
    if (raid) upd.lastRaidResolutionId=resolutionFleetId;
    if (Object.keys(upd).length > 0) {
      if (spyInterception) upd.lastSpyInterceptionId=resolutionFleetId;
      tx.update(ref, upd);
    }
  }


  function _inboxCredit(tx, ref, { resources = {}, fleet = {}, defenses = {} } = {}, previous = {}, hangarOp = null) {
    if (!ref) return;
    const FV = firebase.firestore.FieldValue;
    const upd = {};
    for (const k of _INBOX_RES_KEYS) {
      const v = Math.round(Number(resources[k] || 0));
      if (v) upd[`inbox.resources.${k}`] = FV.increment(v);
    }
    for (const [id, q] of Object.entries(fleet || {})) {
      const v = Math.floor(Number(q || 0));
      if (v) upd[`inbox.fleet.${id}`] = FV.increment(v);
    }
    recordServiceEvent(upd,null,fleet,resources,defenses,previous,hangarOp);
    for (const [id, q] of Object.entries(defenses || {})) {
      const v = Math.floor(Number(q || 0));
      if (v) upd[`inbox.defenses.${id}`] = FV.increment(v);
    }
    if (Object.keys(upd).length > 0) tx.update(ref, upd);
  }


  async function _resolveCreditRef(uniRef, uid, originCoords) {
    const col = uniRef.collection('planets');
    try {
      if (originCoords) {
        const ref = col.doc(coordsToKey(originCoords));
        const s = await ref.get();
        if (s && s.exists && s.data().ownerUid === uid) return ref;
      }
      const q = await col.where('ownerUid', '==', uid).limit(1).get();
      return q && q.docs && q.docs.length > 0 ? q.docs[0].ref : null;
    } catch (e) {
      console.warn('[MP] Pianeta di accredito non trovato:', e);
      return null;
    }
  }


  // Luna: serializzazione nella stessa coda dei checkpoint. Il checkpoint
  // iniziale applica una sola volta produzione, maturazioni e inbox esistenti.
  // La successiva transazione lavora sullo stock confermato dei soli estremi.
  async function runOnlineLunarAction(u, action, planets) {
    if (!u || lunarActions.has(u)) throw Error('Operazione lunare già in corso.');
    const uid=getAuth().currentUser?.uid;
    const guard=G.ordinaryMutationGuard(u,uid);
    lunarActions.add(u);
    try {
      if (u.creativeMode || planets.some(p=>!p?.id || !u.planets.includes(p)))
        throw Error('Colonie lunari non disponibili.');
      const op={...action,planets,id:window.UniversumServices.uid(),guard};
      return await syncPlayerState(u,{force:true,lunarAction:op});
    } finally { lunarActions.delete(u); guard.release(); }
  }

  async function commitOnlineLunarAction(u,op,uid) {
    const logic=window.__UniversumGalaxyModules;
    const db=getDB(), base=db.collection('online_universes').doc(u.id);
    const profile=base.collection('players').doc(uid);
    const refs=op.planets.map(p=>base.collection('planets').doc(coordsToKey(p.coords)));
    const expected=u.serviceRevision;
    if (!Number.isSafeInteger(expected) || expected<0 || expected>=Number.MAX_SAFE_INTEGER)
      throw conflict();
    op.guard.check();
    let result=null, changes=null, callbackReady=false;
    const state=p=>JSON.stringify([p.fleet,p.mothershipHangars,p.services,p.moon]);
    const localState=op.planets.map(state);
    try {
      await db.runTransaction(async tx=>{
        const [pilotSnap,...snaps]=await Promise.all([tx.get(profile),...refs.map(ref=>tx.get(ref))]);
        const pilot=pilotSnap.data() || {};
        const born=pilot.at05ProfileCreatedAt;
        const incarnation=born==null ? null : `${born.seconds}:${born.nanoseconds}`;
        if (!pilotSnap.exists || pilot.serviceRevision!==expected || pilot.ordinaryDispatchReceipt?.acknowledged===false ||
            (u.at05ProfileIncarnation ?? null)!==incarnation) throw conflict();
        const docs=snaps.map(s=>s.data());
        if (docs.some((p,i)=>!p || p.ownerUid!==uid || p.id!==op.planets[i].id || _hasInbox(p)))
          throw conflict();
        op.guard.check();
        const [origin,dest]=docs;
        if (op.scan) {
          const live=G.getLiveFleetDocs(u.id);
          if (!live) throw Error('Radar in sincronizzazione. Attendi prima di scansionare.');
          // I soli documenti in cache sono quelli dei listener di parte.
          const incoming=[];
          for (const doc of live) {
            const data=doc.data();
            if (G.isVisibleRadarFlight(data,uid)) incoming.push(G.normalizeOnlineFleet(data,doc.id));
          }
          result=logic.planPhalanxScan(u,origin,op.scan.g,op.scan.s,incoming,uid,Date.now());
          changes=[{fields:{'resources.deuterium':origin.resources.deuterium-result.cost,serviceRevision:expected+1},
            debit:{metal:0,crystal:0,deuterium:-result.cost}}];
        } else {
          const plan=logic.planJumpGate(u,origin,dest,op.selection,Date.now());
          result={movedCount:plan.movedCount};
          changes=[plan.origin,plan.destination].map((p,i)=>{
            const before=docs[i];
            return {
              fields:{fleet:p.fleet,resources:p.resources,'moon.jumpGateCooldownUntil':p.moon.jumpGateCooldownUntil,
                ...(p.mothershipHangars ? {mothershipHangars:p.mothershipHangars} : {}),
                ...(p.services ? {services:p.services} : {}),serviceRevision:expected+1},
              debit:Object.fromEntries(_INBOX_RES_KEYS.map(k=>[k,p.resources[k]-before.resources[k]]))
            };
          });
        }
        changes.forEach((c,i)=>tx.update(refs[i],c.fields));
        tx.update(profile,{serviceRevision:expected+1,lastLunarAction:op.id});
        callbackReady=true;
      });
    } catch (error) {
      if (!callbackReady) throw error;
      // Esito incerto: una sola lettura dal server, nessun nuovo salto.
      const witness=await profile.get({source:'server'}).catch(()=>null);
      if (witness?.data()?.lastLunarAction!==op.id) {
        if (witness?.exists && witness.data().serviceRevision!==expected) throw conflict();
        throw Object.assign(Error('Esito lunare da verificare. Rientra nella partita prima di riprovare.'),{code:'lunar-outcome-unknown'});
      }
      if (witness.data().serviceRevision!==expected+1) throw conflict();
    }
    op.guard.check();
    // Una maturazione, un evento in arrivo o un cambio Luna in volo non può
    // essere sovrascritto dalla proiezione. In tal caso ricarica dal server.
    if (op.planets.some((p,i)=>!u.planets.includes(p) || (!op.scan && state(p)!==localState[i])))
      throw Object.assign(Error('Operazione lunare confermata. Riallineamento della partita in corso.'),{code:'service-conflict'});
    const projected=op.planets.map((p,i)=>Object.fromEntries(
      _INBOX_RES_KEYS.map(k=>[k,Number(p.resources[k] || 0)+changes[i].debit[k]])));
    if (projected.some(r=>Object.values(r).some(v=>!Number.isFinite(v) || v<0))) throw conflict();
    for (const [i,p] of op.planets.entries()) {
      const {fields}=changes[i];
      Object.assign(p.resources,projected[i]);
      if (op.scan) continue;
      p.fleet=fields.fleet;
      if (fields.mothershipHangars) p.mothershipHangars=fields.mothershipHangars;
      if (fields.services) p.services=fields.services;
      p.moon.jumpGateCooldownUntil=fields['moon.jumpGateCooldownUntil'];
    }
    u.serviceRevision=expected+1;
    return result;
  }

  function jumpOnlineMoon(u,from,to,selection) {
    return runOnlineLunarAction(u,{selection:selection && {...selection}},[u.planets[from],u.planets[to]]);
  }

  function scanOnlinePhalanx(u,index,g,s) {
    if (!G.getLiveFleetDocs(u.id)) throw Error('Radar in sincronizzazione. Attendi prima di scansionare.');
    return runOnlineLunarAction(u,{scan:{g,s}},[u.planets[index]]);
  }

  async function syncPlayerState(u, options = {}) {
    if (!u) return;
    const uid=getAuth().currentUser?.uid;
    const epoch=G.ordinaryRecoveryEpoch?.(u,uid);
    const blocked=()=>getAuth().currentUser?.uid!==uid || G.isOnlineSessionCurrent?.(u)===false || G.ordinaryRecoveryEpoch?.(u,uid)!==epoch || G.ordinaryCheckpointBlocked?.(u,options.dispatch,uid);
    const rejectBlocked=()=>{
      if (options.dispatch || options.galLaunch || options.lunarAction) throw Object.assign(Error('Partenza in verifica.'),{code:'ordinary-departure-pending'});
      return false;
    };
    // Controllo all’accodamento e all’esecuzione: un checkpoint vecchio
    // non può diventare autorizzato soltanto perché era già nella coda.
    if (blocked()) return rejectBlocked();
    const previous = checkpoints.get(u);
    const operation = (previous || Promise.resolve()).catch(()=>{}).then(async()=>{
      if (getAuth().currentUser?.uid!==uid || blocked()) return rejectBlocked();
      if (!options.dispatch?.ordinary) await G.acknowledgeSettledDeparture?.(u,uid);
      if (getAuth().currentUser?.uid!==uid || blocked()) return rejectBlocked();
      const saved=await saveCheckpoint(u,{...options,recoveryEpoch:epoch});
      if (!options.lunarAction) return saved;
      if (!saved || blocked()) return rejectBlocked();
      return commitOnlineLunarAction(u,options.lunarAction,uid);
    });
    checkpoints.set(u,operation);
    try { return await operation; }
    catch (error) {
      // Le regole possono osservare il commit concorrente prima del retry SDK.
      if (blocked()) throw error;
      if (error.code === 'permission-denied' && Number.isSafeInteger(u.serviceRevision)) {
        const user = getAuth().currentUser;
        const ref = user && getDB().collection('online_universes').doc(u.id).collection('players').doc(user.uid);
        const fresh = ref && await ref.get({source:'server'}).catch(()=>null);
        if (fresh?.exists && fresh.data().serviceRevision !== u.serviceRevision) error = conflict();
      }
      if (!options.dispatch?.outcome && !blocked() && error.code === 'service-conflict' && window.UniversumUI?.state?.currentUniverse === u) {
        const ui = window.UniversumUI;
        ui.toast(error.message,'error');
        const oldGeneration=ui._ordinaryEntryGeneration;
        await ui.exitToLobbyAfterServerRemoval();
        try {
          const generation=ui._ordinaryEntryGeneration;
          if (getAuth().currentUser?.uid!==uid || ui.state.currentUniverse ||
              (Number.isSafeInteger(oldGeneration) && generation!==oldGeneration+1)) throw error;
          const fresh=await G.joinOnlineUniverse(u.id,u.roomPasscode);
          if (getAuth().currentUser?.uid===uid && !ui.state.currentUniverse && ui._ordinaryEntryGeneration===generation) ui.startOnlineGame(fresh);
        }
        catch (reloadError) { ui.toast(reloadError.message,'error'); }
      }
      throw error;
    } finally { if (checkpoints.get(u) === operation) checkpoints.delete(u); }
  }
  function debitFleet(u,p,dispatch,now,validate = true) {
    // Le partenze ordinarie non eseguivano il mantenimento delle specialiste.
    if (!dispatch.ordinary) window.UniversumServices?.settlePlanet(u,p,now);
    if (dispatch.carrierHangars?.length) {
      if (!window.UniversumHangars) throw conflict();
      window.UniversumHangars.take(p,dispatch.carrierHangars);
    }
    const ships = {...dispatch.doc.ships};
    if (dispatch.doc.originPlanetId && (ships.invictus || ships.crepuscolo)) {
      const dock=p.bacinoSpaziale;
      if (dock?.status!=='active' || (dispatch.doc.birthBacinoAt!=null && dock.startedAt!==dispatch.doc.birthBacinoAt)) throw conflict();
      if (ships.invictus) {
        if (!(dock.invictusActive>=ships.invictus)) throw conflict();
        dock.invictusActive-=ships.invictus; delete ships.invictus;
      }
      if (ships.crepuscolo) {
        if (ships.crepuscolo!==1 || dock.crepuscolo?.status!=='active') throw conflict();
        dock.crepuscolo.status='inMission'; delete ships.crepuscolo;
      }
    }
    if (validate && (Object.entries(ships).some(([id,n])=>(p.fleet[id] || 0)<n) ||
        Object.entries(dispatch.debit).some(([k,n])=>p.resources[k]<n))) throw conflict();
    for (const [id,n] of Object.entries(ships)) p.fleet[id] = Math.max(0,(p.fleet[id] || 0)-n);
    for (const [k,n] of Object.entries(dispatch.debit)) p.resources[k] = Math.max(0,p.resources[k]-n);
    if (!dispatch.ordinary) window.UniversumServices?.settlePlanet(u,p,now);
  }
  // Riprende gli ID assegnati nel tentativo confermato, senza normalizzare
  // una seconda volta né scartare nascite o carichi avvenuti durante il commit.
  function mergeConfirmedLegacyHangars({planet,beforeIds,normalized,count}, hangars) {
    const current = planet.mothershipHangars || [];
    const stock = Number(planet.fleet?.mothership || 0);
    if (!Array.isArray(current) || !Number.isSafeInteger(stock) || stock < count) throw conflict();
    let live;
    try { live = current.length ? hangars.verifyManifest(current) : []; }
    catch (_) { throw conflict(); }
    const byId = new Map(live.map(h => [h.id,h]));
    if (beforeIds.some(id => !byId.has(id))) throw conflict();
    const merged = normalized.map(h => {
      const live = byId.get(h.id);
      byId.delete(h.id);
      return live || h;
    });
    if (byId.size > stock-count || merged.length+byId.size > stock) throw conflict();
    return merged.concat([...byId.values()]);
  }

  async function saveCheckpoint(universeObj, { force = false, dispatch = null, galLaunch = null, recoveryEpoch, raiderOrder = null, economy = null } = {}) {
    const auth = getAuth();
    const db = getDB();
    const user = auth.currentUser;
    if (!user || !universeObj?.id) return;
    if (G.ordinaryCheckpointBlocked?.(universeObj,dispatch,user.uid)) {
      if (dispatch || galLaunch) throw Object.assign(Error('Partenza in verifica.'),{code:'ordinary-departure-pending'});
      return false;
    }
    if (dispatch?.ordinary && dispatch.outcome) G.prepareOrdinaryDispatch(universeObj,dispatch,user.uid);
    window.UniversumEngine?.normalizeResearchState(universeObj);

    const syncKey = JSON.stringify([user.uid, universeObj.id]);
    const lastSync = _syncLastByUni.get(syncKey);
    if (!force && lastSync !== undefined && Date.now() - lastSync < SYNC_MIN_INTERVAL_MS) return false;
    // Aggiorna il timestamp solo DOPO la transazione riuscita: un errore di
    // rete non deve simulare un checkpoint completato o annullare i retry.

    const FV = firebase.firestore.FieldValue;
    const uniRef = db.collection('online_universes').doc(universeObj.id);
    const planetsCol = uniRef.collection('planets');
    const playerRef = uniRef.collection('players').doc(user.uid);
    const planets = (universeObj.planets || []).slice();

    const versioned = Number.isSafeInteger(universeObj.serviceRevision);
    const expected = universeObj.serviceRevision;
    const services = window.UniversumServices;
    let reconciled = [];
    let lost = [];
    let moonUpdates = [];
    let dockState,galWrites,pointFlightSnapshot,pointsChanged;

    const outcome=dispatch?.ordinary ? dispatch.outcome : null;
    if (dispatch?.ordinary && !outcome) throw Error('Dispatch ordinario non autorizzato.');
    let terminalReceipt, debitProof, stagedRaiderOrder, stagedEconomy;
    const birthLotsWritten = [];
    const legacyHangarsWritten = [];
    const hangars = window.UniversumHangars;
    const checkpointBlocked=()=>G.isOnlineSessionCurrent?.(universeObj)===false || G.ordinaryRecoveryEpoch?.(universeObj,user.uid)!==recoveryEpoch ||
      G.ordinaryCheckpointBlocked?.(universeObj,dispatch,user.uid);
    try { await db.runTransaction(async (tx) => {
      if (getAuth().currentUser?.uid!==user.uid || checkpointBlocked())
        throw Object.assign(Error('Checkpoint non autorizzato.'),{code:'ordinary-departure-pending'});
      reconciled = [];
      lost = [];
      moonUpdates = [];
      birthLotsWritten.length = 0;
      legacyHangarsWritten.length = 0;
      stagedRaiderOrder=undefined;
      stagedEconomy=undefined;
      const entries = planets.map((p) => ({ p, ref: planetsCol.doc(coordsToKey(p.coords)) }));
      const snaps = await Promise.all(entries.map((e) => tx.get(e.ref)));
      const identitySnap=await tx.get(playerRef);
      const identity=identitySnap?.data() || {};
      const profileCreated=identity.at05ProfileCreatedAt;
      if ((universeObj.at05ProfileIncarnation ?? null)!==(profileCreated==null ? null : `${profileCreated.seconds}:${profileCreated.nanoseconds}`)) throw conflict();
      const playerSnap = versioned || dispatch?.ordinary ? identitySnap : null;
      const player = playerSnap?.data() || {};
      if (versioned && (player.serviceRevision || 0) !== expected) throw conflict();
      if (!versioned && (identity.serviceRevision!=null || identity.ordinaryDispatchReceipt)) throw conflict();
      if (dispatch?.ordinary && versioned && (!Number.isSafeInteger(expected) || expected<0 || expected>=Number.MAX_SAFE_INTEGER)) throw conflict();
      terminalReceipt=dispatch?.ordinary ? G.bindOrdinaryReceipt(universeObj,dispatch,user.uid,playerSnap) : null;
      if (!dispatch?.ordinary && identity.ordinaryDispatchReceipt?.acknowledged===false) throw Object.assign(Error('Ricevuta da riconciliare.'),{code:'ordinary-departure-pending'});
      if (galLaunch && ((universeObj.galatticaVersions?.[galLaunch.key] || 0)!==galLaunch.expected ||
          JSON.stringify({...universeObj.galattiche.find(g=>g.id===galLaunch.state.id),resources:null})!==JSON.stringify({...JSON.parse(galLaunch.before),resources:null}))) throw conflict();
      const pointGalattiche = [];
      galWrites=(universeObj.galattiche?.length || Object.keys(universeObj.galatticaVersions || {}).length) ? await G.prepareGalattiche(tx,universeObj,user.uid,galLaunch,pointGalattiche) : [];
      const receipts=snaps.flatMap(s=>s.data()?.ownerUid===user.uid ? Object.values(s.data().inbox?.dockReturns || {}) : []);
      dockState=null;
      if (receipts.length) {
        dockState={...universeObj,messages:[],galaxyDeltas:clone(universeObj.galaxyDeltas || {}),
          planets:planets.filter((p,i)=>snaps[i].data()?.ownerUid===user.uid).map(p=>({...p,bacinoSpaziale:clone(p.bacinoSpaziale || null)}))};
        for (const r of receipts) window.__UniversumGalaxyModules.dockSpecialShips(dockState,r,{...r.ships},r.arrivedAt);
      }
      const nowTs = economy?.at ?? Date.now();
      if (economy && (!versioned || dispatch || galLaunch || raiderOrder ||
          !Number.isSafeInteger(nowTs) || nowTs>Date.now())) throw conflict();
      // AT03-I02: reuse the existing flight list for the debit binding, also
      // when a legacy unversioned profile has not yet been checkpointed.
      const galSpecialist = Boolean(galLaunch?.doc && services?.ids.some(id=>galLaunch.doc.ships?.[id]>0));
      const specialistRegistration = Boolean(dispatch?.specialist || galSpecialist);
      const flightRefs = (specialistRegistration ? identity : player).specialistFlights || [];
      const checkCapacity = versioned && services && ((dispatch && !dispatch.ordinary) || planets.some(p=>p.shipyardQueue?.some(lot=>services.ids.includes(lot.id))));
      let activeRefs = flightRefs;
      const totals = {};
      const checkedFlights = new Map();
      if (checkCapacity) {
        const flights = await Promise.all(flightRefs.map(id=>tx.get(uniRef.collection('fleets').doc(id))));
        activeRefs = [];
        for (const flight of flights) checkedFlights.set(flight.id,flight);
        for (const flight of flights) if (flight.exists && !flight.data().resolved) {
          activeRefs.push(flight.id);
          for (const id of services.ids) totals[id] = (totals[id] || 0) + (flight.data().ships?.[id] || 0);
        }
      }
      if (dispatch) {
        const origin = entries.findIndex(e=>e.ref.id===dispatch.doc.originKey);
        if (origin < 0 || snaps[origin].data()?.ownerUid !== user.uid) throw conflict();
        if (dispatch.doc.mission === 'raid') {
          const source=snaps[origin].data();
          if (source.embargo || source.occupation) throw Error('Il pianeta di partenza è protetto da un assedio.');
          const raid=window.UniversumRaiders;
          const d=dispatch.doc;
          const last=identity.raidLaunchedAt;
          if (!versioned || (last!=null && (!last.toMillis || nowTs<last.toMillis()+raid.cooldownMs)))
            throw Error('Razzia in ricarica.');
          if (identity.raidFleetId) {
            const previous=await tx.get(uniRef.collection('fleets').doc(identity.raidFleetId));
            if (previous.exists && previous.data().resolved!==true) throw Error('Una Razzia è ancora in corso.');
          }
          const dest=(await tx.get(planetsCol.doc(d.targetKey))).data();
          if (!G.validRaidTarget(dest,user.uid) || dest.id!==d.raidTargetId || (dest.ownerUid || null)!==d.defenderUid)
            throw Error('Il bersaglio della Razzia è cambiato.');
        }
        if (dispatch.doc.mission === 'incursion') {
          const dest = await tx.get(planetsCol.doc(dispatch.doc.targetKey));
          if (!dest.exists || (dest.data().ownerUid === user.uid) ||
              (!dest.data().isNpc && !dest.data().ownerUid)) throw conflict();
          if (dispatch.doc.defenderUid !== (dest.data().ownerUid || null)) throw conflict();
          window.UniversumHangars.validateMission(dispatch.doc.ships,dispatch.carrierHangars);
        } else if (!dispatch.ordinary && !dispatch.doc.targetGalatticaId && (dispatch.specialist || (!dispatch.doc.originPlanetId && !dispatch.carrierHangars?.length))) {
          const i = entries.findIndex(e=>e.ref.id===dispatch.doc.targetKey);
          if (i < 0 || snaps[i].data()?.ownerUid !== user.uid) throw conflict();
        }
        if (!dispatch.ordinary && !dispatch.doc.targetGalatticaId && (dispatch.specialist || (!dispatch.doc.originPlanetId && !dispatch.carrierHangars?.length))) activeRefs = [...activeRefs,dispatch.ref.id];
      }

      if (galSpecialist) activeRefs = [...activeRefs,galLaunch.ref.id];

      const newPointFlights = [dispatch,galLaunch].filter(op=>op?.doc && op.ref)
        .map(op=>({...op.doc,id:op.ref.id}));
      pointFlightSnapshot = await pointFlightsAtCheckpoint(tx,uniRef,universeObj,user.uid,checkedFlights,newPointFlights);
      // Calcola sullo stock realmente scritto, dopo addebiti, perdite e inbox,
      // e non sulla proiezione locale ancora precedente al commit.
      const pointState = {...universeObj,planets:[],galattiche:pointGalattiche,
        fleetsInFlight:pointFlightSnapshot.flights,crepuscoloLimbo:(dockState || universeObj).crepuscoloLimbo || null};
      entries.forEach((e, i) => {
        const snap = snaps[i];
        const p = e.p;
        if (!snap.exists) return;
        const data = snap.data();
        if (data.ownerUid !== user.uid) {
          lost.push(p);
          return;
        }

        if (economy && Number(data.lastUpdated || 0)>nowTs) throw conflict();
        const inbox = pendingInbox(p,data);
        const sending = dispatch && e.ref.id === dispatch.doc.originKey;
        const dockPlanet=dockState?.planets.find(item=>item.id===p.id);
        let model = sending ? clone(dockPlanet || p) : dockPlanet || p;
        if (economy?.planetId===p.id) {
          if (data.id!==p.id || Number(data.lastUpdated || 0)>nowTs || stagedEconomy) throw conflict();
          // Verifica anche gli accrediti concorrenti prima di ridurre un deposito.
          const checked={...model,resources:_applyUnitDelta(model.resources,inbox.resources),
            fleet:_applyUnitDelta(model.fleet,inbox.fleet),
            defenses:_applyUnitDelta(model.defenses,inbox.defenses)};
          if (economy.kind==='downgrade' && !pointFlightSnapshot.complete)
            throw Error('Flotte in sincronizzazione. Attendi prima di depotenziare.');
          const checkedUniverse=economy.kind==='downgrade'
            ? {...universeObj,fleetsInFlight:pointFlightSnapshot.flights} : universeObj;
          const patch=window.UniversumEngine.planEconomyChange(checkedUniverse,checked,economy);
          stagedEconomy={planet:p,patch};
          model={...model,...patch};
        }
        if (raiderOrder?.planetId===p.id) {
          if (sending || dispatch || galLaunch || stagedRaiderOrder) throw conflict();
          stagedRaiderOrder=G.stageRaiderDockOrder(universeObj,model,data,raiderOrder,nowTs);
          model=stagedRaiderOrder.model;
        }
        const H = window.UniversumHangars;
        let legacyStaged = false;
        // Se H.take normalizzerebbe la copia della partenza, conserva gli
        // stessi ID anche per il successivo addebito sul modello locale.
        if (sending && dispatch.carrierHangars?.length && H &&
            (model.mothershipHangars?.length || 0) < Number(model.fleet?.mothership || 0)) {
          const before = model.mothershipHangars || [];
          const normalized = H.normalizePlanet(model);
          legacyHangarsWritten.push({planet:p,beforeIds:before.map(h=>h.id),normalized,count:Number(model.fleet.mothership)});
          legacyStaged = true;
        }
        if (sending) {
          if (dispatch.ordinary) debitProof={
            shipsBefore:Object.fromEntries(Object.keys(dispatch.doc.ships).map(id=>[id,Math.floor(Number(model.fleet[id]||0)+Number(inbox.fleet?.[id]||0))])),
            resourcesBefore:Object.fromEntries(_INBOX_RES_KEYS.map(k=>[k,Math.floor(Number(model.resources[k]||0)+Number(inbox.resources?.[k]||0))])),
            resourcesDebit:{...dispatch.debit}};
          debitFleet(universeObj,model,dispatch,nowTs);
        }
        const res = Object.assign({}, model.resources);
        let savedHangars = Array.isArray(model.mothershipHangars) ? model.mothershipHangars.slice() : [];
        const returns = Object.values(inbox.hangarReturns || {});
        if (H && (Number(model.fleet?.mothership || 0) || savedHangars.length || returns.length)) {
          const snapshot = {id:p.id,coords:p.coords,fleet:{mothership:Number(model.fleet?.mothership || 0)},mothershipHangars:savedHangars};
          H.normalizePlanet(snapshot);
          if (!legacyStaged && snapshot.mothershipHangars.length > savedHangars.length) {
            legacyHangarsWritten.push({planet:p,beforeIds:savedHangars.map(h=>h.id),normalized:snapshot.mothershipHangars,
              count:snapshot.fleet.mothership});
          }
          savedHangars = H.mergeInboxManifest(snapshot.mothershipHangars,inbox);
        }
        for (const k of _INBOX_RES_KEYS) {
          res[k] = Math.max(0, Math.floor(Number(model.resources?.[k] || 0) + Number(inbox.resources?.[k] || 0)));
        }
        const birthSnapshot = hangars?.snapshotBirthQueue?.(p);
        const payload = {
          name: p.name,
          planetName: p.name,
          resources: res,
          buildings: model.buildings,
          ...(model.mineProduction ? {mineProduction:model.mineProduction} : {}),
          defenses: _applyUnitDelta(p.defenses, inbox.defenses),
          fleet: _applyUnitDelta(model.fleet, inbox.fleet),
          mothershipHangars: savedHangars,
          ...(model.services ? {services:model.services} : {}),
          ...(versioned ? {serviceRevision:expected+1} : {}),
          ...(sending && dispatch.ordinary ? {ordinaryDispatchId:dispatch.ref.id} : {}),
          buildQueue: p.buildQueue || [],
          shipyardQueue: birthSnapshot?.queue || p.shipyardQueue || [],
          defenseQueue: p.defenseQueue || [],
          localResearches: p.localResearches || {},
          localResearchQueue: p.localResearchQueue || null,
          bacinoSpaziale: model.bacinoSpaziale || null,
          galatticaOrigin:Boolean((galLaunch?.jump?.planets.find(pl=>pl.id===p.id) || p).galatticaOrigin),
          lastUpdated: nowTs
        };
        if (H && (payload.fleet.mothership || payload.mothershipHangars.length)) {
          if (payload.mothershipHangars.length > Math.floor(Number(payload.fleet.mothership || 0))) throw conflict();
          const check={id:p.id,coords:p.coords,fleet:payload.fleet,mothershipHangars:payload.mothershipHangars};
          H.normalizePlanet(check);
          payload.mothershipHangars=check.mothershipHangars;
        }
        if (birthSnapshot?.lots.length) birthLotsWritten.push({planet:p,lots:birthSnapshot.lots});
        if (checkCapacity) for (const id of services.ids) {
          const reserved = payload.shipyardQueue.reduce((n,lot)=>n+(lot.id===id ? lot.remaining : 0),0);
          totals[id] = (totals[id] || 0) + (payload.fleet[id] || 0) + reserved + (sending ? dispatch.doc.ships[id] || 0 : 0);
        }
        if (data.inbox !== undefined) payload.inbox = FV.delete();
        // Parità con l'offline: costruzioni/upgrade lunari devono essere salvati.
        // Una Luna nuova non può nascere qui: la crea solo la transazione del Mercante.
        if (data.moon && model.moon) payload.moon = model.moon;
        pointState.planets.push({...payload,moon:payload.moon || data.moon || null});
        if (versioned) tx.update(e.ref,payload);
        else tx.set(e.ref, payload, { merge: true });
        // La Luna è gestita nel documento condiviso: recepisci modifiche
        // create da un altro client, non solo i delta della inbox.
        if (Boolean(p.moon) !== Boolean(data.moon)) {
          moonUpdates.push({ planet: p, moon: data.moon || null });
        }
        if (_hasInbox(data)) reconciled.push({ planet: p, inbox });
      });

      if (raiderOrder && !stagedRaiderOrder || economy && !stagedEconomy) throw conflict();
      if (checkCapacity && (totals[services.forge] > 5 || totals[services.oracle] > 3)) throw conflict();
      for (const write of galWrites) {
        tx.set(write.ref,write.data);
        if (write.marker) tx.set(write.mapRef,write.marker);
      }
      const writeFlight = ({ref,doc}) => {
        if (doc.rewardRulesVersion===window.__UniversumGalaxyModules?.explorationRewardVersion && doc.rewardRulesVersion!=null) Object.assign(doc,{
          expeditionPilotAt:identity.at05ProfileCreatedAt ?? null,
          expeditionPilotJoinedAt:identity.joinedAt ?? null
        });
        tx.set(ref,doc);
      };
      if (galLaunch?.ref) writeFlight(galLaunch);
      if (dispatch) writeFlight(dispatch);
      if (dispatch?.ordinary) tx.set(uniRef.collection('ordinaryDispatchOps').doc(dispatch.ref.id),{uid:user.uid,receipt:terminalReceipt,proof:debitProof});
      // Se l'ingresso ha usato soltanto la cache, una lista incompleta non
      // deve abbassare il punteggio. Attendere uno snapshot server esistente.
      const nextPoints = pointFlightSnapshot.complete ? computePlayerPoints(pointState,{online:true,uid:user.uid}) : identity.points;
      pointsChanged = nextPoints !== undefined && nextPoints !== identity.points;
      const playerPayload = {
        ...(terminalReceipt ? {ordinaryDispatchReceipt:terminalReceipt} : {}),
        ...(dispatch?.doc.mission==='raid' ? {raidFleetId:dispatch.ref.id,raidLaunchedAt:firebase.firestore.FieldValue.serverTimestamp()} : {}),
        ...(versioned ? {serviceRevision:expected+1,serviceCheckpoint:nowTs,
          checkpointPlanets:entries.filter((e,i)=>snaps[i].data()?.ownerUid===user.uid).map(e=>e.ref.id),
          specialistBuilt:universeObj.specialistBuilt || {}, specialistFlights:activeRefs} : {}),
        ...(!versioned && specialistRegistration ? {specialistFlights:activeRefs} : {}),
        ...(dockState || universeObj.crepuscoloLimbo || player.orbitalDeltas ? {
          crepuscoloLimbo:(dockState || universeObj).crepuscoloLimbo || null,
          orbitalDeltas:(dockState || universeObj).galaxyDeltas || {}} : {}),
        nickname: universeObj.emperor || user.displayName || 'Comandante',
        researches: universeObj.researches || {},
        researchQueue: universeObj.researchQueue || null,
        researchModelVersion: universeObj.researchModelVersion || 1,
        ...(nextPoints!==undefined ? {points:nextPoints} : {}),
        planetCount: planets.length - lost.length,
        lastSeen: Math.max(nowTs,Number.isSafeInteger(identity.lastSeen) ? identity.lastSeen : 0)
      };
      if (playerSnap?.exists) tx.update(playerRef,playerPayload);
      else tx.set(playerRef,playerPayload,{merge:true});
      if (getAuth().currentUser?.uid!==user.uid || checkpointBlocked())
        throw Object.assign(Error('Checkpoint non autorizzato.'),{code:'ordinary-departure-pending'});
      if (outcome) outcome.callbackReady=true;
    }); } catch (error) {
      if (outcome && !outcome.callbackReady) outcome.definitePreCommitFailure=true;
      throw error;
    }
    if (outcome) outcome.receipt=terminalReceipt;
    if (getAuth().currentUser?.uid!==user.uid || G.isOnlineSessionCurrent?.(universeObj)===false || G.ordinaryRecoveryEpoch?.(universeObj,user.uid)!==recoveryEpoch)
      throw Object.assign(Error('Stato del checkpoint non più attivo.'),{code:'ordinary-departure-pending'});
    const legacyUpdates = legacyHangarsWritten.map(saved => {
      if (!universeObj.planets.includes(saved.planet)) throw conflict();
      return {planet:saved.planet, manifest:mergeConfirmedLegacyHangars(saved,hangars)};
    });
    for (const {planet,manifest} of legacyUpdates) planet.mothershipHangars = manifest;
    if (versioned) universeObj.serviceRevision = expected+1;
    if (stagedEconomy) Object.assign(stagedEconomy.planet,stagedEconomy.patch);
    if (dispatch?.doc.mission==='raid') universeObj.raidReadyAt=dispatch.doc.departureTime+window.UniversumRaiders.cooldownMs;
    for (const {planet,lots} of birthLotsWritten) hangars.confirmBirth(planet,lots);
    for (const write of galWrites) {
      universeObj.galatticaVersions ||= {};
      (universeObj.galatticaSignatures ||= {})[write.ref.id]=JSON.stringify(write.data.state);
      if (write.marker) (universeObj.galatticaMapSignatures ||= {})[write.ref.id]=JSON.stringify(write.marker);
      if (write.data.destroyed) delete universeObj.galatticaVersions[write.ref.id];
      else universeObj.galatticaVersions[write.ref.id]=write.data.version;
    }
    if (galLaunch) {
      const live=universeObj.galattiche.find(g=>g.id===galLaunch.state.id);
      if (galLaunch.jump) {
        live.coords=galLaunch.state.coords;
        universeObj.galaxyDeltas=galLaunch.jump.galaxyDeltas;
        for (const p of planets) p.galatticaOrigin=galLaunch.jump.planets.find(pl=>pl.id===p.id)?.galatticaOrigin || false;
      }
      live.orbitingFleet=galLaunch.state.orbitingFleet;
      live.mothershipHangars=galLaunch.state.mothershipHangars || [];
      for (const key of ['metal','crystal','deuterium']) live.resources[key]+=galLaunch.state.resources[key]-JSON.parse(galLaunch.before).resources[key];
    }
    if (dockState) {
      for (const p of dockState.planets) planets.find(home=>home.id===p.id).bacinoSpaziale=p.bacinoSpaziale;
      universeObj.crepuscoloLimbo=dockState.crepuscoloLimbo || null;
      universeObj.galaxyDeltas=dockState.galaxyDeltas;
      if (dockState.messages.length) (universeObj.messages ||= []).unshift(...dockState.messages);
    }
    if (dispatch) debitFleet(universeObj,planets.find(p=>coordsToKey(p.coords)===dispatch.doc.originKey),dispatch,Date.now(),false);
    if (stagedRaiderOrder) {
      G.commitRaiderDockOrder(universeObj,stagedRaiderOrder);
      raiderOrder.result=stagedRaiderOrder.result;
    }
    for (const p of planets) {
      appliedEvents.delete(p);
      appliedOccupationEvents.delete(p);
    }
    _syncLastByUni.set(syncKey, Date.now());
    confirmPointFlights(universeObj,pointFlightSnapshot);
    if (pointsChanged) window.__UniversumMPVariables._leaderboardCache?.delete(universeObj.id);

    for (const { planet, inbox } of reconciled) {
      planet.resources = Object.assign({ metal: 0, crystal: 0, deuterium: 0 }, planet.resources);
      for (const k of _INBOX_RES_KEYS) {
        const d = Number(inbox.resources?.[k] || 0);
        if (d) planet.resources[k] = Math.max(0, Math.floor(Number(planet.resources[k] || 0) + d));
      }
      const motherCountBefore=Number(planet.fleet?.mothership || 0);
      planet.fleet = _applyUnitDelta(planet.fleet, inbox.fleet);
      planet.defenses = _applyUnitDelta(planet.defenses, inbox.defenses);
      if (window.UniversumHangars && (motherCountBefore || planet.fleet.mothership ||
          inbox.hangarReturns || inbox.hangarLosses)) window.UniversumHangars.applyInbox(planet,inbox,motherCountBefore);
    }
    for (const { planet, moon } of moonUpdates) {
      planet.moon = moon;
      if (moon && planet.coords) {
        const k = coordsToKey(planet.coords);
        universeObj.galaxyDeltas = universeObj.galaxyDeltas || {};
        universeObj.galaxyDeltas[k] = { ...(universeObj.galaxyDeltas[k] || {}), hasMoon: true, hasBacino: false, moonName: moon.name || 'Luna' };
      }
    }
    if (lost.length > 0) {
      universeObj.planets = (universeObj.planets || []).filter((p) => !lost.includes(p));
    }
    if ((reconciled.length > 0 || lost.length > 0 || moonUpdates.length > 0) &&
        (!window.UniversumUI?.state || window.UniversumUI.state.currentUniverse===universeObj)) {
      try {
        window.UniversumUI?.onOnlineReconciled?.({ reconciled, lost });
      } catch (e) {
        console.warn('[MP] Aggiornamento UI dopo riallineamento non riuscito:', e);
      }
    }
    return true;
  }


  function listenOwnPlanets(universeObj, onChange) {
    const auth = getAuth();
    const db = getDB();
    const user = auth.currentUser;
    if (!user || !universeObj?.id) return () => {};

    return db.collection('online_universes').doc(universeObj.id).collection('planets')
      .where('ownerUid', '==', user.uid)
      .onSnapshot((snap) => {
        if (getAuth().currentUser?.uid!==user.uid || (window.UniversumUI && window.UniversumUI.state?.currentUniverse!==universeObj)) return;
        const gained = [];
        let needSync = false;
        for (const ch of snap.docChanges()) {
          if (ch.type === 'removed') {
            needSync = true;
            continue;
          }
          const data = ch.doc.data();
          const known = (universeObj.planets || []).some((p) => p.coords && coordsToKey(p.coords) === ch.doc.id);
          if (!known) {
            let np;
            try {
              np=calculateLiveResources(data,universeObj.speed || 10,
                data.inbox?.occupationEvents ? {now:Date.now(),researches:universeObj.researches || {}} : null);
            } catch (e) {
              if (e.code!=='service-conflict') throw e;
              needSync=true;
              continue;
            }
            if (!np.id) np.id = ch.doc.id;
            universeObj.planets = universeObj.planets || [];
            universeObj.planets.push(np);
            gained.push(np);
            if (data.inbox?.occupationEvents) needSync=true;
            continue;
          }
          const local = (universeObj.planets || []).find(p => p.coords && coordsToKey(p.coords) === ch.doc.id);
          if (_hasInbox(data) || (local && JSON.stringify(local.moon || null) !== JSON.stringify(data.moon || null))) needSync = true;
        }
        if (gained.length > 0 || needSync) onChange({ gained, needSync });
      }, (err) => _mpNotifyError('listener pianeti', err));
  }


  async function renameOnlinePlanet(uniId, coords, newName) {
    const release=G.beginOrdinaryMutation?.({id:uniId}) || (()=>{});
    try {
    const db = getDB();
    const key = coordsToKey(coords);
    await db.collection('online_universes').doc(uniId).collection('planets').doc(key).update({
      name: newName,
      planetName: newName
    });
    } finally { release(); }
  }


  async function renameOnlineMoon(uniId, coords, newMoonName) {
    const release=G.beginOrdinaryMutation?.({id:uniId}) || (()=>{});
    try {
    const db = getDB();
    const key = coordsToKey(coords);
    await db.collection('online_universes').doc(uniId).collection('planets').doc(key).update({
      'moon.name': newMoonName
    });
    } finally { release(); }
  }


  const _systemLoading = new Map();
  async function getOnlineSystem(uniId, galaxy, system) {
    const cacheKey = `${uniId}:${Number(galaxy)}:${Number(system)}`;
    const cached = _cacheGet(_systemCache, cacheKey, SYSTEM_CACHE_TTL_MS);
    if (cached) return cached;
    // In caso di re-render simultanei una sola query, condivisa dai chiamanti.
    if (_systemLoading.has(cacheKey)) return _systemLoading.get(cacheKey);
    const task = fetchOnlineSystem(uniId, galaxy, system)
      .then((fresh) => {
        _systemCache.set(cacheKey, { at: Date.now(), data: fresh });
        return fresh;
      }).finally(() => _systemLoading.delete(cacheKey));
    _systemLoading.set(cacheKey, task);
    return task;
  }


  async function fetchOnlineSystem(uniId, galaxy, system) {
    const db = getDB();
    const uniRef = db.collection('online_universes').doc(uniId);
    const activeUni = window.UniversumUI?.state?.currentUniverse;
    // Se si sta visualizzando l'universo attivo la sua velocita' e' gia' nota.
    const speed = activeUni?.id === uniId ? (activeUni.speed || 10)
      : ((await uniRef.get()).data()?.speed || 10);

    const snap = await uniRef.collection('planets')
      .where('coords.g', '==', Number(galaxy))
      .where('coords.s', '==', Number(system))
      .get();

    const byPosition = new Map();
    if (activeUni?.galatticaVersions) {
      const docs=await G.galatticaMarkers(uniId).where('systemKey','==',galaxy+'_'+system).get();
      for (const d of docs.docs) {
        const item=d.data();
        if (item.destroyed) continue;
        const pos=Number(item.coordKey.split('_')[2]);
        if (!byPosition.has(pos)) byPosition.set(pos,[]);
        byPosition.get(pos).push({id:d.id,name:item.name,ownerName:item.ownerName});
      }
    }
    const occupiedByPos = new Map();
    snap.docs.forEach((doc) => {
      const liveData = _effectivePlanetView(doc.data(), speed);
      occupiedByPos.set(Number(liveData.coords.p), liveData);
    });

    const slots = [];
    for (let pos = 1; pos <= 15; pos++) {
      if (occupiedByPos.has(pos)) {
        const pl = occupiedByPos.get(pos);
        slots.push(Object.assign({}, pl, {
          planetId: pl.id,
          ownerType: pl.isNpc ? 'outpost' : 'player',
          botLevel: pl.botLevel || 1,
          botPersonality: pl.botPersonality || 'Commerciante'
        }));
      } else {
        const specs = generatePlanetSpecs({ g: galaxy, s: system, p: pos });
        slots.push({
          coords: { g: Number(galaxy), s: Number(system), p: pos },
          name: 'Pianeta Disabitato',
          planetName: 'Pianeta Disabitato',
          ownerUid: null,
          ownerName: null,
          isNpc: false,
          ownerType: 'empty',
          ...window.__UniversumGalaxyModules.colonyTemperature({g:galaxy,s:system,p:pos}),
          fieldsMax: specs.fieldsMax,
          moon: null,
          debris: { metal: 0, crystal: 0 }
        });
      }
    }

    return {
      galaxy: Number(galaxy),
      system: Number(system),
      slots:slots.map(slot=>({...slot,galattiche:byPosition.get(slot.coords.p) || []}))
    };
  }


  async function changeOnlineMothershipHangar(u,planetIndex,id,amount) {
    const user=getAuth().currentUser, db=getDB(), H=window.UniversumHangars;
    if (!user || !u?.id || !H || !Number.isSafeInteger(amount) || !amount) throw Error('Operazione hangar non valida.');
    const release=G.beginOrdinaryMutation?.(u,user.uid) || (()=>{});
    try {
    const planet=u.planets[planetIndex];
    if (!planet) throw Error('Pianeta selezionato non disponibile.');
    // Prima conclude qualsiasi checkpoint della partita: i due client non devono
    // usare due versioni diverse del campo fleet mentre spostano i caccia.
    if (await syncPlayerState(u,{force:true})!==true) throw Error('Checkpoint hangar non confermato.');
    G.assertOrdinaryMutationAllowed?.(u,user.uid);
    const uni=db.collection('online_universes').doc(u.id);
    const ref=uni.collection('planets').doc(coordsToKey(planet.coords));
    const player=uni.collection('players').doc(user.uid);
    const expected=Number(u.serviceRevision || 0);
    let accepted;
    await db.runTransaction(async tx=>{
      const [pSnap,playerSnap]=await Promise.all([tx.get(ref),tx.get(player)]);
      if (!pSnap.exists || !playerSnap.exists || pSnap.data().ownerUid!==user.uid ||
          Number(playerSnap.data().serviceRevision || 0)!==expected) throw conflict();
      const data=pSnap.data(), before={id:data.id,coords:data.coords,
        fleet:Object.assign({},data.fleet || {}), mothershipHangars:data.mothershipHangars || []};
      // Se nel frattempo sono arrivate perdite/rientri di caccia o vettori,
      // l'hangar non può operare sullo stock precedente: prima serve il checkpoint.
      if (Object.keys(data.inbox?.hangarReturns || {}).length ||
          Object.keys(data.inbox?.hangarLosses || {}).length ||
          Number(data.inbox?.fleet?.lightFighter || 0) !== 0 ||
          Number(data.inbox?.fleet?.mothership || 0) !== 0) throw conflict();
      if (getAuth().currentUser?.uid!==user.uid) throw Error('Account cambiato.');
      G.assertOrdinaryMutationAllowed?.(u,user.uid);
      H.changeLoad(before,id,amount);
      accepted={fleet:before.fleet,hangars:before.mothershipHangars};
      tx.update(ref,{fleet:before.fleet,mothershipHangars:before.mothershipHangars,
        serviceRevision:expected+1,lastUpdated:Date.now()});
      tx.update(player,{serviceRevision:expected+1,serviceCheckpoint:Date.now()});
    });
    if (getAuth().currentUser?.uid!==user.uid || G.ordinaryCheckpointBlocked?.(u,null,user.uid)) throw Error('Stato hangar non più attivo.');
    planet.fleet.lightFighter=accepted.fleet.lightFighter;
    planet.mothershipHangars=accepted.hangars;
    u.serviceRevision=expected+1;
    return true;
    } finally { release(); }
  }

  Object.assign(G, { jumpOnlineMoon, scanOnlinePhalanx, changeOnlineMothershipHangar, combatPlanet, restoreServices, calculateLiveResources, occupationStock, recordPointFleetSnapshot, computePointBreakdown, computePlayerPoints, _applyUnitDelta, _hasInbox, _effectivePlanetView, _snapshotForDiff, _writePlanetResult, _inboxCredit, _resolveCreditRef, syncPlayerState, listenOwnPlanets, renameOnlinePlanet, renameOnlineMoon, getOnlineSystem, fetchOnlineSystem });

})();
