/** UNIVERSUM / modules/online/combat-resolver.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';
  const G = window.__UniversumMPModules;
  const { FLEET_SCHEMA_VERSION } = window.__UniversumMPVariables;
  // Bridge lazy per le funzioni definite negli altri moduli.
  const _effectivePlanetView = (...args) => G._effectivePlanetView(...args);
  const _fleetDueTime = (...args) => G._fleetDueTime(...args);
  const _inboxCredit = (...args) => G._inboxCredit(...args);
  const _mpNotifyError = (...args) => G._mpNotifyError(...args);
  const _resolveCreditRef = (...args) => G._resolveCreditRef(...args);
  const _snapshotForDiff = (...args) => G._snapshotForDiff(...args);
  const _writePlanetResult = (...args) => G._writePlanetResult(...args);
  const coordsToKey = (...args) => G.coordsToKey(...args);
  const createStarterPlanetDoc = (...args) => G.createStarterPlanetDoc(...args);
  const forceCleanupOnlineFleet = (...args) => G.forceCleanupOnlineFleet(...args);
  const getAuth = (...args) => G.getAuth(...args);
  const getDB = (...args) => G.getDB(...args);
  const normalizeOnlineFleet = (...args) => G.normalizeOnlineFleet(...args);
  const processEmbargoFleets = (...args) => G.processEmbargoFleets(...args);



  G.returnCargoWithRansom = function(fleet) {
    const cargo={...fleet.cargo};
    if (fleet.siegeStartedAt && ['blockade','embargo'].includes(fleet.mission)) {
      cargo.deuterium=Math.min(cargo.deuterium || 0,Math.max(0,Math.floor(fleet.siegeDeuterium || 0)));
    }
    for (const key of ['metal','crystal','deuterium']) cargo[key]=(cargo[key] || 0)+(fleet.pendingRansom?.[key] || 0);
    return cargo;
  };

  async function expiredOccupationSlot(tx,uniRef,targetKey,planet) {
    const marker=planet.occupation;
    const ref=uniRef.collection('occupationSlots').doc(targetKey);
    const slot=(await tx.get(ref)).data();
    const end=slot?.endAt;
    if (!slot || typeof marker.fleetId!=='string' || typeof marker.epoch!=='string' ||
        slot.fleetId!==marker.fleetId || slot.epoch!==marker.epoch || slot.targetId!==planet.id ||
        slot.ownerUid!==(planet.ownerUid ?? null) || end!==marker.endAt || !Number.isSafeInteger(end) ||
        end<=0 || end>Date.now() || slot.forfeitedAt!==null) return null;
    return ref;
  }

  function occupationAttemptTargetMatches(raw,target) {
    const owner=target?.ownerUid ?? null;
    return typeof target?.id==='string' && target.id && target.id===raw.occupationTargetId &&
      owner===(raw.defenderUid ?? null) && owner!==raw.attackerUid &&
      (owner===null ? target.isNpc===true : target.isNpc!==true) &&
      (!target.embargo || target.embargo.attackerUid===raw.attackerUid);
  }

  async function stageOccupationActivationAttempt(uniRef,fleetRef,raw,preSnap,uid) {
    if (!preSnap?.exists || !occupationAttemptTargetMatches(raw,preSnap.data()) ||
        getAuth().currentUser?.uid!==uid) return;
    const gate=await uniRef.collection('occupationConfig').doc('v2').get({source:'server'});
    if (gate.metadata?.fromCache!==false || gate.metadata.hasPendingWrites!==false)
      throw Error('Modalità Occupazione non verificata dal server.');
    if (!gate.exists || gate.data().enabled!==true || getAuth().currentUser?.uid!==uid) return;
    try {
      // Non modifica stato di viaggio, bersaglio o esito: il commit inoltra
      // soltanto il timestamp convalidato; la transazione leggerà il valore.
      await fleetRef.update({occupationActivationAt:firebase.firestore.FieldValue.serverTimestamp(),
        occupationActivationUid:uid});
    } catch (e) {
      // Un altro partecipante può aver già aperto la finestra, oppure dati e
      // gate sono cambiati. Solo la rilettura transazionale decide l'esito.
      if (e.code!=='permission-denied') throw e;
    }
  }

  async function occupationActivationPreflight(tx,uniRef,fleet,raw,targetSnap) {
    if (!targetSnap.exists || fleet.originGalatticaKey || fleet.targetGalatticaId ||
        fleet.originKey===fleet.targetKey || !Number.isSafeInteger(raw.arrivalTime) ||
        raw.arrivalTime<=0 || !Number.isSafeInteger(raw.returnTime) || raw.returnTime<=raw.arrivalTime) return null;
    const target=targetSnap.data(), owner=target.ownerUid ?? null;
    if (typeof target.id!=='string' || !target.id || target.id!==raw.occupationTargetId ||
        owner!==(fleet.defenderUid ?? null) || owner===fleet.attackerUid ||
        (owner===null ? target.isNpc!==true : target.isNpc===true) ||
        (target.embargo && target.embargo.attackerUid!==fleet.attackerUid)) return null;
    const gate=await tx.get(uniRef.collection('occupationConfig').doc('v2'));
    if (!gate.exists || gate.data().enabled!==true) return null;
    const slotRef=uniRef.collection('occupationSlots').doc(fleet.targetKey);
    const slot=(await tx.get(slotRef)).data();
    const O=window.UniversumOccupation;
    const stamp=raw.occupationActivationAt;
    const startedAt=typeof stamp?.toMillis==='function' ? Math.floor(stamp.toMillis()) : NaN;
    // Un tentativo conteso o non ancora convalidato non trasforma in rientro
    // una missione altrimenti attivabile. L'età è verificata dalle Rules.
    if (!Number.isSafeInteger(startedAt) || startedAt<raw.arrivalTime ||
        ![fleet.attackerUid,fleet.defenderUid].includes(raw.occupationActivationUid)) return {retry:true};
    const previousEnd=slot?.closedAt ?? slot?.endAt;
    if (slot && (!Number.isSafeInteger(previousEnd) || startedAt-previousEnd<O.DAY)) return null;
    const former=target.occupation;
    // Unmaterialized expiry can be replaced only together with the old
    // immutable forfeiture proof. The previous fleet is never written here.
    if (former && (former.version!==2 || !slot || slot.closedAt!=null || slot.forfeitedAt!==null ||
        typeof former.fleetId!=='string' || former.fleetId===fleet.id ||
        typeof former.epoch!=='string' || former.epoch!==slot.epoch || former.fleetId!==slot.fleetId ||
        former.endAt!==slot.endAt || slot.targetId!==target.id || slot.ownerUid!==owner)) return null;
    const oldProof=former ? G.occupationForfeitureRecord(fleet.targetKey,target,former) : null;
    return {startedAt,slotRef,oldProof,targetId:target.id,owner};
  }

  // Un tentativo per epoca alla sessione: nessuna query ai registri ad ogni
  // tick. Al rientro nell'universo o al riavvio del listener si può riprovare.
  const occupationReturnChecks = new Map();
  const occupationSessionKey = (uniId,uid) => JSON.stringify([uniId,uid]);
  function clearOccupationReturnChecks(uniId,uid) {
    occupationReturnChecks.delete(occupationSessionKey(uniId,uid));
  }
  async function returnForfeitedOccupations(uniRef,uniId,uid,docs,now) {
    const key=occupationSessionKey(uniId,uid);
    const checked=occupationReturnChecks.get(key) || new Set();
    const returns=[];
    let attempted=0;
    for (const doc of docs) {
      const data=doc.data(), terms=data.occupationTermsV2;
      if (data.mission!=='occupy' || data.status!=='occupy' || data.resolved || data.attackerUid!==uid ||
          !Number.isSafeInteger(terms?.endAt) || terms.endAt>now || typeof terms.epoch!=='string') continue;
      const attempt=JSON.stringify([doc.id,terms.epoch]);
      if (checked.has(attempt)) continue;
      if (attempted++>=10) break;
      checked.add(attempt);
      occupationReturnChecks.set(key,checked);
      try {
        let pendingReturn=null;
        await getDB().runTransaction(async tx => {
          pendingReturn=null;
          if (getAuth().currentUser?.uid!==uid) return;
          const fresh=await tx.get(doc.ref);
          const f=fresh.data(), t=f?.occupationTermsV2;
          if (!f || f.attackerUid!==uid || f.mission!=='occupy' || f.status!=='occupy' || f.resolved ||
              terms.epoch!==t?.epoch || t.endAt!==terms.endAt || t.startedAt!==f.siegeStartedAt ||
              typeof t.targetId!=='string' || typeof f.targetKey!=='string' || !f.targetKey) return;
          const proof=await tx.get(uniRef.collection('occupationForfeitures').doc(doc.id));
          const slot=proof.exists ? proof.data()
            : (await tx.get(uniRef.collection('occupationSlots').doc(f.targetKey))).data();
          if (proof.exists && slot.targetKey!==f.targetKey) return;
          if (!slot || slot.fleetId!==doc.id || slot.epoch!==t.epoch || slot.targetId!==t.targetId ||
              slot.ownerUid!==(f.defenderUid ?? null) || slot.endAt!==t.endAt) return;
          if (!proof.exists && slot.forfeitedAt===null) {
            if (await G.settleBookedOccupation(tx,uniRef,doc.ref,slot,f,now)) {
              const eta=t.endAt+(f.returnTime-f.arrivalTime);
              pendingReturn={doc,fleet:normalizeOnlineFleet({...f,status:'returning',arrivalTime:eta,returnTime:eta},doc.id)};
            }
            return;
          }
          if (typeof slot.forfeitedAt?.toMillis!=='function' || slot.forfeitedAt.toMillis()<t.endAt) return;
          if (!Number.isSafeInteger(f.arrivalTime) || !Number.isSafeInteger(f.returnTime) ||
              f.arrivalTime<=0 || f.returnTime<=f.arrivalTime || f.cargo?.deuterium!==t.reserveD) return;
          const {remainingD}=window.UniversumOccupation.clock(t,t.endAt);
          if (window.UniversumOccupation.fleetStats(f.ships).hourlyBurn!==t.hourlyBurn) return;
          const eta=t.endAt+(f.returnTime-f.arrivalTime);
          if (!Number.isSafeInteger(eta) || getAuth().currentUser?.uid!==uid) return;
          tx.update(doc.ref,{status:'returning',phase:'IN RITORNO',arrivalTime:eta,returnTime:eta,
            'cargo.deuterium':remainingD});
          pendingReturn={doc,fleet:normalizeOnlineFleet({...f,status:'returning',arrivalTime:eta,returnTime:eta},doc.id)};
        });
        if (pendingReturn) returns.push(pendingReturn);
      } catch (e) {
        // Il nuovo accesso permette di riprovare; nessun polling aggiuntivo.
        _mpNotifyError('rientro Occupazione V2 rinviato',e);
      }
    }
    return returns;
  }

  const _resolutionInFlight = new Map();
  // Piano B solo quando i listener falliscono: una query per account e non
  // il vecchio scan globale eseguito ogni 3 secondi.
  const _fleetListenerFallback = new Map();
  async function resolveArrivedOnlineFleets(uniId, knownSpeed) {
    const key = `${uniId}|${getAuth().currentUser?.uid || ''}`;
    if (_resolutionInFlight.has(key)) return _resolutionInFlight.get(key);
    const work = _resolveArrivedOnlineFleetsImpl(uniId, knownSpeed)
      .finally(() => _resolutionInFlight.delete(key));
    _resolutionInFlight.set(key, work);
    return work;
  }

  async function explorationEffects(tx,base,fleet,event,now) {
    const logic=window.__UniversumGalaxyModules;
    const mayLoseCrepuscolo=fleet.ships.crepuscolo>0 && ['anomaly','pirates'].includes(event);
    if (event!=='wreck' && event!=='crepuscolo' && !mayLoseCrepuscolo) return {};
    const profileRef=base.collection('players').doc(fleet.attackerUid);
    const profile=(await tx.get(profileRef)).data();
    const timestamp=profile?.at05ProfileCreatedAt;
    const sameTimestamp=(a,b)=>a==null && b==null ||
      a!=null && b!=null && a.seconds===b.seconds && a.nanoseconds===b.nanoseconds;
    if (!profile || !sameTimestamp(timestamp,fleet.expeditionPilotAt) ||
        (profile.joinedAt ?? null)!==fleet.expeditionPilotJoinedAt) return {};
    const planetCol=base.collection('planets');
    let owned=[], active=[];
    if (event==='crepuscolo') {
      // Only a rare roll needs a current empire/active fleet inventory.
      // Re-read documents in the transaction; the profile revision serializes
      // dock orders, fleet dispatches and competing recoveries.
      const [worlds,flights]=await Promise.all([
        planetCol.where('ownerUid','==',fleet.attackerUid).get({source:'server'}),
        base.collection('fleets').where('attackerUid','==',fleet.attackerUid)
          .where('resolved','==',false).get({source:'server'})
      ]);
      const snapshots=await Promise.all(worlds.docs.map(d=>tx.get(d.ref)));
      owned=snapshots.filter(s=>s.exists && s.data().ownerUid===fleet.attackerUid)
        .sort((a,b)=>a.id.localeCompare(b.id));
      const relevant=flights.docs.filter(d=>d.data().ships?.crepuscolo || d.data().ships?.invictus ||
        d.data().fleet?.crepuscolo || d.data().fleet?.invictus);
      active=(await Promise.all(relevant.map(d=>tx.get(d.ref)))).filter(d=>d.exists)
        .map(d=>normalizeOnlineFleet(d.data(),d.id)).filter(f=>!f.resolved && f.attackerUid===fleet.attackerUid);
    } else {
      const key=fleet.originGalatticaKey ? profile.checkpointPlanets?.[0] : fleet.originKey || coordsToKey(fleet.originCoords);
      if (key) owned=[await tx.get(planetCol.doc(key))].filter(s=>s.exists && s.data().ownerUid===fleet.attackerUid);
      if (event==='wreck' && (!owned.length || (!fleet.originGalatticaKey && owned[0].data().id!==fleet.expeditionOriginPlanetId))) {
        const query=await planetCol.where('ownerUid','==',fleet.attackerUid).get({source:'server'});
        owned=(await Promise.all(query.docs.map(d=>tx.get(d.ref))))
          .filter(s=>s.exists && s.data().ownerUid===fleet.attackerUid).sort((a,b)=>a.id.localeCompare(b.id));
      }
    }
    const planets=owned.map(d=>d.data());
    const empire={planets,fleetsInFlight:active,crepuscoloLimbo:profile.crepuscoloLimbo};
    const dockReceipts=event==='crepuscolo' ? planets.flatMap(p=>Object.values(p.inbox?.dockReturns || {})) : [];
    const revision=Number(profile.serviceRevision ?? 0);
    const writesAllowed=Number.isSafeInteger(revision) && revision>=0 && revision<Number.MAX_SAFE_INTEGER;
    function writeDock(i) {
      if (!writesAllowed) throw Error('Revisione del Bacino non valida.');
      tx.update(owned[i].ref,{bacinoSpaziale:planets[i].bacinoSpaziale,serviceRevision:revision+1});
      tx.update(profileRef,{serviceRevision:revision+1});
    }
    let repair;
    if (event==='wreck' && owned.length) {
      const home=planets[0];
      // Pay from persisted stock and prior credits. Future production and
      // provisional local balances cannot authorize the recovery.
      const funds=Object.fromEntries(Object.keys(logic.explorationRepairCost).map(k=>
        [k,(Number(home.resources?.[k]) || 0)+(Number(home.inbox?.resources?.[k]) || 0)]));
      if (logic.canRepairExplorationWreck(funds)) repair=home;
    }
    return {
      repairDeathStar() {
        if (!repair || !writesAllowed) return false;
        const before=_snapshotForDiff(repair);
        const resources={...repair.resources};
        for (const [k,cost] of Object.entries(logic.explorationRepairCost)) resources[k] = (Number(resources[k]) || 0)-cost;
        _writePlanetResult(tx,owned[0].ref,before,{...repair,resources},fleet.id);
        tx.update(profileRef,{serviceRevision:revision+1});
        return true;
      },
      recoverCrepuscolo() {
        if (!writesAllowed || logic.getCrepuscoloState(empire).has ||
            dockReceipts.some(receipt=>receipt.ships?.crepuscolo>0)) return 'owned';
        const i=planets.findIndex(p=>logic.isBacinoVuoto(p,empire) &&
          !dockReceipts.some(r=>r.originPlanetId===p.id && r.ships?.invictus>0));
        if (i<0 || !logic.assignCrepuscoloWreck(empire,planets[i],now)) return 'no-dock';
        writeDock(i);
        return 'recovered';
      },
      loseCrepuscolo() {
        const i=planets.findIndex(p=>p.id===fleet.originPlanetId);
        if (i>=0 && logic.clearExplorationCrepuscolo(planets[i],fleet)) writeDock(i);
      }
    };
  }

  // B-TIME-01: an outward leg with a persisted, coherent round-trip
  // schedule already has its return deadline. Never restart that leg at
  // resolver time. Keep the old conservative fallback for ambiguous legacy
  // clocks; the normalization defaults alone are not proof of an ETA.
  function scheduledOutboundReturn(raw, fleet, now) {
    const arrival = Number(raw.arrivalTime || G._tsToMs(raw.arrivalAt));
    const planned = Number(raw.returnTime);
    // SDK server-alignment may preserve fractional milliseconds.
    const validClock = v => Number.isFinite(v) && v>0 && v<=Number.MAX_SAFE_INTEGER;
    const exploration = fleet.mission === 'expedition' || fleet.mission === 'explore';
    if (validClock(arrival) && validClock(planned) &&
        (planned > arrival || (exploration && planned === arrival))) return planned;
    if (exploration && validClock(fleet.returnTime) &&
        fleet.returnTime >= fleet.arrivalTime) return fleet.returnTime;
    const legMs = Math.max(5000, (Number(fleet.returnTime || now) - Number(fleet.arrivalTime || now)) || 60000);
    return now + legMs;
  }

  async function _resolveArrivedOnlineFleetsImpl(uniId, knownSpeed) {
    // AT05: le risoluzioni server proseguono, ma un callback tardivo non
    // deve proiettare un risultato sulla partita sostituita dal recupero.
    const projectionUniverse = window.UniversumUI?.state?.currentUniverse;
    const projectionUid = getAuth().currentUser?.uid;
    const projectionEpoch = G.ordinaryRecoveryEpoch?.(projectionUniverse,projectionUid);
    const db = getDB();
    const uniRef = db.collection('online_universes').doc(uniId);
    const now = Date.now();

    // Gli snapshot delle flotte sono gia' mantenuti in tempo reale dal radar e
    // dalla lista flotte. Nessuna query periodica e nessun limite che escluda
    // le nuove flotte per colpa di documenti completed storici.
    let activeDocs = G.getLiveFleetDocs(uniId);
    if (activeDocs === null) {
      const uid = getAuth().currentUser?.uid;
      if (!uid) return;
      const key = `${uniId}|${uid}`;
      const state = _fleetListenerFallback.get(key) || { start: now, queried: -Infinity };
      _fleetListenerFallback.set(key, state);
      // Lascia avviare i normali listener per 15s; dopo un errore riprova
      // una volta al minuto con query PER UTENTE, non su tutta la galassia.
      if (now - state.start < 15000 || now - state.queried < 60000) return;
      state.queried = now;
      try {
        const fleetsCol = uniRef.collection('fleets');
        activeDocs = (await G.fetchFleetPartyDocs(fleetsCol, uid))
          .filter((d) => {
            const f = normalizeOnlineFleet(d.data(), d.id);
            return !f.resolved && ['outbound','returning','embargo','occupy'].includes(f.status);
          });
      } catch (e) {
        _mpNotifyError('fallback listener flotte', e);
        return;
      }
    } else {
      _fleetListenerFallback.delete(`${uniId}|${getAuth().currentUser?.uid || ''}`);
    }
    if (activeDocs.length === 0) return;
    // Classifica gli snapshot di parte una volta sola. Quelli di viaggi
    // con ETA numerica certamente futura non richiedono la ricostruzione
    // periodica di carico, inventario e tecnologie. Date legacy o mancanti
    // continuano a usare i fallback della normalizzazione.
    const resolverUid = getAuth().currentUser?.uid;
    if (!resolverUid) return;
    const embargoDocs = [], occupationDocs = [], candidates = [];
    for (const doc of activeDocs) {
      const raw = doc.data();
      if ((raw.attackerUid !== resolverUid && raw.defenderUid !== resolverUid) ||
          raw.resolved === true || raw.status === 'completed') continue;
      if (raw.status === 'embargo') { embargoDocs.push(doc); continue; }
      if (raw.status === 'occupy') { occupationDocs.push(doc); continue; }
      const eta = raw.status === 'outbound' ? raw.arrivalTime : raw.status === 'returning' ? raw.returnTime : null;
      if (Number.isSafeInteger(eta) && eta > now) continue;
      candidates.push({doc, raw});
    }
    if (!embargoDocs.length && !occupationDocs.length && !candidates.length) return;


    // Speed noto alla sessione: non rileggere online_universes a ogni arrivo.
    const activeUniverse = window.UniversumUI?.state?.currentUniverse;
    const sessionSpeed = Number(knownSpeed) || (activeUniverse?.id === uniId ? Number(activeUniverse.speed) : 0);
    const speed = sessionSpeed > 0 ? sessionSpeed : ((await uniRef.get()).data()?.speed || 10);

    // Priorità e limite esistenti: embargo, rientri Occupazione, poi arrivi.
    const embargoReturns = embargoDocs.length ? await processEmbargoFleets(uniRef, embargoDocs, now, speed) : [];
    const occupationReturns = occupationDocs.length ? await returnForfeitedOccupations(uniRef,uniId,resolverUid,occupationDocs,now) : [];
    function canResolve(fleet) {
      return !fleet.resolved && (fleet.status === 'outbound' || fleet.status === 'returning') && _fleetDueTime(fleet) <= now
        && (fleet.attackerUid === resolverUid || fleet.defenderUid === resolverUid)
        && !(fleet.mission==='expedition' && fleet.attackerUid!==resolverUid)
        && !(fleet.status==='returning' && (fleet.originGalatticaKey || fleet.originPlanetId || fleet.occupationRulesVersion===2 || fleet.raidTargetId) && fleet.attackerUid!==resolverUid);
    }
    const compareDue = (a,b) => _fleetDueTime(a.fleet) - _fleetDueTime(b.fleet);
    const arrivedDocs = candidates
      .map(({ doc, raw }) => ({ doc, fleet: normalizeOnlineFleet(raw, doc.id) }))
      .concat(embargoReturns || [],occupationReturns || [])
      .filter(({ fleet }) => canResolve(fleet))
      .sort(compareDue);
    if (arrivedDocs.length === 0) return;

    const currentUid = window.fbAuth?.currentUser?.uid;
    // Requeue only an acknowledged transition, not the listener's stale
    // outbound snapshot. The next transaction always rereads the document;
    // this local projection is only a scheduling hint. Keep the existing
    // budget of ten phase attempts and chronological order within the batch.
    function enqueueReturn(doc, fleet) {
      if (fleet?.status === 'returning' && canResolve(fleet)) {
        arrivedDocs.push({doc,fleet});
        arrivedDocs.sort(compareDue);
      }
    }
    for (let steps=0; arrivedDocs.length && steps<10; steps++) {
      if (getAuth().currentUser?.uid !== resolverUid) break;
      const { doc: fDoc, fleet: fleetNorm } = arrivedDocs.shift();
      const fleetRef = fDoc.ref;
      if (!fleetNorm.targetKey || !fleetNorm.originCoords) {
        await forceCleanupOnlineFleet(uniRef, fleetNorm, fleetRef, 'missing-route');
        continue;
      }
      const targetPlanetRef = uniRef.collection('planets').doc(fleetNorm.targetKey);
      const originPlanetRef = uniRef.collection('planets').doc(coordsToKey(fleetNorm.originCoords));

      let preSnap=null;
      if (fleetNorm.status === 'outbound' && !['attack', 'destroyMoon', 'recall'].includes(fleetNorm.mission)) {
        preSnap = await targetPlanetRef.get().catch(() => null);
        const preEmbargo = preSnap && preSnap.exists ? preSnap.data().embargo : null;
        if (preEmbargo && preEmbargo.attackerUid && preEmbargo.attackerUid !== fleetNorm.attackerUid) {
          try {
            let committedReturn = null;
            await db.runTransaction(async (txR) => {
              committedReturn = null;
              const fs = await txR.get(fleetRef);
              if (!fs.exists) return;
              const cur = normalizeOnlineFleet(fs.data(), fDoc.id);
              const t = Date.now();
              if (cur.resolved || cur.status !== 'outbound' || _fleetDueTime(cur)>t ||
                  getAuth().currentUser?.uid!==resolverUid) return;
              const eta = scheduledOutboundReturn(fs.data(),cur,t);
              txR.update(fleetRef, {
                status: 'returning', phase: 'IN RITORNO', resolved: false,
                arrivalTime: eta, returnTime: eta,
                schemaVersion: FLEET_SCHEMA_VERSION
              });
              txR.set(uniRef.collection('messages').doc(), {
                recipientUid: cur.attackerUid,
                title: `Missione Respinta [${cur.targetKey}]`,
                body: `Il pianeta è sotto embargo di ${preEmbargo.attackerName || 'un altro comandante'}. La tua flotta sta rientrando alla base.`,
                timestamp: t
              });
              committedReturn={...cur,status:'returning',arrivalTime:eta,returnTime:eta};
            });
            enqueueReturn(fDoc,committedReturn);
          } catch (e) {
            console.warn('[MP Embargo] Respingimento flotta rinviato:', e);
          }
          continue;
        }
      }
      let newlyColonizedPlanet = null, colonyRevision = null;
      const creditRef = fleetNorm.status === 'returning' && !fleetNorm.originGalatticaKey
        ? await _resolveCreditRef(uniRef, fleetNorm.attackerUid, fleetNorm.originCoords)
        : null;
      let localReturning = null,galCredit=null,committedReturn=null, resolutionApplied=false;
      const explorationDraws=[];
      // Stessa estrazione in un retry della transazione, come F-EXP.
      // Non è una ricevuta persistente né un RNG autorevole server.
      let attackSeed, spyDraw, spySeed, spyResolutionApplied=false, activationDeferred=false;

      try {
        if (fleetNorm.status==='outbound' && fleetNorm.mission==='occupy' && fleetNorm.occupationRulesVersion===2)
          await stageOccupationActivationAttempt(uniRef,fleetRef,fDoc.data(),preSnap,resolverUid);
        await db.runTransaction(async (tx) => {
          galCredit=null; localReturning=null; committedReturn=null; resolutionApplied=false;
          newlyColonizedPlanet=null; colonyRevision=null; spyResolutionApplied=false; activationDeferred=false;
          const freshFleetSnap = await tx.get(fleetRef);
          if (!freshFleetSnap.exists || freshFleetSnap.data().resolved) return;
          const fleet = normalizeOnlineFleet(freshFleetSnap.data(), fDoc.id);
          if (fleet.status!==fleetNorm.status || getAuth().currentUser?.uid!==resolverUid || !canResolve(fleet)) return;
          if (fleet.status==='returning' && fleet.originGalatticaKey) {
            fleet.cargo = G.returnCargoWithRansom(fleet);
            const eta = _fleetDueTime(fleet)>now ? _fleetDueTime(fleet) : await G.returnGalattica(tx,uniRef,fleetRef,fleet,now,speed);
            if (typeof eta==='number') localReturning={...fleet,arrivalTime:eta};
            else galCredit=eta;
            resolutionApplied=true;
            return;
          }
          if (fleet.status==='returning' && !creditRef) throw Error('Destinazione di rientro indisponibile.');
          if ((fleet.status !== 'outbound' && fleet.status !== 'returning') || _fleetDueTime(fleet) > Date.now()) return;

          const targeted = fleet.status==='outbound' && fleet.targetGalatticaId;
          const selected = targeted ? await tx.get(G.galatticaMarkers(uniId).doc(fleet.targetGalatticaId)) : null;
          const targetSnap = fleet.mission==='expedition' || (targeted && !G.atGalatticaTarget(selected,fleet))
            ? {exists:false} : await tx.get(targetPlanetRef);

          const v2Requested=fleet.status==='outbound' && fleet.mission==='occupy' && fleet.occupationRulesVersion===2;
          const activation=v2Requested
            ? await occupationActivationPreflight(tx,uniRef,fleet,freshFleetSnap.data(),targetSnap) : null;
          if (activation?.retry) { activationDeferred=true; return; }

          const cancelledRaid = fleet.status === 'outbound' && fleet.mission === 'attack' &&
            String(fleet.attackerUid || '').startsWith('npc_raid_') &&
            (!targetSnap.exists || targetSnap.data().ownerUid !== fleet.defenderUid);
          const raidRouteValid=fleet.mission!=='raid' || fleet.status!=='outbound' ||
            (targetSnap.exists && G.validRaidTarget(targetSnap.data(),fleet.attackerUid) &&
              targetSnap.data().id===fleet.raidTargetId && (targetSnap.data().ownerUid || null)===fleet.defenderUid);
          const targetPlanet = !cancelledRaid && raidRouteValid && (!v2Requested || activation) && !targeted && targetSnap.exists ? (fleet.status === 'outbound'
            ? await G.combatPlanet(tx,uniRef,targetSnap,speed,Date.now()) : _effectivePlanetView(targetSnap.data(),speed)) : null;
          const targetBefore = _snapshotForDiff(targetPlanet);
          const targetWasNpc = Boolean(targetPlanet && targetPlanet.isNpc);

          let reportTitle = `Missione ${fleet.mission.toUpperCase()} [${fleet.targetKey}]`;
          let reportBody = 'Missione completata.';
          let returnShips = Object.assign({}, fleet.ships || {});
          let crepuscoloDamaged=Boolean(fleet.crepuscoloDamaged);
          let returnHangars = Array.isArray(fleet.carrierHangars) ? fleet.carrierHangars.slice() : [];
          let returnCargo = Object.assign({ metal: 0, crystal: 0, deuterium: 0 }, fleet.cargo || {});
          let completeNow = fleet.status === 'returning';
          let persistentStatus = null;
          let siegeShips = null;
          let occupationTermsV2=null, occupationBattleResult=null;
          let defenderBody;
          let defenderTitle;

          let creditEvents, receivingPlanet;
          if (v2Requested && !activation) {
            reportTitle = `Occupazione V2 non avviata [${fleet.targetKey}]`;
            reportBody = 'Il bersaglio o il protocollo di attivazione non è verificabile. La flotta rientra integra.';
          } else if (cancelledRaid) {
            // Il raid NPC non ha una base a cui rientrare; nessun nuovo bersaglio.
            completeNow = true;
            returnShips = {};
            returnCargo = {metal:0,crystal:0,deuterium:0};
            reportTitle = `Raid BOT annullato [${fleet.targetKey}]`;
            reportBody = 'Il bersaglio originario non è più disponibile.';
          } else if (fleet.status === 'returning' || fleet.mission === 'recall') {
            // The route lookup happened outside the transaction. Recheck
            // ownership for every return, including ordinary cargo ships,
            // so a conquest between the two phases cannot credit a stranger.
            if (fleet.status==='returning') {
              receivingPlanet = creditRef && (await tx.get(creditRef)).data();
              if (receivingPlanet?.ownerUid !== fleet.attackerUid) throw Error('Colonia di rientro non disponibile.');
            }
            if (fleet.ships?.invictus || fleet.ships?.crepuscolo || fleet.carrierHangars?.length || fleet.ships?.mothership || window.UniversumServices?.ids.some(id=>fleet.ships?.[id])) {
              if (receivingPlanet?.ownerUid !== fleet.attackerUid) throw Error('Colonia di rientro non disponibile.');
              creditEvents = receivingPlanet.inbox?.serviceEvents;
            }
            const returnLabel = fleet.mission === 'recall' || fleet.recalled
              ? 'Flotta rientrata dopo il richiamo'
              : fleet.mission === 'incursion' ? 'Rientro da incursione' : 'Flotta rientrata';
            reportTitle = `${returnLabel} [${coordsToKey(fleet.originCoords)}]`;
            reportBody = 'Le navi sono rientrate alla base con il carico integro.';
          } else if (targeted) {
            if (!G.atGalatticaTarget(selected,fleet)) {
              reportBody='La Galattica selezionata non si trova alle coordinate previste. La flotta rientra senza rimborso del carburante.';
            } else {
              const combat=window.UniversumGalaxy.resolveCombat(fleet.ships,fleet.attackerTech,{
                fleet:{},defenses:selected.data().defenses || {},tech:{},resources:{metal:0,crystal:0,deuterium:0},
                buildings:{},moon:null,bacinoSpaziale:null
              },returnHangars.length ? {attackerTags:{mothership:returnHangars.map(h=>h.id)}} : {});
              returnShips=combat.attackerSurvivors;
              const alive=new Set(combat.attackerTagsAlive?.mothership || []);
              returnHangars=returnHangars.filter(h=>alive.has(h.id));
              if (combat.attackerCrepuscoloDamaged && returnShips.crepuscolo) crepuscoloDamaged=true;
              const stars=returnShips.deathStar || 0;
              if (combat.result==='attacker_win' && stars && Math.random()<1-Math.pow(0.90,stars)) {
                const loss={destroyed:true,destroyedBy:fDoc.id};
                tx.update(selected.ref,loss);
                tx.update(uniRef.collection('galattiche').doc(selected.id),loss);
                if (Math.random()<0.75 && targetSnap.exists && !targetSnap.data().moon && !targetSnap.data().bacinoSpaziale) {
                  tx.update(targetPlanetRef,{moon:window.__UniversumGalaxyModules.makeMoon('Luna')});
                }
                reportBody='Galattica selezionata distrutta.';
              } else reportBody='La Galattica selezionata ha resistito.';
            }
          } else if (fleet.mission === 'raid') {
            const raid=window.UniversumRaiders;
            const currentOwner=targetPlanet?.ownerUid || null;
            const valid=raid && G.validRaidTarget(targetPlanet,fleet.attackerUid) &&
              targetPlanet.id===fleet.raidTargetId && currentOwner===fleet.defenderUid;
            if (!valid) {
              reportTitle='Razzia annullata';
              reportBody='Il bersaglio originale non è più disponibile o è protetto. La flotta rientra.';
            } else {
              const defTech=currentOwner && !targetWasNpc
                ? (await tx.get(uniRef.collection('players').doc(currentOwner))).data()?.researches || {}
                : targetPlanet.tech || {};
              const logic=window.__UniversumGalaxyModules;
              if (targetPlanet.fleet?.mothership) window.UniversumHangars.normalizePlanet(targetPlanet);
              const draw=spyDraw ?? (spyDraw=Math.random());
              const seed=spySeed ?? (spySeed=Math.floor(Math.random()*4294967296));
              const result=raid.resolve({ships:returnShips,attackerTech:fleet.attackerTech,
                target:{...targetPlanet,tech:defTech},cargo:returnCargo,fuelReserve:fleet.raidFuelReserve,
                draw,random:logic.spyBattleRandom(seed),defenderHangars:targetPlanet.mothershipHangars});
              returnShips=result.ships;
              returnCargo=result.cargo;
              const battle=result.battle;
              if (battle) {
                targetPlanet.fleet=battle.defenderFleetSurvivors;
                targetPlanet.defenses=battle.repairedDefenses;
                targetPlanet.mothershipHangars=battle.defenderHangars;
                targetPlanet.debris=logic.mergeSpyDebris(targetPlanet.debris,battle.debris);
              }
              for(const k of ['metal','crystal','deuterium']) targetPlanet.resources[k]-=result.loot[k];
              completeNow=!(returnShips.raider>0);
              if (battle || Object.values(result.loot).some(n=>n>0))
                _writePlanetResult(tx,targetPlanetRef,targetBefore,targetPlanet,fDoc.id,false,false,false,true);
              reportTitle=`Razzia su ${targetPlanet.name} [${fleet.targetKey}]`;
              const {metal,crystal,deuterium}=result.loot;
              reportBody=completeNow ? 'La flotta è stata distrutta durante l’intercettazione. Nessun bottino.'
                : `${result.intercepted?'Flotta intercettata.':'Flotta non intercettata.'} Superstiti: ${returnShips.raider}. Bottino: ${metal} M, ${crystal} C, ${deuterium} D.`;
              defenderTitle=`Razzia subita [${fleet.targetKey}]`;
              defenderBody=`Prelevati: ${metal} M, ${crystal} C, ${deuterium} D.`;
            }
          } else if (fleet.mission === 'spy') {
            const raw=freshFleetSnap.data();
            const probes=Number((raw.ships || raw.fleet)?.espionageProbe || 0);
            const currentOwner=targetPlanet?.ownerUid || null;
            const sameTarget=targetPlanet && currentOwner===(fleet.defenderUid || null) &&
              (fleet.spyTargetId===undefined || Boolean(fleet.spyTargetId && fleet.spyTargetId===targetPlanet.id));
            reportTitle = `Spionaggio [${fleet.targetKey}]`;
            if (!Number.isSafeInteger(probes) || probes<=0) {
              reportBody='Nessuna Sonda Spia valida: scansione non effettuata.';
              if (!Object.values(returnShips).some(q=>q>0) && !Object.values(returnCargo).some(q=>q>0))
                completeNow=true;
            } else if (!sameTarget || (!currentOwner && !targetWasNpc)) {
              reportBody='Il bersaglio originale non è più disponibile. La flotta rientra.';
            } else {
              const defTech = currentOwner && !targetWasNpc
                ? (await tx.get(uniRef.collection('players').doc(currentOwner))).data()?.researches || {}
                : targetPlanet.tech || {};
              const myEsp=Number(fleet.attackerTech?.espionageTech || 0), defEsp=Number(defTech.espionageTech || 0);
              const logic=window.__UniversumGalaxyModules;
              const targetProtected=targetPlanet.embargo && targetPlanet.embargo.attackerUid!==fleet.attackerUid ||
                targetPlanet.occupation && targetPlanet.occupation.occupierUid!==fleet.attackerUid;
              const canFight=fleet.spyTargetId && !targetProtected && currentOwner!==fleet.attackerUid;
              const chance=canFight ? logic.spyInterceptionChance(probes,myEsp,defEsp,targetPlanet.fleet) : 0;
              const list=logic.formatUnitList;
              reportTitle=`Rapporto Spionaggio su ${targetPlanet.name} [${fleet.targetKey}]`;
              reportBody=logic.spySummary(logic.spySnapshot(probes,myEsp,defEsp,targetPlanet,defTech));
              if (chance>0 && (spyDraw ?? (spyDraw=Math.random()))<chance) {
                const seed=spySeed ?? (spySeed=Math.floor(Math.random()*4294967296));
                // Constant space and identical combat in SDK transaction retries.
                const random=logic.spyBattleRandom(seed);
                if (targetPlanet.fleet?.mothership) window.UniversumHangars.normalizePlanet(targetPlanet);
                const battle=logic.resolveSpyInterception(returnShips,fleet.attackerTech,
                  {...targetPlanet,tech:defTech},returnHangars,targetPlanet.mothershipHangars,random);
                returnShips=battle.attackerSurvivors;
                returnHangars=battle.attackerHangars;
                crepuscoloDamaged=crepuscoloDamaged || battle.attackerCrepuscoloDamaged;
                targetPlanet.fleet=battle.defenderFleetSurvivors;
                targetPlanet.defenses=battle.repairedDefenses;
                targetPlanet.mothershipHangars=battle.defenderHangars;
                targetPlanet.debris=logic.mergeSpyDebris(targetPlanet.debris,battle.debris);
                _writePlanetResult(tx,targetPlanetRef,targetBefore,targetPlanet,fDoc.id,false,true);
                reportBody+=` Intercettazione, round: ${battle.roundsPlayed}. Perdite della tua flotta: ${list(battle.attackerLosses)}.`;
                defenderTitle=`Intercettazione sonde [${fleet.targetKey}]`;
                defenderBody=`Perdite della tua flotta e delle difese: ${list(battle.defenderLosses)}. Sonde perse: ${battle.attackerLosses.espionageProbe || 0}.`;
                if (!Object.values(returnShips).some(q=>q>0)) {
                  completeNow=true;
                  returnCargo={metal:0,crystal:0,deuterium:0};
                  tx.update(fleetRef,{ships:returnShips,fleet:returnShips,cargo:returnCargo,carrierHangars:returnHangars});
                  reportBody+=' La flotta è stata distrutta.';
                }
              } else reportBody+=' Sonde perse: 0.';
            }
          } else if (fleet.mission === 'transport' && targetPlanet && (targetPlanet.ownerUid === fleet.attackerUid || !window.UniversumServices?.ids.some(id=>fleet.ships?.[id]))) {
            targetPlanet.resources.metal += returnCargo.metal;
            targetPlanet.resources.crystal += returnCargo.crystal;
            targetPlanet.resources.deuterium += returnCargo.deuterium;
            returnCargo = { metal: 0, crystal: 0, deuterium: 0 };
            _writePlanetResult(tx, targetPlanetRef, targetBefore, targetPlanet, fDoc.id);
            reportTitle = `Consegna Risorse su ${targetPlanet.name}`;
            reportBody = `Consegnati ${fleet.cargo.metal} M, ${fleet.cargo.crystal} C, ${fleet.cargo.deuterium} D.`;
          } else if (fleet.mission === 'deploy' && targetPlanet && targetPlanet.ownerUid === fleet.attackerUid) {
            const special=window.__UniversumGalaxyModules.deployOrdinaryShips(targetPlanet.fleet,returnShips);
            targetPlanet.resources.metal += returnCargo.metal;
            targetPlanet.resources.crystal += returnCargo.crystal;
            targetPlanet.resources.deuterium += returnCargo.deuterium;
            const hasHangars = returnHangars.length > 0;
            // Le Navi Madre schierate mantengono i propri hangar come un evento
            // di accredito atomico, evitando che il checkpoint successivo li ricrei vuoti.
            if (returnHangars.length) {
              window.UniversumHangars.verifyManifest(returnHangars, Number(returnShips.mothership || 0));
              if (targetBefore?.inbox?.hangarReturns?.[fDoc.id]) throw Error('Hangar schierati già accreditati.');
              tx.update(targetPlanetRef,{[`inbox.hangarReturns.${fDoc.id}`]:returnHangars});
              returnHangars=[];
            }
            returnShips = special;
            returnCargo = { metal: 0, crystal: 0, deuterium: 0 };
            completeNow = !Object.keys(special).length;
            _writePlanetResult(tx, targetPlanetRef, targetBefore, targetPlanet, fDoc.id,hasHangars);
            reportTitle = `Schieramento Completato su ${targetPlanet.name}`;
            reportBody = completeNow ? 'La flotta si è unita alla guarnigione locale.' : 'Carico e unità ordinarie consegnati. Le speciali rientrano al Bacino.';
          } else if (fleet.mission === 'colonize') {
            let colonyError='';
            let profileRef, profile, ownedCount;
            if (!targetPlanet && (returnShips.colonyShip || 0)>=1) {
              // Firestore web tx.get accepts documents, not queries. Read the
              // profile inside the transaction BEFORE querying actual ownership.
              // Every successful colonization advances the same profile revision,
              // so a simultaneous transaction must repeat the ownership query.
              if (fleet.attackerUid!==resolverUid) return;
              profileRef=uniRef.collection('players').doc(fleet.attackerUid);
              profile=(await tx.get(profileRef)).data();
              if (!profile || profile.ordinaryDispatchReceipt?.acknowledged===false) return;
              if (profile.serviceRevision!=null && (!Number.isSafeInteger(profile.serviceRevision) || profile.serviceRevision<0)) return;
              const owned=await uniRef.collection('planets').where('ownerUid','==',fleet.attackerUid).get({source:'server'});
              if (owned.metadata?.fromCache) return;
              // Re-read listed documents transactionally: a concurrent loss is
              // counted according to the same snapshot as the colony creation.
              const bodies=await Promise.all(owned.docs.map(d=>tx.get(d.ref)));
              ownedCount=bodies.filter(d=>d.exists&&d.data().ownerUid===fleet.attackerUid).length;
              colonyError=window.UniversumData.colonyLimitError(profile.researches?.astrophysics,ownedCount);
            }
            if (!targetPlanet && (returnShips.colonyShip || 0) >= 1 && !colonyError) {
              const newColony = createStarterPlanetDoc(
                uniId,
                fleet.targetCoords,
                fleet.attackerUid,
                fleet.attackerName,
                `Colonia ${fleet.targetCoords.g}:${fleet.targetCoords.s}:${fleet.targetCoords.p}`,
                false
              );
              Object.assign(newColony,window.__UniversumGalaxyModules.colonyTemperature(fleet.targetCoords));
              // D25-I01: solo la nuova colonia online adotta le risorse base
              // offline. L'helper condiviso (pianeti madre/NPC) resta invariato.
              // Il carico trasportato viene aggiunto subito sotto, come prima.
              newColony.resources = { metal: 1000, crystal: 1000, deuterium: 500 };
              // D26-I01: soltanto le nuove colonie online nascono con i 14
              // edifici a livello 0, come nell'offline. D07, D25 e l'helper
              // createStarterPlanetDoc restano invariati.
              newColony.buildings = {
                metalMine: 0, crystalMine: 0, deuteriumSynth: 0, solarPlant: 0,
                fusionReactor: 0, roboticsFactory: 0, naniteFactory: 0, shipyard: 0,
                metalStorage: 0, crystalStorage: 0, deuteriumTank: 0, researchLab: 0,
                terraformer: 0, hiddenBunker: 0
              };
              newColony.resources.metal += returnCargo.metal;
              newColony.resources.crystal += returnCargo.crystal;
              newColony.resources.deuterium += returnCargo.deuterium;
              returnCargo = { metal: 0, crystal: 0, deuterium: 0 };
              returnShips.colonyShip = Math.max(0, returnShips.colonyShip - 1);
              newColony.fleet = {};
              const shipsLeftAfterColony = Object.values(returnShips).reduce((a, q) => a + Math.max(0, Number(q) || 0), 0);
              completeNow = shipsLeftAfterColony <= 0;
              const beforeRevision=profile.serviceRevision ?? 0;
              if (beforeRevision>=Number.MAX_SAFE_INTEGER) return;
              tx.update(profileRef,{planetCount:ownedCount+1,serviceRevision:beforeRevision+1});
              colonyRevision={before:beforeRevision,after:beforeRevision+1};
              tx.set(targetPlanetRef, newColony);
              newlyColonizedPlanet = newColony;
              reportTitle = `Nuova Colonia Fondata [${fleet.targetCoords.g}:${fleet.targetCoords.s}:${fleet.targetCoords.p}]`;
              reportBody = 'Il pianeta è ora sotto il tuo comando.' + (shipsLeftAfterColony > 0 ? ' Il resto della flotta sta rientrando alla base.' : '');
            } else {
              reportTitle = `Colonizzazione Fallita [${fleet.targetCoords.g}:${fleet.targetCoords.s}:${fleet.targetCoords.p}]`;
              reportBody = (colonyError || 'Lo slot era già occupato o la Colonizzatrice non era disponibile.')+' La flotta rientra alla base.';
            }
          } else if (fleet.mission === 'recycle' && targetPlanet) {
            const {collected,remaining} = window.__UniversumGalaxyModules.collectDebris(returnShips, returnCargo, targetPlanet.debris);
            const {metal:takeM, crystal:takeC} = collected;
            returnCargo.metal += takeM;
            returnCargo.crystal += takeC;
            targetPlanet.debris = remaining;
            _writePlanetResult(tx, targetPlanetRef, targetBefore, targetPlanet, fDoc.id);
            reportTitle = `Raccolta Detriti [${fleet.targetKey}]`;
            reportBody = `Riciclati ${takeM} M e ${takeC} C. Detriti rimasti: ${targetPlanet.debris.metal} M, ${targetPlanet.debris.crystal} C.`;
          } else if (fleet.mission === 'expedition') {
            if (getAuth().currentUser?.uid!==fleet.attackerUid) return;
            const logic=window.__UniversumGalaxyModules;
            let draw=0;
            const nextRandom=()=>{
              const i=draw++;
              return explorationDraws[i] ?? (explorationDraws[i]=Math.random());
            };
            const event=logic.explorationEvent(fleet,nextRandom);
            const effects=await explorationEffects(tx,uniRef,fleet,event,now);
            if (getAuth().currentUser?.uid!==fleet.attackerUid) return;
            const result=logic.resolveExploration(fleet,fleet.attackerTech,effects,nextRandom,event);
            if (result.crepuscoloLost) effects.loseCrepuscolo?.();
            returnShips=result.ships;
            returnCargo=result.cargo;
            returnHangars=result.hangars || [];
            crepuscoloDamaged=crepuscoloDamaged || result.crepuscoloDamaged;
            reportTitle=result.title;
            reportBody=result.body;
            completeNow=result.destroyed;
            if (completeNow) tx.update(fleetRef,{ships:returnShips,fleet:returnShips,cargo:returnCargo,carrierHangars:returnHangars});
          } else if (fleet.mission === 'incursion') {
            const H=window.UniversumHangars;
            if (!H) throw Error('Hangar non disponibile: missione rinviata.');
            H.validateMission(fleet.ships,returnHangars);
            if (!targetPlanet || targetPlanet.ownerUid === fleet.attackerUid ||
                (!targetPlanet.isNpc && !targetPlanet.ownerUid)) {
              reportTitle=`Incursione Annullata [${fleet.targetKey}]`;
              reportBody='Il bersaglio nemico non è più valido. Le Navi Madre rientrano con i propri caccia.';
            } else {
              let defTech={weaponsTech:0,shieldingTech:0,armourTech:0};
              const defenderUid=fleet.defenderUid || targetPlanet.ownerUid;
              if (defenderUid && !targetPlanet.isNpc) {
                const snap=await tx.get(uniRef.collection('players').doc(defenderUid));
                const r=snap.exists ? (snap.data().researches || {}) : {};
                defTech={weaponsTech:Number(r.weaponsTech||0),shieldingTech:Number(r.shieldingTech||0),armourTech:Number(r.armourTech||0)};
              }
              if (targetPlanet.fleet?.mothership) H.normalizePlanet(targetPlanet);
              const battle=H.resolveIncursion(returnHangars,fleet.attackerTech,{
                fleet:targetPlanet.fleet || {},defenses:targetPlanet.defenses || {},
                mothershipHangars:targetPlanet.mothershipHangars || [],
                resources:targetPlanet.resources || {},buildings:targetPlanet.buildings || {},tech:defTech
              },returnCargo);
              targetPlanet.fleet=battle.defenderFleet;
              targetPlanet.mothershipHangars=battle.defenderHangars;
              targetPlanet.defenses=battle.defenderDefenses;
              for (const key of ['metal','crystal','deuterium']) {
                targetPlanet.resources[key]=Math.max(0,(targetPlanet.resources[key]||0)-battle.loot[key]);
                returnCargo[key]=(returnCargo[key]||0)+battle.loot[key];
              }
              targetPlanet.debris={metal:(targetPlanet.debris?.metal||0)+battle.debris.metal,
                crystal:(targetPlanet.debris?.crystal||0)+battle.debris.crystal};
              returnShips=battle.ships;
              returnHangars=battle.carriers;
              reportTitle=`Incursione Planetaria [${fleet.targetKey}]`;
              reportBody=`Orbitale: ${battle.orbit.result}, round ${battle.orbit.roundsPlayed}/3; `+
                `perdite Navi Madre ${battle.orbit.attackerLosses.mothership||0}. `+
                `Planetaria: ${battle.ground.result}, round ${battle.ground.roundsPlayed}/3; `+
                `perdite Caccia ${battle.ground.attackerLosses.lightFighter||0}. `+
                `Navi Madre rientranti ${battle.carriers.length}; Caccia recuperati ${battle.recoveredFighters}, `+
                `persi con i vettori ${battle.lostWithCarriers}. `+
                `Bottino: ${battle.loot.metal} M, ${battle.loot.crystal} C, ${battle.loot.deuterium} D. `+
                `Difese superstiti ${JSON.stringify(battle.defenderDefenses)}. Flotta superstite ${JSON.stringify(battle.defenderFleet)}.`;
              _writePlanetResult(tx,targetPlanetRef,targetBefore,targetPlanet,fDoc.id);
            }
          } else if (
            (fleet.mission === 'attack' || fleet.mission === 'destroyMoon' || fleet.mission === 'blockade' || fleet.mission === 'embargo' || fleet.mission === 'occupy') &&
            targetPlanet &&
            window.UniversumGalaxy?.resolveCombat
          ) {
            const defenderUidForTech = fleet.defenderUid || targetPlanet.ownerUid || null;
            let defenderTech = { weaponsTech: 0, shieldingTech: 0, armourTech: 0 };
            let defenderPlanetCount = 0;
            if (defenderUidForTech && !targetPlanet.isNpc) {
              const defenderSnap = await tx.get(uniRef.collection('players').doc(defenderUidForTech));
              if (defenderSnap.exists) {
                const defResearches = defenderSnap.data().researches || {};
                defenderPlanetCount = Number(defenderSnap.data().planetCount || 0);
                defenderTech = {
                  weaponsTech: Number(defResearches.weaponsTech || 0),
                  shieldingTech: Number(defResearches.shieldingTech || 0),
                  armourTech: Number(defResearches.armourTech || 0)
                };
              }
            }

            if (targetPlanet.fleet?.mothership) window.UniversumHangars?.normalizePlanet(targetPlanet);
            const defendingHangars = targetPlanet.mothershipHangars || [];
            const ordinary=fleet.mission==='attack' && fleet.combatVersion===1;
            if (ordinary) {
              if (targetWasNpc) defenderTech=targetPlanet.tech || defenderTech;
              attackSeed ??= Math.floor(Math.random()*4294967296);
            }
            const combat = window.UniversumGalaxy.resolveCombat(
              fleet.ships,
              fleet.attackerTech,
              {
                fleet: targetPlanet.fleet || {},
                defenses: targetPlanet.defenses || {},
                tech: defenderTech,
                resources: targetPlanet.resources,
                buildings: targetPlanet.buildings || {},
                moon: targetPlanet.moon || null
              },
              {
                ...(ordinary ? {ordinaryAttack:true,cargo:returnCargo,
                  random:window.__UniversumGalaxyModules.spyBattleRandom(attackSeed)} : {}),
                ...(returnHangars.length ? {attackerTags:{mothership:returnHangars.map(h=>h.id)}} : {}),
                ...(defendingHangars.length ? {defenderTags:{mothership:defendingHangars.map(h=>h.id)}} : {})
              }
            );
            if (combat.attackerCrepuscoloDamaged && combat.attackerSurvivors.crepuscolo) crepuscoloDamaged=true;
            if (defendingHangars.length) {
              const alive=new Set(combat.defenderTagsAlive?.mothership || []);
              targetPlanet.mothershipHangars=defendingHangars.filter(h=>alive.has(h.id));
            }
            if (returnHangars.length) {
              const alive=new Set(combat.attackerTagsAlive?.mothership || []);
              returnHangars=returnHangars.filter(h=>alive.has(h.id));
            }

            targetPlanet.fleet = combat.defenderFleetSurvivors || combat.defenderSurvivors || {};
            targetPlanet.defenses = combat.repairedDefenses || combat.defenderDefenseSurvivors || {};
            if (!v2Requested || combat.debris.metal || combat.debris.crystal) targetPlanet.debris = {
              metal: (targetPlanet.debris?.metal || 0) + combat.debris.metal,
              crystal: (targetPlanet.debris?.crystal || 0) + combat.debris.crystal
            };

            if (fleet.mission === 'attack') {
              targetPlanet.resources.metal = Math.max(0, targetPlanet.resources.metal - combat.loot.metal);
              targetPlanet.resources.crystal = Math.max(0, targetPlanet.resources.crystal - combat.loot.crystal);
              targetPlanet.resources.deuterium = Math.max(0, targetPlanet.resources.deuterium - combat.loot.deuterium);
              returnShips = combat.attackerSurvivors;
              returnCargo.metal += combat.loot.metal;
              returnCargo.crystal += combat.loot.crystal;
              returnCargo.deuterium += combat.loot.deuterium;
              reportTitle = `Battaglia PvP su ${targetPlanet.name} [${fleet.targetKey}]`;
              reportBody = `Esito: ${combat.result}. Bottino: ${combat.loot.metal} M, ${combat.loot.crystal} C, ${combat.loot.deuterium} D.`;

              if (String(fleet.attackerUid || '').startsWith('npc_raid_')) {
                completeNow = true;
                returnShips = {};
                returnCargo = { metal: 0, crystal: 0, deuterium: 0 };
                reportTitle = `Raid BOT ${combat.result === 'attacker_win' ? 'riuscito' : 'respinto'} su ${targetPlanet.name}`;
              } else if (ordinary && fleet.attackReturnVersion===1 && !Object.values(returnShips).some(n=>n>0)) {
                completeNow=true;
                returnCargo={metal:0,crystal:0,deuterium:0};
                returnHangars=[];
                reportBody+=' Flotta distrutta. Nessun rientro di navi o carico.';
              } else {
              const unitsLeft = (m) => Object.values(m || {}).reduce((a, q) => a + Math.max(0, Number(q) || 0), 0);
              const noDefendersLeft = unitsLeft(targetPlanet.fleet) === 0 && unitsLeft(targetPlanet.defenses) === 0;
              const hasConquestShip = (returnShips.colonyShip || 0) >= 1 || (returnShips.mothership || 0) >= 1;
              const canConquerOwner = targetWasNpc || defenderPlanetCount > 1;
              if (combat.result === 'attacker_win' && noDefendersLeft && hasConquestShip && targetPlanet.ownerUid !== fleet.attackerUid && !canConquerOwner) {
                reportBody += " Conquista impossibile: è l'ultimo pianeta del giocatore.";
              }
              if (combat.result === 'attacker_win' && noDefendersLeft && hasConquestShip && targetPlanet.ownerUid !== fleet.attackerUid && canConquerOwner) {
                const marker = targetPlanet.occupation;
                const registered = marker?.version === 2;
                const occupationSlot = registered ? await expiredOccupationSlot(tx,uniRef,fleet.targetKey,targetPlanet) : null;
                if (registered && !occupationSlot) {
                  reportBody += " Conquista non effettuata: l'Occupazione è ancora attiva o la sua conclusione non è verificabile.";
                } else {
                  const siegeIds = Array.from(new Set([targetPlanet.embargo?.fleetId, registered ? null : marker?.fleetId].filter(Boolean)));
                  // Una flotta di Occupazione V2 può coincidere soltanto con la
                  // sua missione. Il terzo risolve la conquista, non il suo rientro.
                  const siegeSnaps = [];
                  for (const sid of siegeIds) {
                    if (!registered || sid !== marker.fleetId) siegeSnaps.push(await tx.get(uniRef.collection('fleets').doc(sid)));
                  }
                  for (const sSnap of siegeSnaps) {
                    if (!sSnap.exists) continue;
                    const sf = normalizeOnlineFleet(sSnap.data(), sSnap.id);
                    if (sf.resolved || (sf.status !== 'embargo' && sf.status !== 'occupy')) continue;
                    // P1 FIX: usa la velocità reale già in scope (era hardcoded 10)
                    const sDurSec = window.UniversumGalaxy?.getFleetSpeedAndFuel
                      ? Math.max(5, window.UniversumGalaxy.getFleetSpeedAndFuel({ speed: speed, researches: {} }, sf.ships, window.UniversumGalaxy.calculateDistance(sf.targetCoords, sf.originCoords)).durationSec || 60)
                      : 60;
                    tx.update(sSnap.ref, {
                      status: 'returning', phase: 'IN RITORNO', resolved: false,
                      arrivalTime: now + sDurSec * 1000, returnTime: now + sDurSec * 1000
                    });
                  }
                  if (occupationSlot) {
                    const proof=G.occupationForfeitureRecord(fleet.targetKey,targetPlanet,marker);
                    tx.update(occupationSlot,{forfeitedAt:proof.forfeitedAt});
                    tx.set(uniRef.collection('occupationForfeitures').doc(proof.fleetId),proof);
                  }
                  if ((returnShips.colonyShip || 0) >= 1) returnShips.colonyShip -= 1;
                  targetPlanet.ownerUid = fleet.attackerUid;
                  targetPlanet.ownerName = fleet.attackerName;
                  targetPlanet.isNpc = false;
                  targetPlanet.embargo = null;
                  targetPlanet.occupation = null;
                  targetPlanet.defenses = {};
                  targetPlanet.fleet = {};
                  reportTitle = `Pianeta Conquistato: ${targetPlanet.name} [${fleet.targetKey}]!`;
                  reportBody = `Hai annientato le difese e annesso ${targetPlanet.name} al tuo Impero.`;
                }
              }
              }
            } else if (fleet.mission === 'destroyMoon') {
              const hadMoon = Boolean(targetPlanet.moon);
              const dsCount = Math.max(0, Math.floor(Number(combat.attackerSurvivors?.deathStar || 0)));
              const destroyChance = 1 - Math.pow(0.90, dsCount);
              let moonDestroyed = false;
              if (combat.result === 'attacker_win' && dsCount > 0 && hadMoon && Math.random() < destroyChance) {
                targetPlanet.moon = null;
                moonDestroyed = true;
              }
              targetPlanet.resources.metal = Math.max(0, targetPlanet.resources.metal - combat.loot.metal);
              targetPlanet.resources.crystal = Math.max(0, targetPlanet.resources.crystal - combat.loot.crystal);
              targetPlanet.resources.deuterium = Math.max(0, targetPlanet.resources.deuterium - combat.loot.deuterium);
              returnShips = combat.attackerSurvivors;
              returnCargo.metal += combat.loot.metal;
              returnCargo.crystal += combat.loot.crystal;
              returnCargo.deuterium += combat.loot.deuterium;
              reportTitle = `Distruzione Luna/Bacino [${fleet.targetKey}]`;
              if (moonDestroyed) {
                reportBody = 'La Morte Nera ha polverizzato la Luna nemica con tutti i suoi edifici.';
              } else if (!hadMoon) {
                reportBody = 'Il pianeta non ha alcuna Luna da distruggere.';
              } else if (dsCount === 0) {
                reportBody = 'Nessuna Morte Nera nella flotta: missione fallita.';
              } else {
                reportBody = 'La Luna ha resistito al superlaser.';
              }
            } else if (fleet.mission === 'blockade' || fleet.mission === 'embargo') {
              if (combat.result === 'attacker_win') {
                targetPlanet.embargo = {
                  attackerUid: fleet.attackerUid,
                  attackerName: fleet.attackerName,
                  originCoords: fleet.originCoords,
                  ships: combat.attackerSurvivors,
                  ransom: fleet.ransom,
                  deuterium: Number(fleet.cargo?.deuterium || 0),
                  fleetId: fDoc.id,
                  startedAt: now
                };
                persistentStatus = 'embargo';
                siegeShips = combat.attackerSurvivors;
                returnShips = {};
                reportTitle = `Embargo Stabilito su ${targetPlanet.name} [${fleet.targetKey}]`;
                reportBody = `Spazio aereo bloccato. Riscatto richiesto: ${fleet.ransom.metal} M, ${fleet.ransom.crystal} C, ${fleet.ransom.deuterium} D.`;
              } else {
                returnShips = combat.attackerSurvivors;
                reportTitle = `Tentativo di Embargo Respinto [${fleet.targetKey}]`;
                reportBody = `Le difese di ${targetPlanet.name} hanno respinto il blocco navale.`;
              }
            } else if (fleet.mission === 'occupy') {
              if (v2Requested) {
                const O=window.UniversumOccupation;
                const survivors=combat.attackerSurvivors || {};
                if (!['attacker_win','defender_win','draw'].includes(combat.result))
                  throw Error('Occupazione: risultato del combattimento non valido.');
                occupationBattleResult=combat.result;
                if (combat.result==='attacker_win' && Object.values(survivors).some(n=>n>0)) {
                  const {capacity}=O.fleetStats(survivors);
                  const clock=O.start(survivors,fleet.cargo,activation.startedAt);
                  const epoch=fleet.id, targetId=activation.targetId;
                  occupationTermsV2={...clock,capacity,targetId,epoch};
                  const {startedAt,endAt}=clock;
                  tx.set(activation.slotRef,{fleetId:fleet.id,epoch,targetId,ownerUid:activation.owner,endAt,forfeitedAt:null});
                  if (activation.oldProof) tx.set(
                    uniRef.collection('occupationForfeitures').doc(activation.oldProof.fleetId),activation.oldProof);
                  targetPlanet.occupation={version:2,fleetId:fleet.id,epoch,startedAt,endAt,occupierUid:fleet.attackerUid,
                    originCoords:fleet.originCoords,garrisonShips:survivors,ransom:fleet.ransom};
                  persistentStatus='occupy';
                  siegeShips=survivors;
                  returnShips={};
                  reportTitle=`Occupazione V2 avviata [${fleet.targetKey}]`;
                  reportBody='Battaglia vinta. Guarnigione schierata con riserva separata.';
                } else {
                  // L'esito del motore resta valido anche quando l'Occupazione non si avvia.
                  // Una flotta distrutta non riporta navi, hangar o carico.
                  returnShips=survivors;
                  if (!Object.values(returnShips).some(n=>n>0)) returnCargo={metal:0,crystal:0,deuterium:0};
                  reportTitle=`Occupazione V2 respinta [${fleet.targetKey}]`;
                  reportBody=`Esito: ${combat.result}. Nessuna guarnigione schierata.`;
                }
              } else if (targetPlanet.occupation?.version === 2) {
                returnShips = combat.attackerSurvivors;
                reportBody = "La missione precedente non può sostituire un'Occupazione registrata.";
              } else if (combat.result === 'attacker_win') {
                targetPlanet.occupation = {
                  occupierUid: fleet.attackerUid,
                  occupierName: fleet.attackerName,
                  originCoords: fleet.originCoords,
                  garrisonShips: combat.attackerSurvivors,
                  ransom: fleet.ransom,
                  prelievoAccumulato: { metal: 0, crystal: 0, deuterium: 0 },
                  fleetId: fDoc.id,
                  startedAt: now,
                  lastTributeAt: now
                };
                persistentStatus = 'occupy';
                siegeShips = combat.attackerSurvivors;
                returnShips = {};
                reportTitle = `Pianeta Occupato: ${targetPlanet.name} [${fleet.targetKey}]`;
                reportBody = `Guarnigione schierata. Tributi automatici del 5% ogni 24h attivi.`;
              } else {
                returnShips = combat.attackerSurvivors;
                reportTitle = `Occupazione Respinta [${fleet.targetKey}]`;
                reportBody = `Assalto fallito su ${targetPlanet.name}.`;
              }
            }

            const fmtUnits = (map) => {
              const Data = window.UniversumData;
              const parts = Object.entries(map || {})
                .filter(([, cnt]) => Number(cnt) > 0)
                .map(([id, cnt]) => `${(Data?.SHIPS?.[id] || Data?.DEFENSES?.[id])?.name || id} x${Number(cnt).toLocaleString('it-IT')}`);
              return parts.length > 0 ? parts.join(', ') : 'nessuna';
            };
            reportBody += ` Dettagli battaglia — Round: ${combat.roundsPlayed}. Perdite attaccante: ${fmtUnits(combat.attackerLosses)}. Perdite difensore: ${fmtUnits(combat.defenderLosses)}. Superstiti attaccante: ${fmtUnits(combat.attackerSurvivors)}. Superstiti difensore: ${fmtUnits(combat.defenderFleetSurvivors)} (flotta), ${fmtUnits(combat.repairedDefenses)} (difese). Detriti: ${combat.debris.metal.toLocaleString('it-IT')} M, ${combat.debris.crystal.toLocaleString('it-IT')} C.`;

            _writePlanetResult(tx, targetPlanetRef, targetBefore, targetPlanet, fDoc.id, false, false, v2Requested);
          }

          // Riduzione di Nave Madre per eventi non bellici: nessun hangar
          // può tornare senza il proprio vettore fisico.
          if (!persistentStatus && returnHangars.length > Number(returnShips.mothership || 0)) {
            returnHangars=returnHangars.slice(0,Math.max(0,Math.floor(Number(returnShips.mothership || 0))));
          }
          if (completeNow && fleet.status === 'returning' && creditRef) {
            const dockReturn=fleet.originPlanetId && (returnShips.invictus || returnShips.crepuscolo);
            if (dockReturn || returnHangars.length) {
              if (receivingPlanet?.ownerUid!==fleet.attackerUid) throw Error('Destinazione di rientro non più disponibile.');
              if (dockReturn) {
                tx.update(creditRef,{[`inbox.dockReturns.${fDoc.id}`]:{originPlanetId:fleet.originPlanetId,
                  originCoords:fleet.originCoords,birthBacinoAt:fleet.birthBacinoAt ?? null,arrivedAt:now,
                  crepuscoloDamaged:Boolean(fleet.crepuscoloDamaged),ships:{invictus:returnShips.invictus || 0,crepuscolo:returnShips.crepuscolo || 0}}});
                delete returnShips.invictus; delete returnShips.crepuscolo;
              }
            }
            if (returnHangars.length) {
              if (Number(returnShips.mothership || 0)!==returnHangars.length) throw Error('Rientro Nave Madre inconsistente.');
              tx.update(creditRef,{[`inbox.hangarReturns.${fDoc.id}`]:returnHangars});
            }
            const delivery = G.returnCargoWithRansom({...fleet,cargo:returnCargo});
            _inboxCredit(tx, creditRef, {
              resources: delivery,
              fleet: returnShips
            },creditEvents,returnShips.mothership ? {kind:returnHangars.length ? 'return' : 'stock',id:fDoc.id} : null);
          }

          if (persistentStatus) {
            tx.update(fleetRef, {
              status: persistentStatus,
              phase: persistentStatus === 'embargo' ? 'IN EMBARGO' : 'IN OCCUPAZIONE',
              resolved: false,
              ships: siegeShips || {},
              carrierHangars:returnHangars,
              ...(crepuscoloDamaged ? {crepuscoloDamaged:true} : {}),
              fleet: siegeShips || {},
              siegeDeuterium: persistentStatus === 'embargo' ? Number(fleet.cargo?.deuterium || 0) : 0,
              siegeStartedAt: occupationTermsV2?.startedAt ?? now,
              lastSiegeTickAt: occupationTermsV2?.startedAt ?? now,
              ...(occupationTermsV2 ? {occupationTermsV2,occupationBattleResult} : {}),
              schemaVersion: FLEET_SCHEMA_VERSION
            });
          } else if (completeNow) {
            tx.update(fleetRef, {
              status: 'completed', phase: 'COMPLETATA', resolved: true, completedAt: now,
              ...((['raid','colonize'].includes(fleet.mission) ||
                  (fleet.mission==='attack' && fleet.attackReturnVersion===1)) && fleet.status==='outbound'
                ? {ships:returnShips,fleet:returnShips,cargo:returnCargo,carrierHangars:returnHangars} : {}),
              schemaVersion: FLEET_SCHEMA_VERSION
            });
          } else {
            const dueReturnAt = scheduledOutboundReturn(freshFleetSnap.data(),fleet,now);
            localReturning = { ships: returnShips, cargo: returnCargo, carrierHangars:returnHangars, arrivalTime: dueReturnAt };
            committedReturn={...fleet,...localReturning,status:'returning',fleet:returnShips,returnTime:dueReturnAt,
              ...(occupationBattleResult ? {occupationBattleResult} : {}),...(crepuscoloDamaged ? {crepuscoloDamaged:true} : {})};
            tx.update(fleetRef, {
              status: 'returning',
              phase: 'IN RITORNO',
              resolved: false,
              ships: returnShips,
              fleet: returnShips,
              cargo: returnCargo,
              carrierHangars:returnHangars,
              ...(occupationBattleResult ? {occupationBattleResult} : {}),
              ...(crepuscoloDamaged ? {crepuscoloDamaged:true} : {}),
              arrivalTime: dueReturnAt,
              returnTime: dueReturnAt,
              schemaVersion: FLEET_SCHEMA_VERSION
            });
          }

          const reportId = ['expedition','spy'].includes(fleet.mission) ? (fleet.mission==='expedition' ? 'exp' : 'spy')+'_'+fDoc.id+'_'+fleet.status : null;
          const reports = uniRef.collection('messages');
          const msgAttRef = reportId ? reports.doc(reportId) : reports.doc();
          tx.set(msgAttRef, {
            recipientUid: fleet.attackerUid,
            type: fleet.mission,
            title: reportTitle,
            body: reportBody,
            timestamp: now
          });

          if (fleet.status === 'outbound' && fleet.mission!=='expedition' && fleet.defenderUid && fleet.defenderUid !== fleet.attackerUid && !targetWasNpc && (!['spy','raid'].includes(fleet.mission) || defenderBody)) {
            const msgDefRef = fleet.mission==='spy' ? reports.doc('spy_'+fDoc.id+'_defender') : reports.doc();
            tx.set(msgDefRef, {
              recipientUid: fleet.defenderUid,
              title: defenderTitle || reportTitle,
              body: defenderBody || `Comandante: ${fleet.attackerName}. ${reportBody}`,
              timestamp: now
            });
          }
          if (fleet.mission==='spy' && fleet.status==='outbound') spyResolutionApplied=true;
          resolutionApplied=true;
        });
        enqueueReturn(fDoc,committedReturn);

        // Se un altro risolutore ha già concluso l'andata, questo callback
        // non deve rimuovere dalla memoria una flotta ancora in rientro.
        if (!resolutionApplied || activationDeferred || (fleetNorm.mission==='spy' && fleetNorm.status==='outbound' && !spyResolutionApplied)) continue;
        const currentLocal = window.UniversumUI?.state?.currentUniverse;
        const localUni = currentLocal && currentLocal===projectionUniverse && currentLocal.id===uniId &&
          getAuth().currentUser?.uid===projectionUid &&
          G.ordinaryRecoveryEpoch?.(currentLocal,projectionUid)===projectionEpoch &&
          !G.ordinaryCheckpointBlocked?.(currentLocal,null,projectionUid) ? currentLocal : null;
        if (localUni?.id===uniId && galCredit && localUni.galatticaVersions?.[galCredit.key]===galCredit.previous) {
          const gal=localUni.galattiche.find(g=>g.id===galCredit.id);
          if (gal) {
            window.UniversumHangars.restore(gal,galCredit.manifest);
            for (const [id,n] of Object.entries(galCredit.ships)) gal.orbitingFleet[id]=(gal.orbitingFleet[id] || 0)+n;
            for (const k of ['metal','crystal','deuterium']) gal.resources[k]+=galCredit.cargo[k] || 0;
            localUni.galatticaVersions[galCredit.key]++;
          }
        }
        if (localUni && fleetNorm.attackerUid === currentUid) {
          if (localReturning) {
            const localFleet = (localUni.fleetsInFlight || []).find((f) => f.id === fDoc.id);
            if (localFleet) {
              localFleet.status = 'returning';
              localFleet.phase = 'IN RITORNO';
              localFleet.ships = localReturning.ships;
              localFleet.fleet = localReturning.ships;
              localFleet.cargo = localReturning.cargo;
              localFleet.carrierHangars = localReturning.carrierHangars;
              localFleet.arrivalTime = localReturning.arrivalTime;
              localFleet.returnTime = localReturning.arrivalTime;
            }
          } else {
            localUni.fleetsInFlight = (localUni.fleetsInFlight || []).filter((f) => f.id !== fDoc.id);
          }
          if (colonyRevision && (localUni.serviceRevision ?? 0)===colonyRevision.before)
            localUni.serviceRevision=colonyRevision.after;
          if (newlyColonizedPlanet && !localUni.planets.some((p) => p.id === newlyColonizedPlanet.id)) {
            localUni.planets.push(newlyColonizedPlanet);
            window.UniversumUI?.refreshPlanetSelector?.();
            window.UniversumUI?.toast?.(`Nuova colonia fondata: ${newlyColonizedPlanet.name}!`, 'success');
          }
        }
      } catch (err) {
        if (err?.code==='permission-denied' && fleetNorm.mission==='colonize' &&
            fleetNorm.status==='outbound' && resolverUid===fleetNorm.attackerUid &&
            getAuth().currentUser?.uid===resolverUid) {
          // A concurrent tab may have committed between our read and write.
          // A denial alone proves nothing: confirm this exact mission on the
          // server and let the existing roster refresh the local projection.
          try {
            const saved=await fleetRef.get({source:'server'});
            const raw=saved.data();
            if (saved.exists && saved.metadata?.fromCache===false && saved.metadata.hasPendingWrites===false &&
                raw?.mission==='colonize' && raw.attackerUid===resolverUid &&
                getAuth().currentUser?.uid===resolverUid) {
              const settled=normalizeOnlineFleet(raw,saved.id);
              if (settled.targetKey===fleetNorm.targetKey && settled.originCoords &&
                  coordsToKey(settled.originCoords)===coordsToKey(fleetNorm.originCoords) &&
                  ((raw.status==='completed' && raw.resolved===true && raw.phase==='COMPLETATA') ||
                   (raw.status==='returning' && raw.resolved===false && raw.phase==='IN RITORNO'))) continue;
            }
          } catch (_) { /* no authoritative evidence; keep the original error */ }
        }
        if (fleetNorm.status==='returning' && fleetNorm.occupationTermsV2 &&
            getAuth().currentUser?.uid===fleetNorm.attackerUid) {
          // Una seconda sessione può ricevere un rifiuto dopo che il primo
          // commit è riuscito. Non dedurre mai l'esito dall'errore del commit.
          try {
            const saved=await fleetRef.get({source:'server'});
            const state=saved.data();
            if (saved.metadata?.fromCache===false && saved.metadata.hasPendingWrites===false &&
                state?.status==='completed' && state.resolved===true &&
                state.attackerUid===fleetNorm.attackerUid && getAuth().currentUser?.uid===state.attackerUid &&
                state.occupationTermsV2?.epoch===fleetNorm.occupationTermsV2.epoch) continue;
          } catch (_) { /* esito non verificabile: conserva il normale errore */ }
        }
        _mpNotifyError('risoluzione flotta', err);
        // AT21-I01: un errore di elaborazione non conclude né annulla la missione.
        // La transazione fallita non registra accrediti o perdite: manteniamo
        // intatti flotta e carico persistenti, per il prossimo tentativo.
        // Il recupero esplicito di rotte invalide e la riparazione AT02
        // restano gestiti separatamente da forceCleanupOnlineFleet.
      }
    }
  }

  Object.assign(G, { resolveArrivedOnlineFleets, clearOccupationReturnChecks });

})();
