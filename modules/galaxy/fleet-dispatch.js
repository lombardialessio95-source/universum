/** UNIVERSUM / modules/galaxy/fleet-dispatch.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';
  const G = window.__UniversumGalaxyModules;
  // Bridge lazy per le funzioni definite negli altri moduli.
  const findGalattica = (...args) => G.findGalattica(...args);
  const getInvictusJumpCost = (...args) => G.getInvictusJumpCost(...args);



  // =========================================================
  // 5. LANCI FLOTTE, SPIONAGGIO, SPEDIZIONI, COMMERCIO E IA BOT
  // =========================================================
  function calculateDistance(c1, c2) {
    if (c1.g !== c2.g) return Math.abs(c1.g - c2.g) * 20000;
    if (c1.s !== c2.s) return Math.abs(c1.s - c2.s) * 95 + 2700;
    if (c1.p !== c2.p) return Math.abs(c1.p - c2.p) * 5 + 1000;
    return 5;
  }


  // Explicit opt-in for new departures. Returns and existing missions use their stored timing.
  const ORDINARY_MIN_TRAVEL_SEC = 10;
  const ORDINARY_MISSIONS = new Set(['attack','transport','deploy','spy','colonize','recycle','destroyMoon','explore','expedition','raid']);
  const EXCLUDED_SHIPS = new Set(['hephaestusForge','prometheusOracle']);
  const GALATTICA_ORDINARY_MISSIONS = new Set(['attack','transport','spy','recycle','destroyMoon']);
  function usesOrdinaryTravel(universe, fleet, mission) {
    if ((universe.creativeMode && mission!=='raid') || !ORDINARY_MISSIONS.has(mission)) return false;
    const carrier = Number(fleet?.mothership)>0;
    const dock = Number(fleet?.invictus)>0 || Number(fleet?.crepuscolo)>0;
    if ((carrier || dock) && (mission==='explore' || mission==='expedition')) return false;
    if (Object.entries(fleet || {}).some(([id,n])=>EXCLUDED_SHIPS.has(id) && Number(n)>0)) return false;
    // Mathematical opt-in only: the existing select/verifyManifest path is
    // mandatory for carriers; never fall back to a manifest-free dispatch.
    if (carrier && !['select','verifyManifest','take'].every(k=>typeof window.UniversumHangars?.[k]==='function'))
      throw Error('Gestione manifesti Nave Madre non disponibile. Partenza annullata.');
    return true;
  }
  function usesGalatticaTravel(universe, fleet, mission) {
    return GALATTICA_ORDINARY_MISSIONS.has(mission) &&
      !fleet.invictus && !fleet.crepuscolo && !fleet.suprema &&
      usesOrdinaryTravel(universe,fleet,mission);
  }
  function getGalatticaFlightStats(universe, fleet, origin, target, mission, speedPct) {
    const dist = calculateDistance(origin,target);
    const ordinary = usesGalatticaTravel(universe,fleet,mission);
    return getFleetSpeedAndFuel(universe,fleet,dist,speedPct,{planetaryMission:ordinary ? mission : null});
  }
  function usesSpecialistTravel(universe, fleet, mission, route) {
    if (universe.creativeMode || !route || !['transport','deploy'].includes(mission) ||
        !(Number(fleet?.hephaestusForge)>0 || Number(fleet?.prometheusOracle)>0)) return false;
    const same = (a,b) => ['g','s','p'].every(k=>Number(a?.[k])===Number(b?.[k]));
    return !same(route.origin,route.target) && [route.origin,route.target].every(coords =>
      universe.planets.some(p=>!p.isNpc && same(p.coords,coords)));
  }
  function effectiveShipSpeed(universe, spec) {
    const driveLv = Number(universe.researches?.[spec.driveType] || 0);
    const bonus = spec.driveType === 'impulseDrive' ? 0.2 : spec.driveType === 'hyperspaceDrive' ? 0.3 : 0.1;
    return spec.speed * (1 + driveLv * bonus);
  }
  function ordinaryFlightStats(universe, fleet, distance, speedPct = 100) {
    const Data = window.UniversumData;
    const pct = Math.min(100, Math.max(10, Number(speedPct) || 100)) / 100;
    const sm = window.UniversumEngine.getEffectiveMilitarySpeed(universe);
    if (!Number.isFinite(distance) || distance<=0 || !Number.isFinite(sm) || sm<=0) throw Error('Parametri di viaggio non validi.');
    let minSpeed=Infinity, capacity=0;
    const classes=[];
    for (const [id, raw] of Object.entries(fleet || {})) {
      const n=Math.max(0, Math.floor(Number(raw)||0));
      if (!n || id==='solarSatellite') continue;
      const spec=Data.SHIPS[id];
      if (!spec || !Number.isSafeInteger(n)) throw Error('Quantità o classe di navi non valida.');
      const vi=effectiveShipSpeed(universe,spec), b=Data.getShipFuelConsumption(id);
      if (!Number.isFinite(vi)||vi<=0||!Number.isFinite(b)||b<0) throw Error('Statistiche di viaggio non valide.');
      minSpeed=Math.min(minSpeed,vi);
      capacity+=n*spec.cargo;
      classes.push({n,vi,b});
    }
    if (!classes.length) return {ordinary:true,minSpeed:0,durationSec:0,fuelCost:0,capacity:0}; // empty UI selection only
    const durationSec=Math.max(ORDINARY_MIN_TRAVEL_SEC,Math.round((10+(3500/pct)*Math.sqrt(10*distance/minSpeed))/sm));
    let sum=0;
    for (const {n,vi,b} of classes) {
      const q=pct*Math.sqrt(minSpeed/vi);
      sum+=n*b*distance/35000*(1+q)**2;
    }
    const fuelCost=1+Math.round(sum);
    if (![durationSec,fuelCost,capacity].every(n=>Number.isSafeInteger(n)&&n>=0) ||
        !Number.isSafeInteger(durationSec*2000)) throw Error('Preventivo di viaggio non rappresentabile.');
    return {ordinary:true,minSpeed,durationSec,fuelCost,capacity};
  }
  function validateExpectedFlightQuote(stats, hold, holdFuel, expected, jumpFuel=0) {
    if (expected && (!stats.ordinary || stats.durationSec!==expected.durationSec ||
        stats.fuelCost!==expected.fuelCost || stats.capacity!==expected.capacity ||
        hold!==expected.holdDurationSec || holdFuel!==expected.holdFuelCost || jumpFuel!==(expected.jumpFuel ?? 0)))
      throw Object.assign(Error('Preventivo di viaggio cambiato. Controlla la durata e il carburante prima di inviare.'),{code:'flight-quote-changed'});
  }
  function validateOrdinaryFlight(stats, cargo, extra=0, hold=0, now=Date.now(), holdFuel=0, jumpFuel=0, dockRoute=null) {
    if (dockRoute && !dockRoute.every(c=>['g','s','p'].every(k=>Number.isSafeInteger(c?.[k]) && c[k]>0)))
      throw Error('Coordinate di viaggio non valide.');
    const load=cargo.metal+cargo.crystal+cargo.deuterium;
    const occupied=load+stats.fuelCost+holdFuel+jumpFuel, debit=cargo.deuterium+stats.fuelCost+holdFuel+jumpFuel+extra;
    if (![cargo.metal,cargo.crystal,cargo.deuterium,load,occupied,debit,extra,hold,holdFuel,jumpFuel,
      now+(2*stats.durationSec+hold)*1000].every(n=>Number.isSafeInteger(n)&&n>=0) || stats.durationSec<ORDINARY_MIN_TRAVEL_SEC)
      throw Error('Preventivo di viaggio non rappresentabile.');
    if (occupied>stats.capacity && !(stats.emptySpecialist && load===0)) throw Error('Capacità di carico delle navi insufficiente per risorse + carburante.');
  }
  function getFleetSpeedAndFuel(universe, fleet, distance, speedPct = 100, options = {}) {
    if (usesSpecialistTravel(universe,fleet,options.planetaryMission,options.route)) {
      const emptySpecialist = !['invictus','crepuscolo','mothership'].some(id=>Number(fleet?.[id])>0);
      return {...ordinaryFlightStats(universe,fleet,distance,speedPct),specialistTravel:true,emptySpecialist};
    }
    if (usesOrdinaryTravel(universe,fleet,options.planetaryMission))
      return ordinaryFlightStats(universe,fleet,distance,speedPct);
    // Legacy path: deliberately unchanged for all callers without opt-in.
    const Data = window.UniversumData;
    let minSpeed = Infinity;
    let totalFuelPerDist = 0;

    for (const [shipId, cntRaw] of Object.entries(fleet || {})) {
      const cnt = Math.max(0, Math.floor(Number(cntRaw) || 0));
      if (cnt <= 0 || shipId === 'solarSatellite') continue;
      const spec = options.shipSpecs?.[shipId] || Data.SHIPS[shipId];
      if (!spec) continue;

      const shipSpeed = effectiveShipSpeed(universe,spec);
      if (shipSpeed < minSpeed) minSpeed = shipSpeed;
      totalFuelPerDist += (options.shipSpecs?.[shipId]?.fuel ?? Data.getShipFuelConsumption(shipId)) * cnt;
    }

    if (!isFinite(minSpeed) || minSpeed <= 0) minSpeed = 5000;
    const speedMult = options.speed ?? (window.UniversumEngine
      ? window.UniversumEngine.getEffectiveSpeed(universe)
      : (universe.speed || 10));

    const pct = Math.min(100, Math.max(10, Number(speedPct) || 100)) / 100;
    const baseSec = 10 + (35000 / Math.sqrt(speedMult)) * Math.sqrt((distance * 10) / minSpeed);
    const durationSec = universe.creativeMode
      ? 3
      : Math.max(5, Math.floor(baseSec / pct));

    const fuelFactor = 0.2 + 0.8 * (pct * pct);
    const fuelCost = universe.creativeMode
      ? 0
      : Math.max(1, Math.floor((1 + (totalFuelPerDist * distance) / 35000) * fuelFactor));

    return { minSpeed, durationSec, fuelCost };
  }


  function findEmbargoAt(universe, coords) {
    if (!universe || !coords) return null;
    const same = (a) => Number(a?.g) === Number(coords.g) && Number(a?.s) === Number(coords.s) && Number(a?.p) === Number(coords.p);
    return (universe.activeSieges || []).find((s) => s.type === 'embargo' && same(s.targetCoords)) ||
      (universe.incomingSieges || []).find((s) => s.type === 'embargo' && same(s.targetCoords)) || null;
  }


  // *** MODIFICA A: launchFleet accetta origine "galattica" ***
  function launchFleet(universe, originPlanetIndex, targetCoords, mission, fleetSelection, cargo = { metal: 0, crystal: 0, deuterium: 0 }, options = {}) {
    const isGalatticaOrigin = options.originType === 'galattica';
    const hangars = window.UniversumHangars;
    const R=window.UniversumRaiders;
    const raid=mission==='raid';
    const launchAt=raid ? Date.now() : null;
    if (raid && !R) throw Error('Razzia non disponibile.');
    R?.validateComposition(mission,fleetSelection);
    if (raid && (isGalatticaOrigin || !R.canLaunch(universe,launchAt)))
      throw Error(isGalatticaOrigin ? 'La Razzia parte soltanto da un pianeta.' : 'Una Razzia è in corso o la ricarica imperiale non è terminata.');

    let originP = null;
    let originG = null;
    let originCoords = null;
    let shipSource = null;
    let resourceSource = null;

    if (isGalatticaOrigin) {
      originG = findGalattica(universe, options.originGalatticaId);
      if (!originG) throw new Error('Galattica di partenza non trovata.');
      if (mission === 'colonize' || mission === 'deploy') {
        throw new Error('Missione non disponibile dalla Galattica.');
      }
      originCoords = Object.assign({}, originG.coords);
      shipSource = originG.orbitingFleet;
      resourceSource = originG.resources;
    } else {
      originP = universe.planets[originPlanetIndex];
      if (!originP) throw new Error('Pianeta di partenza non valido.');
      originCoords = Object.assign({}, originP.coords);
      shipSource = originP.fleet;
      resourceSource = originP.resources;
    }

    if (findEmbargoAt(universe, originCoords) && mission !== 'attack') {
      throw new Error(`Partenza bloccata dall'Embargo Planetario su [${originCoords.g}:${originCoords.s}:${originCoords.p}].`);
    }
    if (findEmbargoAt(universe, targetCoords) && mission !== 'attack') {
      throw new Error(`Rotta bloccata dall'Embargo Planetario su [${targetCoords.g}:${targetCoords.s}:${targetCoords.p}].`);
    }

    const raidTarget=raid ? R.offlineTarget(universe,targetCoords,launchAt) : null;
    if (raid && (!raidTarget || window.UniversumOccupation?.activeAt(universe,originCoords,launchAt)))
      throw Error('Razzia: pianeta di partenza o bersaglio protetto oppure non disponibile.');

    if (mission === 'occupy' && !window.UniversumOccupation.mayStart(universe,targetCoords,Date.now()))
      throw Error('Occupazione attiva o riposo di 24 ore non concluso.');

    const maxSlots = universe.creativeMode ? 999 : (5 + Number(universe.researches?.computerTech || 0));
    // Stesso conteggio della UI (missions-core getUsedFleetSlots): voli + assedi attivi + Galattiche.
    const usedSlots = (Array.isArray(universe.fleetsInFlight) ? universe.fleetsInFlight.length : 0) +
      (Array.isArray(universe.activeSieges) ? universe.activeSieges.length : 0) +
      (Array.isArray(universe.galattiche) ? universe.galattiche.length : 0);
    if (usedSlots >= maxSlots) {
      throw new Error(`Slot flotta esauriti (${maxSlots} max). Potenzia Tecnologia Informatica.`);
    }

    const specialistTransfer = window.UniversumServices?.transfer(universe,mission,targetCoords,fleetSelection);
    if (specialistTransfer && !originP) throw Error('Le specialiste partono da una colonia propria.');
    const cleanFleet = {};
    let totalShips = 0;
    let totalCargoCap = 0;
    const Data = window.UniversumData;

    for (const [id, rawQty] of Object.entries(fleetSelection || {})) {
      const qty = Math.max(0, Math.floor(Number(rawQty) || 0));
      if (qty <= 0 || id === 'solarSatellite') continue;

      let avail;
      if (isGalatticaOrigin) {
        if (id === 'invictus' || id === 'crepuscolo') continue;
        avail = Number(shipSource[id] || 0);
      } else {
        avail = id === 'invictus'
          ? Number(originP.bacinoSpaziale?.invictusActive || 0)
          : id === 'crepuscolo'
            ? (originP.bacinoSpaziale?.crepuscolo?.status === 'active' ? 1 : 0)
            : Number(originP.fleet?.[id] || 0);
      }
      if (qty > avail) {
        throw new Error(`Navi insufficienti ${isGalatticaOrigin ? 'nella Galattica' : `su ${originP.name}`}: ${Data.SHIPS[id]?.name || id}.`);
      }
      cleanFleet[id] = qty;
      totalShips += qty;
      totalCargoCap += (Data.SHIPS[id]?.cargo || 0) * qty;
    }

    if (raid) R.validateComposition(mission,cleanFleet);
    if (totalShips === 0) throw new Error('Seleziona almeno una nave per la missione.');

    if (mission === 'incursion' && isGalatticaOrigin) throw new Error('Incursione: partenza solo da un pianeta.');
    const route = isGalatticaOrigin ? null : {origin:originCoords,target:targetCoords};
    const specialistTravel = specialistTransfer && usesSpecialistTravel(universe,cleanFleet,mission,route);
    const carrierHome=isGalatticaOrigin ? {id:originG.id, fleet:shipSource, mothershipHangars:originG.mothershipHangars} : originP;
    const stagedHangars = cleanFleet.mothership && (specialistTravel ||
      (isGalatticaOrigin && usesGalatticaTravel(universe,cleanFleet,mission)));
    const carrierSelectionHome = stagedHangars ? {...carrierHome} : carrierHome;
    const carrierHangars = cleanFleet.mothership
      ? hangars.select(carrierSelectionHome,cleanFleet.mothership,options.carrierIds || null,mission === 'incursion') : [];
    if (mission === 'incursion') {
      hangars.validateMission(cleanFleet,carrierHangars);
      const targetSlot = G.generateProceduralSlot(universe,targetCoords.g,targetCoords.s,targetCoords.p);
      if (targetSlot.ownerType !== 'bot') throw new Error('Incursione consentita solo contro un pianeta nemico.');
    }

    if (mission === 'spy' && !cleanFleet.espionageProbe) {
      throw new Error('Devi inviare almeno una Sonda Spia per la missione Spionaggio.');
    }
    if (mission === 'colonize') {
      if (!cleanFleet.colonyShip) throw new Error('Devi includere almeno una Colonizzatrice.');
      const D=window.UniversumData;
      const error=D.colonyLimitError(universe.researches?.astrophysics,universe.planets.length,D.pendingColonizations(universe.fleetsInFlight));
      if (error) throw Error(error);
    }
    if (mission === 'recycle' && !cleanFleet.recycler) {
      throw new Error('Devi includere almeno una Riciclatrice.');
    }
    if (mission === 'destroyMoon' && !cleanFleet.deathStar) {
      throw new Error('Serve almeno una Morte Nera per tentare la distruzione di una Luna/Bacino.');
    }

    let invictusJumpFuel = 0;
    if (!isGalatticaOrigin && cleanFleet.invictus) {
      if (Number(targetCoords.g) !== Number(originCoords.g)) {
        throw new Error('L\'Invictus non può saltare tra galassie: destinazione in un\'altra galassia.');
      }
      invictusJumpFuel = universe.creativeMode ? 0 : getInvictusJumpCost(originCoords, targetCoords, cleanFleet.invictus);
    }

    const fleetStats = isGalatticaOrigin
      ? getGalatticaFlightStats(universe,cleanFleet,originCoords,targetCoords,mission,options.fuelPercent || 100)
      : getFleetSpeedAndFuel(universe,cleanFleet,calculateDistance(originCoords,targetCoords),
          options.fuelPercent || 100,{planetaryMission:mission,route});
    const durationSec = fleetStats.durationSec;
    const MCore = window.UniversumMissionsCore;
    const ordinaryExploration = fleetStats.ordinary && (mission === 'explore' || mission === 'expedition');
    const exploration = ordinaryExploration
      ? MCore.getOrdinaryExplorationStats(universe,fleetStats,options.exploreHours ?? options.expeditionHours)
      : null;
    if (ordinaryExploration) mission = 'explore'; // offline resolver's existing mission name
    const holdFuel = exploration?.holdFuelCost || 0;
    const fuelCost = fleetStats.fuelCost + invictusJumpFuel + holdFuel;
    const exploreHours = exploration ? exploration.exploreHours : mission === 'explore'
      ? Math.min(MCore?.getMaxExploreHours(universe) || 1,
        Math.max(1, Math.floor(Number(options.exploreHours) || 1)))
      : 0;

    const loadM = Math.max(0, Math.floor(Number(cargo.metal) || 0));
    const loadC = Math.max(0, Math.floor(Number(cargo.crystal) || 0));
    const loadD = Math.max(0, Math.floor(Number(cargo.deuterium) || 0));

    const blackHoleFee = (!universe.creativeMode && mission === 'explore' && options.blackHole) ? 50000 : 0;

    const holdDurationSec=exploration?.holdDurationSec || 0;
    validateExpectedFlightQuote(fleetStats,holdDurationSec,holdFuel,options.expectedFlightStats,invictusJumpFuel);
    const ordinaryDepartureTime=fleetStats.ordinary ? (launchAt ?? Date.now()) : null;
    if (fleetStats.ordinary) validateOrdinaryFlight(fleetStats,{metal:loadM,crystal:loadC,deuterium:loadD},blackHoleFee,holdDurationSec,ordinaryDepartureTime,holdFuel,invictusJumpFuel,
      (isGalatticaOrigin || cleanFleet.invictus || cleanFleet.crepuscolo) ? [originCoords,targetCoords] : null);

    // Una specialista a stiva zero può partire scarica, pagando comunque il viaggio.
    if (specialistTransfer) window.UniversumServices.settlePlanet(universe,originP);
    const emptyTransfer = specialistTransfer && loadM+loadC+loadD===0;
    if (!fleetStats.ordinary && !emptyTransfer && loadM + loadC + loadD + fuelCost > totalCargoCap && !universe.creativeMode) {
      throw new Error('Capacità di carico delle navi insufficiente per risorse + carburante.');
    }

    if (!universe.creativeMode) {
      if (
        resourceSource.metal < loadM ||
        resourceSource.crystal < loadC ||
        resourceSource.deuterium < (loadD + fuelCost + blackHoleFee)
      ) {
        throw new Error(`Risorse o carburante insufficienti${isGalatticaOrigin ? ' nella stiva della Galattica' : ''} (Carburante richiesto: ${fuelCost.toLocaleString()} D).`);
      }
      resourceSource.metal -= loadM;
      resourceSource.crystal -= loadC;
      resourceSource.deuterium -= (loadD + fuelCost + blackHoleFee);
    }

    if (carrierHangars.length) {
      if (stagedHangars) carrierHome.mothershipHangars=carrierSelectionHome.mothershipHangars;
      hangars.take(carrierHome,carrierHangars);
      if (isGalatticaOrigin) originG.mothershipHangars=carrierHome.mothershipHangars;
    }
    for (const [id, qty] of Object.entries(cleanFleet)) {
      if (isGalatticaOrigin) {
        shipSource[id] -= qty;
      } else if (id === 'invictus') {
        originP.bacinoSpaziale.invictusActive -= qty;
      } else if (id === 'crepuscolo') {
        originP.bacinoSpaziale.crepuscolo.status = 'inMission';
      } else {
        originP.fleet[id] -= qty;
      }
    }

    const now = launchAt ?? ordinaryDepartureTime ?? Date.now();
    const timeline = mission === 'explore' && MCore?.buildExplorationTimeline
      ? MCore.buildExplorationTimeline(now, durationSec,
          fleetStats.ordinary ? holdDurationSec : MCore.getExplorationHoldDurationSec(universe,exploreHours))
      : null;
    if (specialistTransfer) window.UniversumServices.settlePlanet(universe,originP);
    const missionObj = {
      ...(raid ? {raidTargetId:raidTarget.id,raidFuelReserve:fleetStats.fuelCost} : {}),
      ...(mission==='attack' ? {combatVersion:1,attackReturnVersion:1} : {}),
      ...(mission==='spy' || raid ? {spyDepartureTech:Object.fromEntries(
        ['espionageTech','weaponsTech','shieldingTech','armourTech'].map(id=>[id,Number(universe.researches?.[id] || 0)]))} : {}),
      id: 'flt_' + now + '_' + Math.random().toString(36).substring(2, 6),
      mission,
      ...(mission==='occupy' ? {occupationVersion:1} : {}),
      originPlanetId: isGalatticaOrigin ? null : originP.id,
      ...((cleanFleet.invictus || cleanFleet.crepuscolo) ? {birthBacinoAt:originP?.bacinoSpaziale?.startedAt ?? null} : {}),
      originCoords: Object.assign({}, originCoords),
      targetCoords: Object.assign({}, targetCoords),
      ships: Object.assign({}, cleanFleet),
      fleet: cleanFleet,
      cargo: { metal: loadM, crystal: loadC, deuterium: loadD },
      carrierHangars,
      options: options.expectedFlightStats ? Object.fromEntries(Object.entries(options).filter(([key])=>key!=='expectedFlightStats')) : options,
      status: 'outbound',
      departureTime: now,
      startTime: now,
      arrivalTime: timeline?.arrivalTime ?? now + durationSec * 1000,
      returnTime: timeline?.returnTime ?? now + durationSec * 2000,
      durationSec,
      ...(timeline || {}),
      ...(mission === 'explore' || mission === 'expedition' ? {exploreHours,rewardRulesVersion:G.explorationRewardVersion,
        ...(cleanFleet.crepuscolo ? {expeditionCrepuscoloAt:originP.bacinoSpaziale.crepuscolo.startedAt ?? null} : {})} : {})
    };

    if (isGalatticaOrigin) {
      missionObj.originGalatticaId = originG.id;
    }

    if (!Array.isArray(universe.fleetsInFlight)) universe.fleetsInFlight = [];
    universe.fleetsInFlight.push(missionObj);
    if (raid) universe.raidReadyAt=now+R.cooldownMs;
    return missionObj;
  }

  Object.assign(G, { calculateDistance, getFleetSpeedAndFuel, getGalatticaFlightStats, ordinaryFlightStats, usesSpecialistTravel, usesOrdinaryTravel, validateOrdinaryFlight, validateExpectedFlightQuote, findEmbargoAt, launchFleet });

})();
