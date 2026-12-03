/** UNIVERSUM / modules/online/sieges.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';
  const G = window.__UniversumMPModules;
  const { OCCUPATION_SWEEP_MIN_MS, _occupationSweepAt } = window.__UniversumMPVariables;
  // Bridge lazy per le funzioni definite negli altri moduli.
  const _effectivePlanetView = (...args) => G._effectivePlanetView(...args);
  const _fleetDueTime = (...args) => G._fleetDueTime(...args);
  const _inboxCredit = (...args) => G._inboxCredit(...args);
  const _mpNotifyError = (...args) => G._mpNotifyError(...args);
  const _resolveCreditRef = (...args) => G._resolveCreditRef(...args);
  const coordsToKey = (...args) => G.coordsToKey(...args);
  const forceCleanupOnlineFleet = (...args) => G.forceCleanupOnlineFleet(...args);
  const getAuth = (...args) => G.getAuth(...args);
  const getDB = (...args) => G.getDB(...args);
  const migrateOnlineFleets = (...args) => G.migrateOnlineFleets(...args);
  const normalizeOnlineFleet = (...args) => G.normalizeOnlineFleet(...args);
  const resolveArrivedOnlineFleets = (...args) => G.resolveArrivedOnlineFleets(...args);



  async function repairStuckMissions(uniId) {
    const guard=G.ordinaryMutationGuard({id:uniId});
    try {
    guard.check();
    await migrateOnlineFleets(uniId, { force: true });
    guard.check();
    await resolveArrivedOnlineFleets(uniId);
    const db = getDB();
    const uniRef = db.collection('online_universes').doc(uniId);
    const uid = getAuth().currentUser?.uid;
    if (!uid) return 0;
    const docs = await G.fetchFleetPartyDocs(uniRef.collection('fleets'), uid);
    let repaired = 0;
    const now = Date.now();
    for (const d of docs) {
      const fleet = normalizeOnlineFleet(d.data(), d.id);
      const uid = getAuth().currentUser?.uid;
      if (!uid || (fleet.attackerUid !== uid && fleet.defenderUid !== uid)) continue;
      if (fleet.resolved) continue;
      if (fleet.status === 'embargo' || fleet.status === 'occupy' || fleet.occupationTermsV2) continue;
      if (_fleetDueTime(fleet) <= now) {
        guard.check();
        await forceCleanupOnlineFleet(uniRef, fleet, d.ref, 'repair-button');
        repaired++;
      }
    }
    return repaired;
    } finally { guard.release(); }
  }


  async function processAllOccupations(uniId, { onlyUid = null } = {}) {
    const db = getDB();
    if (!uniId) return;
    const uniRef = db.collection('online_universes').doc(uniId);
    const planetsCol = uniRef.collection('planets');
    const query = onlyUid
      ? planetsCol.where('occupation.occupierUid', '==', onlyUid)
      : planetsCol.where('occupation.occupierUid', '!=', null).limit(50);
    const snap = await query.get().catch(() => null);
    if (!snap || !snap.docs || snap.docs.length === 0) return;

    const DAY_MS = 24 * 3600 * 1000;
    const due = snap.docs.filter((doc) => {
      const occ = doc.data().occupation;
      const last = Number(occ?.lastTributeAt || occ?.startedAt || 0);
      return occ?.version !== 2 && occ?.originCoords && last && Date.now() - last >= DAY_MS;
    });
    if (!due.length) return;

    for (const pDoc of due) {
      const occ = pDoc.data().occupation;

      const creditRef = await _resolveCreditRef(uniRef, occ.occupierUid, occ.originCoords);
      if (!creditRef) continue;

      await db.runTransaction(async (tx) => {
        const freshTarget = await tx.get(pDoc.ref);
        if (!freshTarget.exists) return;

        const tData = freshTarget.data();
        const o = tData.occupation;
        if (!o || o.version === 2 || o.occupierUid !== occ.occupierUid || o.fleetId !== occ.fleetId ||
            !o.originCoords || coordsToKey(o.originCoords) !== coordsToKey(occ.originCoords) ||
            o.startedAt !== occ.startedAt) return;

        const last = Number(o.lastTributeAt || o.startedAt || 0);
        const now = Date.now();
        const cycles = Math.floor((now - last) / DAY_MS);
        if (!last || cycles < 1) return;
        // Verifica puntuale solo per un tributo realmente maturato, nella stessa
        // transazione del prelievo: la colonia può avere cambiato proprietario.
        const receiving = await tx.get(creditRef);
        if (!receiving.exists || receiving.data().ownerUid !== o.occupierUid) return;

        // La velocità economica può cambiare durante la transazione. Una UI
        // arretrata o una lettura fallita non deve cambiare il tributo maturato.
        let occSpeed = 1;
        if (!(tData.isNpc && tData.growthEnabled === false)) {
          const universe = await tx.get(uniRef);
          if (!universe.exists) return;
          const savedSpeed = universe.data().speed;
          occSpeed = savedSpeed == null ? 10 : Number(savedSpeed);
          if (!Number.isFinite(occSpeed) || occSpeed <= 0) return;
        }
        const eff = await G.occupationStock(tx,uniRef,tData,occSpeed,now);
        const rate = Math.min(0.5, 0.05 * cycles);
        const tribM = Math.floor((eff.resources.metal || 0) * rate);
        const tribC = Math.floor((eff.resources.crystal || 0) * rate);
        const tribD = Math.floor((eff.resources.deuterium || 0) * rate);

        const FV = firebase.firestore.FieldValue;
        const upd = {
          'occupation.lastTributeAt': last + cycles * DAY_MS,
          'occupation.lastTributeCreditKey': creditRef.id,
          'occupation.prelievoAccumulato': {
            metal: Number(o.prelievoAccumulato?.metal || 0) + tribM,
            crystal: Number(o.prelievoAccumulato?.crystal || 0) + tribC,
            deuterium: Number(o.prelievoAccumulato?.deuterium || 0) + tribD
          }
        };
        if (tData.isNpc) {
          upd['resources.metal'] = Math.max(0, eff.resources.metal - tribM);
          upd['resources.crystal'] = Math.max(0, eff.resources.crystal - tribC);
          upd['resources.deuterium'] = Math.max(0, eff.resources.deuterium - tribD);
          upd.lastUpdated = eff.lastUpdated;
          if (tData.inbox?.resources) upd['inbox.resources'] = FV.delete();
        } else {
          if (tribM) upd['inbox.resources.metal'] = FV.increment(-tribM);
          if (tribC) upd['inbox.resources.crystal'] = FV.increment(-tribC);
          if (tribD) upd['inbox.resources.deuterium'] = FV.increment(-tribD);
        }
        tx.update(pDoc.ref, upd);
        _inboxCredit(tx, creditRef, { resources: { metal: tribM, crystal: tribC, deuterium: tribD } });
      }).catch((e) => console.warn('[MP Occupazioni] Tributo rinviato:', e));
    }
  }


  async function sweepOccupationsThrottled(uniId) {
    const last = _occupationSweepAt.get(uniId) || 0;
    if (Date.now() - last < OCCUPATION_SWEEP_MIN_MS) return;
    _occupationSweepAt.set(uniId, Date.now());
    const uid = getAuth().currentUser?.uid;
    if (uid) await processAllOccupations(uniId, { onlyUid: uid });
  }


  async function processOnlineOccupations(uniId) {
    const user = getAuth().currentUser;
    if (!user || !uniId) return;
    await processAllOccupations(uniId, { onlyUid: user.uid });
  }


  // P1 FIX: legge la velocità reale dell'universo prima di calcolare il viaggio di ritorno
  async function _transitionSiegeFleetToReturning(uniRef, targetKey, { pendingRansom = null } = {}) {
    const db = getDB();
    const snap = await uniRef.collection('fleets').where('targetKey', '==', targetKey).get().catch(() => ({ docs: [] }));
    const now = Date.now();

    // P1 FIX: la velocità del viaggio di ritorno deve usare la velocità reale dell'universo (era hardcoded 10)
    const uniSnap = await uniRef.get().catch(() => null);
    const realSpeed = uniSnap && uniSnap.exists ? (uniSnap.data().speed || 10) : 10;

    function returnUpdate(current) {
      const durationSec = window.UniversumGalaxy?.getFleetSpeedAndFuel
        ? Math.max(5, window.UniversumGalaxy.getFleetSpeedAndFuel({ speed: realSpeed, researches: {} }, current.ships, window.UniversumGalaxy.calculateDistance(current.targetCoords, current.originCoords)).durationSec || 60)
        : 60;
      const eta = now + durationSec * 1000;
      return { status:'returning', phase:'IN RITORNO', resolved:false, arrivalTime:eta, returnTime:eta,
        ...(pendingRansom ? {pendingRansom} : {}) };
    }

    let transitioned = false;
    for (const d of snap.docs) {
      const fleet = normalizeOnlineFleet(d.data(), d.id);
      if (fleet.resolved || (fleet.status !== 'embargo' && fleet.status !== 'occupy')) continue;
      try {
        if (fleet.status === 'occupy') {
          // Il registro può sopravvivere al pianeta. Il controllo va fatto
          // con la rilettura della flotta, non sulla query per coordinate.
          const changed = await db.runTransaction(async tx => {
            const fresh = await tx.get(d.ref);
            if (!fresh.exists) return false;
            const current = normalizeOnlineFleet(fresh.data(), d.id);
            if (current.resolved || current.status !== 'occupy' || current.occupationTermsV2 || current.targetKey !== targetKey) return false;
            const slot = await tx.get(uniRef.collection('occupationSlots').doc(targetKey));
            if (slot.exists && slot.data().fleetId === d.id) return false;
            const proof=await tx.get(uniRef.collection('occupationForfeitures').doc(d.id));
            if (proof.exists && proof.data().targetKey===targetKey) return false;
            tx.update(d.ref, returnUpdate(current));
            return true;
          });
          transitioned = transitioned || changed;
        } else {
          await d.ref.update(returnUpdate(fleet));
          transitioned = true;
        }
      } catch (e) {
        _mpNotifyError('rientro flotta assediante', e);
      }
    }
    return transitioned;
  }


  // I marcatori attuali hanno già l'identità della flotta. Per questi casi,
  // riscatto/rilascio e rientro devono essere una sola transazione: non una
  // ricerca di tutte le flotte che condividono le coordinate.
  function siegeMarkers(planet,uid,pay) {
    return [['occupy',planet?.occupation],['embargo',planet?.embargo]]
      .filter(([type,m])=>m && (pay || (type==='occupy' ? m.occupierUid : m.attackerUid)===uid));
  }
  function requireLegacyOccupation(planet,uid,pay) {
    const marker=planet?.occupation;
    if (marker?.version === 2 && (pay || marker.occupierUid === uid)) {
      throw Error('Occupazione V2: questa operazione non è disponibile tramite il percorso precedente.');
    }
  }

  async function settleIdentifiedSieges(uniRef,planetRef,key,uid,pre,guard,speed,pay) {
    const expected=siegeMarkers(pre,uid,pay);
    if (!expected.length || expected.some(([,m])=>!m.fleetId)) throw Error('Flotta assediante non identificabile.');
    const ids=new Set(expected.map(([,m])=>m.fleetId));
    if (ids.size!==expected.length) throw Error('Identità delle flotte assedianti incoerente.');
    await getDB().runTransaction(async tx=>{
      guard.check();
      const snap=await tx.get(planetRef);
      if (!snap.exists) throw Error('Pianeta non trovato.');
      const pl=snap.data();
      if (pay && pl.ownerUid!==uid) throw Error('Non sei il proprietario di questo pianeta.');
      requireLegacyOccupation(pl,uid,pay);
      const current=siegeMarkers(pl,uid,pay);
      if (!current.length) throw Error(pay ? 'Nessun embargo o occupazione attiva su questo pianeta.' : 'Non hai assedi attivi su questo pianeta.');
      if (current.length!==expected.length || current.some(([type,m],i)=>type!==expected[i][0] ||
          m.fleetId!==expected[i][1].fleetId || m.startedAt!==expected[i][1].startedAt)) throw Error('Assedio cambiato: ripetere l’operazione.');
      const reads=await Promise.all(current.map(([,m])=>tx.get(uniRef.collection('fleets').doc(m.fleetId))));
      const flights=reads.map((f,i)=>{
        const [type,m]=current[i], owner=type==='occupy' ? m.occupierUid : m.attackerUid;
        if (!f.exists) throw Error('Flotta assediante non disponibile.');
        const fleet=normalizeOnlineFleet(f.data(),f.id);
        if (fleet.resolved || fleet.status!==type || fleet.attackerUid!==owner || fleet.targetKey!==key ||
            (pay && fleet.defenderUid!==uid) || !m.originCoords ||
            coordsToKey(fleet.originCoords)!==coordsToKey(m.originCoords)) throw Error('Flotta assediante non coerente.');
        return fleet;
      });
      const selected=current[0][1]; // precedenza Occupazione come nel riscatto esistente
      const ransom=selected.ransom || {metal:0,crystal:0,deuterium:0};
      const upd={};
      for (const [type] of current) upd[type==='occupy' ? 'occupation' : 'embargo']=null;
      if (pay) {
        const eff=_effectivePlanetView(pl,speed),old=expected[0][1].ransom || {};
        for (const k of ['metal','crystal','deuterium']) {
          const amount=Number(ransom[k] || 0);
          if (amount!==Number(old[k] || 0) || !Number.isFinite(amount) || amount<0) throw Error('Riscatto cambiato o non valido.');
          if ((eff.resources[k] || 0)<amount) throw Error('Risorse insufficienti sul pianeta per pagare il riscatto.');
          if (amount) upd['inbox.resources.'+k]=firebase.firestore.FieldValue.increment(-Math.round(amount));
        }
      }
      const now=Date.now();
      guard.check();
      tx.update(planetRef,upd);
      for (let i=0;i<flights.length;i++) {
        const fleet=flights[i];
        const durationSec=window.UniversumGalaxy?.getFleetSpeedAndFuel
          ? Math.max(5,window.UniversumGalaxy.getFleetSpeedAndFuel({speed,researches:{}},fleet.ships,window.UniversumGalaxy.calculateDistance(fleet.targetCoords,fleet.originCoords)).durationSec || 60) : 60;
        tx.update(reads[i].ref,{status:'returning',phase:'IN RITORNO',resolved:false,arrivalTime:now+durationSec*1000,returnTime:now+durationSec*1000,
          ...(pay && i===0 ? {pendingRansom:ransom} : {})});
      }
      if (pay) tx.set(uniRef.collection('messages').doc(),{
        recipientUid:flights[0].attackerUid,title:`Riscatto Pagato [${key}]`,
        body:`${pl.ownerName} ha pagato ${ransom.metal || 0} M, ${ransom.crystal || 0} C, ${ransom.deuterium || 0} D. Le tue navi stanno rientrando.`,timestamp:now
      });
    });
  }

  async function payOnlineSiegeRansom(uniId, targetCoords) {
    const guard=G.ordinaryMutationGuard({id:uniId});
    try {
    const auth = getAuth();
    const db = getDB();
    const user = auth.currentUser;
    if (!user) throw new Error('Utente non autenticato.');

    const uniRef = db.collection('online_universes').doc(uniId);
    const key = coordsToKey(targetCoords);
    const planetRef = uniRef.collection('planets').doc(key);
    let paidRansom = null;
    let siegeShipsForReturn = null;
    const prePlSnap = await planetRef.get().catch(() => null);
    const prePl = prePlSnap && prePlSnap.exists ? prePlSnap.data() : null;
    requireLegacyOccupation(prePl,user.uid,true);
    const uniSnapPay = await uniRef.get().catch(() => null);
    const paySpeed = uniSnapPay && uniSnapPay.exists ? (uniSnapPay.data().speed || 10) : 10;
    if (siegeMarkers(prePl,user.uid,true).some(([,m])=>m.fleetId)) {
      await settleIdentifiedSieges(uniRef,planetRef,key,user.uid,prePl,guard,paySpeed,true);
      return;
    }
    const preSiege = prePl ? (prePl.occupation || prePl.embargo) : null;
    const preAttackerUid = preSiege ? (prePl.occupation ? preSiege.occupierUid : preSiege.attackerUid) : null;
    const creditRef = preSiege && preAttackerUid
      ? await _resolveCreditRef(uniRef, preAttackerUid, preSiege.originCoords)
      : null;
    const fleetSnapPre = await uniRef.collection('fleets').where('targetKey', '==', key).get().catch(() => ({ docs: [] }));
    const hasSiegeFleet = fleetSnapPre.docs.some((d) => {
      const ff = normalizeOnlineFleet(d.data(), d.id);
      return !ff.resolved && (ff.status === 'embargo' || ff.status === 'occupy');
    });

    guard.check();
    await db.runTransaction(async (tx) => {
      guard.check();
      const snap = await tx.get(planetRef);
      if (!snap.exists) throw new Error('Pianeta non trovato.');
      const pl = snap.data();
      if (pl.ownerUid !== user.uid) throw new Error('Non sei il proprietario di questo pianeta.');
      requireLegacyOccupation(pl,user.uid,true);

      const siege = pl.occupation || pl.embargo;
      const isOcc = Boolean(pl.occupation);
      if (!siege) throw new Error('Nessun embargo o occupazione attiva su questo pianeta.');
      if (siegeMarkers(pl,user.uid,true).some(([,m])=>m.fleetId)) throw Error('Assedio cambiato: ripetere l’operazione.');

      const ransom = siege.ransom || { metal: 0, crystal: 0, deuterium: 0 };
      const effPl = _effectivePlanetView(pl, paySpeed);
      if (
        (effPl.resources.metal || 0) < ransom.metal ||
        (effPl.resources.crystal || 0) < ransom.crystal ||
        (effPl.resources.deuterium || 0) < ransom.deuterium
      ) {
        throw new Error('Risorse insufficienti sul pianeta per pagare il riscatto.');
      }

      paidRansom = { ...ransom };
      siegeShipsForReturn = siege.garrisonShips || siege.ships || {};

      const FV = firebase.firestore.FieldValue;
      const payUpd = { embargo: null, occupation: null };
      if (ransom.metal) payUpd['inbox.resources.metal'] = FV.increment(-Math.round(ransom.metal));
      if (ransom.crystal) payUpd['inbox.resources.crystal'] = FV.increment(-Math.round(ransom.crystal));
      if (ransom.deuterium) payUpd['inbox.resources.deuterium'] = FV.increment(-Math.round(ransom.deuterium));
      guard.check();
      tx.update(planetRef, payUpd);

      if (!hasSiegeFleet && creditRef) {
        _inboxCredit(tx, creditRef, {
          resources: ransom,
          fleet: siege.garrisonShips || siege.ships || {}
        });
      }

      const attackerUid = isOcc ? siege.occupierUid : siege.attackerUid;
      if (attackerUid) {
        const msgRef = uniRef.collection('messages').doc();
        tx.set(msgRef, {
          recipientUid: attackerUid,
          title: `Riscatto Pagato [${key}]`,
          body: `${pl.ownerName} ha pagato ${ransom.metal} M, ${ransom.crystal} C, ${ransom.deuterium} D. Le tue navi stanno rientrando.`,
          timestamp: Date.now()
        });
      }
    });

    if (paidRansom) {
      await _transitionSiegeFleetToReturning(uniRef, key, { pendingRansom: paidRansom });
    }
    } finally { guard.release(); }
  }


  async function liftOnlineSiege(uniId, targetCoords) {
    const guard=G.ordinaryMutationGuard({id:uniId});
    try {
    const auth = getAuth();
    const db = getDB();
    const user = auth.currentUser;
    if (!user) throw new Error('Utente non autenticato.');

    const uniRef = db.collection('online_universes').doc(uniId);
    const key = coordsToKey(targetCoords);
    const planetRef = uniRef.collection('planets').doc(key);
    const prePlSnapL = await planetRef.get().catch(() => null);
    const prePlL = prePlSnapL && prePlSnapL.exists ? prePlSnapL.data() : null;
    requireLegacyOccupation(prePlL,user.uid,false);
    if (siegeMarkers(prePlL,user.uid,false).some(([,m])=>m.fleetId)) {
      const uniSnap=await uniRef.get().catch(()=>null);
      const speed=uniSnap?.exists ? (uniSnap.data().speed || 10) : 10;
      await settleIdentifiedSieges(uniRef,planetRef,key,user.uid,prePlL,guard,speed,false);
      return;
    }
    const preSiegeL = prePlL
      ? ((prePlL.occupation && prePlL.occupation.occupierUid === user.uid) ? prePlL.occupation
        : ((prePlL.embargo && prePlL.embargo.attackerUid === user.uid) ? prePlL.embargo : null))
      : null;
    const creditRefL = preSiegeL ? await _resolveCreditRef(uniRef, user.uid, preSiegeL.originCoords) : null;
    const fleetSnapPre = await uniRef.collection('fleets').where('targetKey', '==', key).get().catch(() => ({ docs: [] }));
    const hasSiegeFleet = fleetSnapPre.docs.some((d) => {
      const ff = normalizeOnlineFleet(d.data(), d.id);
      return !ff.resolved && (ff.status === 'embargo' || ff.status === 'occupy');
    });

    guard.check();
    await db.runTransaction(async (tx) => {
      guard.check();
      const snap = await tx.get(planetRef);
      if (!snap.exists) throw new Error('Pianeta non trovato.');
      const pl = snap.data();

      requireLegacyOccupation(pl,user.uid,false);
      const isMyEmbargo = pl.embargo && pl.embargo.attackerUid === user.uid;
      const isMyOccupation = pl.occupation && pl.occupation.occupierUid === user.uid;
      if (!isMyEmbargo && !isMyOccupation) {
        throw new Error('Non hai assedi attivi su questo pianeta.');
      }

      const siege = isMyOccupation ? pl.occupation : pl.embargo;
      if (siegeMarkers(pl,user.uid,false).some(([,m])=>m.fleetId)) throw Error('Assedio cambiato: ripetere l’operazione.');
      guard.check();
      tx.update(planetRef, {
        embargo: isMyEmbargo ? null : pl.embargo,
        occupation: isMyOccupation ? null : pl.occupation
      });

      if (!hasSiegeFleet && creditRefL) {
        _inboxCredit(tx, creditRefL, { fleet: siege.garrisonShips || siege.ships || {} });
      }
    });

    await _transitionSiegeFleetToReturning(uniRef, key);
    } finally { guard.release(); }
  }

  Object.assign(G, { repairStuckMissions, processAllOccupations, sweepOccupationsThrottled, processOnlineOccupations, _transitionSiegeFleetToReturning, payOnlineSiegeRansom, liftOnlineSiege });

})();
