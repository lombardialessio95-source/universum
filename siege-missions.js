/**
 * UNIVERSUM — Motore Missioni Orbitali (Embargo, Occupazione, Spinta Variabile & Esplorazione)
 */
(function () {
  'use strict';

  const SiegeMissions = {
    sameCoords(a, b) {
      return Number(a?.g) === Number(b?.g) &&
             Number(a?.s) === Number(b?.s) &&
             Number(a?.p) === Number(b?.p);
    },

    // Verifica se un pianeta ha un embargo attivo (che impedisce partenze e arrivi)
    hasActiveEmbargo(universe, coords) {
      if (!universe || !coords) return null;
      const mySieges = (universe.activeSieges || []).find(
        (s) => s.type === 'embargo' && SiegeMissions.sameCoords(s.targetCoords, coords)
      );
      if (mySieges) return mySieges;

      const incSieges = (universe.incomingSieges || []).find(
        (s) => s.type === 'embargo' && SiegeMissions.sameCoords(s.targetCoords, coords)
      );
      return incSieges || null;
    },

    formatUnitList(map) {
      const Data = window.UniversumData;
      const parts = Object.entries(map || {})
        .filter(([, cnt]) => Number(cnt) > 0)
        .map(([id, cnt]) => `${(Data.SHIPS[id] || Data.DEFENSES[id])?.name || id} x${Number(cnt).toLocaleString('it-IT')}`);
      return parts.length > 0 ? parts.join(', ') : 'nessuna';
    },

    combatDetails(combat) {
      if (!combat) return '';
      return `Perdite attaccante: ${SiegeMissions.formatUnitList(combat.attackerLosses)}. ` +
        `Perdite difensore: ${SiegeMissions.formatUnitList(combat.defenderLosses)}. ` +
        `Superstiti attaccante: ${SiegeMissions.formatUnitList(combat.attackerSurvivors)}. ` +
        `Superstiti difensore: ${SiegeMissions.formatUnitList(combat.defenderFleetSurvivors)} (flotta), ${SiegeMissions.formatUnitList(combat.repairedDefenses)} (difese).`;
    },

    // Difensore all'arrivo: pianeta del giocatore oppure slot BOT procedurale
    getSiegeTarget(universe, coords) {
      const planet = (universe.planets || []).find((p) => SiegeMissions.sameCoords(p.coords, coords));
      if (planet) {
        return {
          kind: 'planet',
          planet,
          slot: null,
          data: {
            fleet: planet.fleet || {},
            defenses: planet.defenses || {},
            tech: universe.researches || {},
            resources: planet.resources || { metal: 0, crystal: 0, deuterium: 0 },
            buildings: planet.buildings || {},
            moon: planet.moon || null
          }
        };
      }
      const slot = window.UniversumGalaxy?.generateProceduralSlot
        ? window.UniversumGalaxy.generateProceduralSlot(universe, coords.g, coords.s, coords.p)
        : null;
      if (!slot || slot.ownerType !== 'bot') return { kind: 'none', planet: null, slot, data: null };
      return {
        kind: 'bot',
        planet: null,
        slot,
        data: {
          fleet: slot.fleet || {},
          defenses: slot.defenses || {},
          tech: slot.tech || {},
          resources: slot.resources || { metal: 0, crystal: 0, deuterium: 0 },
          buildings: slot.buildings || {},
          moon: slot.moon || null
        }
      };
    },

    // Applica esiti difensivi dopo la battaglia (flotta/difese/detriti, senza bottino istantaneo)
    applySiegeDefenderOutcome(universe, target, combat, coords, {keepUnaccountedResources = false} = {}) {
      if (target.kind === 'planet' && target.planet) {
        target.planet.fleet = { ...(combat.defenderFleetSurvivors || {}) };
        target.planet.defenses = { ...(combat.repairedDefenses || {}) };
        return;
      }
      if (target.kind === 'bot') {
        const key = `${coords.g}:${coords.s}:${coords.p}`;
        if (!universe.galaxyDeltas) universe.galaxyDeltas = {};
        const prev = universe.galaxyDeltas[key] || {};
        universe.galaxyDeltas[key] = {
          ...prev,
          botRolls:window.__UniversumGalaxyModules.botRolls(universe.galaxyDeltas[key]),
          fleetOverride: { ...(combat.defenderFleetSurvivors || {}) },
          defensesOverride: { ...(combat.repairedDefenses || {}) },
          ...(keepUnaccountedResources ? {} : { resourcesOverride: { ...(target.data.resources || {}) } }),
          debris: {
            metal: (prev.debris?.metal || 0) + (combat.debris?.metal || 0),
            crystal: (prev.debris?.crystal || 0) + (combat.debris?.crystal || 0)
          }
        };
      }
    },

    targetDeuterium(universe, siege) {
      const planet = (universe.planets || []).find((p) => SiegeMissions.sameCoords(p.coords, siege.targetCoords));
      if (planet) return Number(planet.resources?.deuterium || 0);
      if (typeof siege.targetDeuterium === 'number') return siege.targetDeuterium;
      const slot = window.UniversumGalaxy?.generateProceduralSlot
        ? window.UniversumGalaxy.generateProceduralSlot(universe, siege.targetCoords.g, siege.targetCoords.s, siege.targetCoords.p)
        : null;
      return Number(slot?.resources?.deuterium || 0);
    },

    // Deuterio rimasto mostrato da barra/contatore, distinto per tipo
    getSiegeDeuteriumRemaining(universe, siege) {
      if (!siege) return 0;
      if (siege.type === 'occupy' && siege.occupationTerms) return window.UniversumOccupation.clock(siege.occupationTerms,Date.now()).remainingD;
      if (siege.type === 'occupy') return Math.max(0, Math.floor(SiegeMissions.targetDeuterium(universe, siege)));
      return Math.max(0, Math.floor(Number(siege.fuelRemaining ?? siege.cargo?.deuterium ?? 0)));
    },

    getSiegeDeuteriumInitial(siege) {
      if (!siege) return 0;
      if (siege.type==='occupy' && siege.occupationTerms) return siege.occupationTerms.reserveD;
      const initial = Number(siege.deuteriumInitial || 0);
      if (initial > 0) return initial;
      return siege.type === 'occupy'
        ? Math.max(0, Math.floor(Number(siege.targetDeuterium || 0)))
        : Math.max(0, Math.floor(Number(siege.fuelRemaining ?? siege.cargo?.deuterium ?? 0)));
    },

    // Wrapper unificato per lanciare qualsiasi missione (incluse embargo, occupy, spinta % e ore esplorazione)
    launchEnhancedFleet(universe, planetIndex, targetCoords, mission, fleetSelection, cargo = {}, options = {}) {
      if (mission==='raid') return window.UniversumGalaxy.launchFleet(universe,planetIndex,targetCoords,mission,
        fleetSelection,{metal:0,crystal:0,deuterium:0,...cargo},options);
      window.UniversumRaiders?.validateComposition(mission,fleetSelection);

      const Data = window.UniversumData;
      const Galaxy = window.UniversumGalaxy;
      const MCore = window.UniversumMissionsCore;

      const planet = universe.planets[planetIndex];
      if (!planet) throw new Error('Pianeta di partenza non valido.');

      // 1. Controllo Slot Flotta (5 base + Tecnologia Informatica)
      const maxSlots = MCore ? MCore.getMaxFleetSlots(universe) : (5 + Number(universe.researches?.computerTech || 0));
      const usedSlots = MCore ? MCore.getUsedFleetSlots(universe) : (universe.fleetsInFlight || []).length;
      if (usedSlots >= maxSlots) {
        throw new Error(`Tutti gli slot flotta sono occupati (${usedSlots}/${maxSlots}). Potenzia Tecnologia Informatica!`);
      }

      // 2. Controllo Embargo su partenza o destinazione (solo un attacco di liberazione puÃ² ingaggiare)
      const originEmbargo = SiegeMissions.hasActiveEmbargo(universe, planet.coords);
      if (originEmbargo && mission !== 'attack') {
        throw new Error(`Partenza bloccata! Il pianeta [${planet.coords.g}:${planet.coords.s}:${planet.coords.p}] Ã¨ sotto Embargo Planetario.`);
      }
      const targetEmbargo = SiegeMissions.hasActiveEmbargo(universe, targetCoords);
      if (targetEmbargo && mission !== 'attack') {
        throw new Error(`Rotta bloccata! [${targetCoords.g}:${targetCoords.s}:${targetCoords.p}] Ã¨ isolato da un Embargo Planetario.`);
      }

      if (mission === 'occupy' && !window.UniversumOccupation.mayStart(universe,targetCoords,Date.now()))
        throw Error('Occupazione attiva o riposo di 24 ore non concluso.');

      const specialistTransfer = window.UniversumServices?.transfer(universe,mission,targetCoords,fleetSelection);
      const route = options.originType === 'galattica' ? null : {origin:planet.coords,target:targetCoords};
      const specialistTravel = specialistTransfer && Galaxy.usesSpecialistTravel(universe,fleetSelection,mission,route);
      // 3. Validazione navi selezionate
      const incursion = mission === 'incursion';
      if (incursion && options.originType === 'galattica') throw Error('Incursione: partenza solo da un pianeta.');
      const ships = {};
      let totalShips = 0;
      let totalCargoCapacity = 0;

      for (const [sid, rawQty] of Object.entries(fleetSelection || {})) {
        const qty = Math.max(0, Math.floor(Number(rawQty) || 0));
        if (qty <= 0 || (sid==='solarSatellite' && (incursion || specialistTravel || Galaxy.usesOrdinaryTravel?.(universe,fleetSelection,mission)))) continue;
        const dock = planet.bacinoSpaziale;
        const avail = sid === 'invictus' ? Number(dock?.invictusActive || 0)
          : sid === 'crepuscolo' ? Number(dock?.crepuscolo?.status === 'active')
          : Number(planet.fleet[sid] || 0);
        if (qty > avail) {
          throw new Error(`Navi insufficienti per ${Data.SHIPS[sid]?.name || sid}.`);
        }
        ships[sid] = qty;
        totalShips += qty;
        totalCargoCapacity += (Data.SHIPS[sid]?.cargo || 0) * qty;
      }

      if (totalShips <= 0) {
        throw new Error('Seleziona almeno una nave per avviare la missione.');
      }

      if (mission==='spy' && !ships.espionageProbe) {
        throw Error('Devi includere almeno una Sonda Spia.');
      }

      const orbitingAtOrigin = (universe.incomingSieges || []).some(
        (s) => window.UniversumOccupation.mayEngage(s) && SiegeMissions.sameCoords(s.targetCoords, planet.coords)
      );
      if (SiegeMissions.sameCoords(planet.coords, targetCoords) && !(mission === 'attack' && orbitingAtOrigin)) {
        throw new Error('Le coordinate di destinazione coincidono con il pianeta di partenza.');
      }

      // Same admission checks as direct planetary launches. Selection normalizes
      // its input, so use a temporary planet view until every guard has passed.
      let incursionHangars = null;
      if (incursion) {
        const hangars = window.UniversumHangars;
        incursionHangars = ships.mothership
          ? hangars.select({ ...planet }, ships.mothership, options.carrierIds || null, true) : [];
        hangars.validateMission(ships, incursionHangars);
        const targetSlot = Galaxy.generateProceduralSlot(universe, targetCoords.g, targetCoords.s, targetCoords.p);
        if (targetSlot.ownerType !== 'bot') throw new Error('Incursione consentita solo contro un pianeta nemico.');
      }

      // 4. Calcolo distanza e statistiche con Spinta Carburante (10%-100%) ed Esplorazione
      const dist = Galaxy.calculateDistance(planet.coords, targetCoords);
      const fuelPercent = Math.min(100, Math.max(10, Number(options.fuelPercent) || 100));
      const ordinaryExploration = (mission === 'explore' || mission === 'expedition') &&
        Galaxy.usesOrdinaryTravel?.(universe,ships,mission);
      if (ordinaryExploration) mission = 'explore';
      let exploreHours = ordinaryExploration ? (options.exploreHours ?? options.expeditionHours)
        : mission === 'explore'
          ? Math.min(MCore ? MCore.getMaxExploreHours(universe) : 1, Math.max(1, Number(options.exploreHours) || 1))
          : 0;

      const stats = MCore
        ? MCore.getAdjustedFlightStats(universe, ships, dist, fuelPercent, exploreHours, mission, 'enhanced', route)
        : (specialistTravel || Galaxy.usesOrdinaryTravel?.(universe,ships,mission))
          ? Galaxy.getFleetSpeedAndFuel(universe, ships, dist, fuelPercent,{planetaryMission:mission,route})
          : Galaxy.getFleetSpeedAndFuel(universe, ships, dist);

      if (ordinaryExploration) {
        if (!MCore) throw Error('Preventivo di esplorazione non disponibile.');
        exploreHours = stats.exploreHours;
      }

      // C2: validate the base quote and the jump surcharge before mutation.
      let ordinaryJumpFuel=0;
      if (stats.ordinary && ships.invictus) {
        if (targetCoords.g !== planet.coords.g) throw Error("L'Invictus non può saltare tra galassie.");
        ordinaryJumpFuel=Galaxy.getInvictusJumpCost(planet.coords,targetCoords,ships.invictus);
      }
      if (options.expectedFlightStats) Galaxy.validateExpectedFlightQuote(stats,stats.holdDurationSec || 0,stats.holdFuelCost || 0,options.expectedFlightStats,ordinaryJumpFuel);
      // 5. Controllo Carico e Riserva Deuterio per Embargo/Occupazione
      const loadM = Math.max(0, Math.floor(Number(cargo.metal) || 0));
      const loadC = Math.max(0, Math.floor(Number(cargo.crystal) || 0));
      const loadD = Math.max(0, Math.floor(Number(cargo.deuterium) || 0));
      const totalLoad = loadM + loadC + loadD;

      if (specialistTransfer && !specialistTravel) window.UniversumServices.settlePlanet(universe,planet);
      if (!stats.ordinary && totalLoad > (specialistTransfer ? Math.max(0,totalCargoCapacity-stats.fuelCost) : totalCargoCapacity)) {
        throw new Error(`CapacitÃ  stiva superata (${totalLoad.toLocaleString('it-IT')} / ${totalCargoCapacity.toLocaleString('it-IT')}).`);
      }

      if (mission === 'embargo' && loadD < 500) {
        throw new Error('Per imporre un Embargo Planetario devi caricare almeno 500 Deuterio nelle stive per mantenere l’orbita!');
      }

      const blackHoleExtra = (mission === 'explore' && options.blackHole) ? 50000 : 0;
      if (!stats.ordinary && ships.invictus && targetCoords.g !== planet.coords.g) throw Error("L'Invictus non può saltare tra galassie.");
      const jumpFuel = stats.ordinary ? ordinaryJumpFuel : ships.invictus ? Galaxy.getInvictusJumpCost(planet.coords,targetCoords,ships.invictus) : 0;
      // New legacy embargo/occupation departures reserve the actual travel and jump fuel.
      // Do not change their legacy tariff, orbit maintenance or creative-mode rules.
      if (!universe.creativeMode && !specialistTransfer && (mission === 'embargo' || mission === 'occupy') &&
          totalLoad + stats.fuelCost + jumpFuel > totalCargoCapacity) {
        throw new Error('Capacità di carico delle navi insufficiente per risorse + carburante.');
      }
      const carrierSelectionHome = specialistTravel && ships.mothership ? {...planet} : planet;
      const carrierHangars = incursion ? incursionHangars : ships.mothership
        ? window.UniversumHangars.select(carrierSelectionHome,ships.mothership,options.carrierIds) : [];
      const ordinaryDepartureTime=stats.ordinary ? Date.now() : null;
      const extraFuel = blackHoleExtra + jumpFuel;
      const holdFuel = stats.holdFuelCost || 0;
      if (stats.ordinary) Galaxy.validateOrdinaryFlight(stats,{metal:loadM,crystal:loadC,deuterium:loadD},blackHoleExtra,stats.holdDurationSec || 0,ordinaryDepartureTime,holdFuel,jumpFuel,
        (ships.invictus || ships.crepuscolo) ? [planet.coords,targetCoords] : null);
      const totalDeutNeeded = stats.fuelCost + loadD + extraFuel + holdFuel;
      if (specialistTravel) window.UniversumServices.settlePlanet(universe,planet);

      if (!universe.creativeMode) {
        if ((planet.resources.metal || 0) < loadM ||
            (planet.resources.crystal || 0) < loadC ||
            (planet.resources.deuterium || 0) < totalDeutNeeded) {
          throw new Error(`Risorse o Deuterio insufficienti (richiesti ${totalDeutNeeded.toLocaleString('it-IT')} D inclusi carburante e carico).`);
        }
        planet.resources.metal -= loadM;
        planet.resources.crystal -= loadC;
        planet.resources.deuterium -= totalDeutNeeded;
      }

      if (carrierHangars.length) {
        if (specialistTravel) planet.mothershipHangars=carrierSelectionHome.mothershipHangars;
        window.UniversumHangars.take(planet,carrierHangars);
      }
      // Scala le navi dal pianeta
      for (const [sid, qty] of Object.entries(ships)) {
        if (sid === 'invictus') planet.bacinoSpaziale.invictusActive -= qty;
        else if (sid === 'crepuscolo') planet.bacinoSpaziale.crepuscolo.status = 'inMission';
        else planet.fleet[sid] = Math.max(0, (planet.fleet[sid] || 0) - qty);
      }

      const now = ordinaryDepartureTime ?? Date.now();
      if (specialistTransfer) window.UniversumServices.settlePlanet(universe,planet);
      const timeline = mission === 'explore' && MCore?.buildExplorationTimeline
        ? MCore.buildExplorationTimeline(now, stats.durationSec, stats.holdDurationSec || 0)
        : null;
      const totalOutboundSec = stats.durationSec + (stats.holdDurationSec || 0);
      const arrivalTime = timeline ? timeline.arrivalTime : now + totalOutboundSec * 1000;
      const returnTime = timeline ? timeline.returnTime : arrivalTime + stats.durationSec * 1000;

      const ransomDemand = mission === 'occupy' ? {
        metal: Math.max(0, Math.floor(Number(options.ransom?.metal) || 0)),
        crystal: Math.max(0, Math.floor(Number(options.ransom?.crystal) || 0)),
        deuterium: Math.max(0, Math.floor(Number(options.ransom?.deuterium) || 0))
      } : null;

      const missionObj = {
        ...(mission==='attack' ? {combatVersion:1,attackReturnVersion:1} : {}),
        ...(mission==='spy' ? {spyDepartureTech:Object.fromEntries(
          ['espionageTech','weaponsTech','shieldingTech','armourTech'].map(id=>[id,Number(universe.researches?.[id] || 0)]))} : {}),
        id: 'flt_' + now + '_' + Math.random().toString(36).slice(2, 7),
        originPlanetId: planet.id,
        carrierHangars,
        ...((ships.invictus || ships.crepuscolo) ? {birthBacinoAt:planet.bacinoSpaziale?.startedAt ?? null} : {}),
        originCoords: { ...planet.coords },
        targetCoords: { ...targetCoords },
        mission,
        ...(mission==='occupy' ? {occupationVersion:1} : {}),
        ships,
        cargo: { metal: loadM, crystal: loadC, deuterium: loadD },
        fuelPercent,
        exploreHours,
        options: { blackHole: Boolean(options.blackHole) },
        ...(['explore','expedition'].includes(mission) ? {rewardRulesVersion:window.__UniversumGalaxyModules?.explorationRewardVersion || 2,
          ...(ships.crepuscolo ? {expeditionCrepuscoloAt:planet.bacinoSpaziale.crepuscolo.startedAt ?? null} : {})} : {}),
        ransomDemand,
        status: 'outbound',
        departureTime: now,
        arrivalTime,
        returnTime,
        ...(timeline || {})
      };

      if (!Array.isArray(universe.fleetsInFlight)) universe.fleetsInFlight = [];
      universe.fleetsInFlight.push(missionObj);

      return missionObj;
    },

    settleExpiredOccupations(universe, now) {
      for (let i = (universe.activeSieges || []).length - 1; i >= 0; i--) {
        const s = universe.activeSieges[i];
        if (s?.type === 'occupy' && s.occupationTerms) SiegeMissions.settleOccupationIfExpired(universe,s,now);
      }
    },

    settleOccupationIfExpired(universe, siege, now) {
      if (now >= siege.occupationTerms.endAt) {
        SiegeMissions.withdrawSiege(universe,siege.id,'Autonomia conclusa: liquidazione unica e rientro.',now);
      }
    },

    // Processa l'arrivo e il mantenimento continuo di Embargo e Occupazione
    tickSiegesAndMissions(universe) {
      if (!universe) return;
      const now = Date.now();
      if (!Array.isArray(universe.activeSieges)) universe.activeSieges = [];
      if (!Array.isArray(universe.incomingSieges)) universe.incomingSieges = [];
      if (!Array.isArray(universe.messages)) universe.messages = [];

      // A. Intercetta arrivi delle missioni speciali prima del resolver standard
      for (let i = (universe.fleetsInFlight || []).length - 1; i >= 0; i--) {
        const f = universe.fleetsInFlight[i];
        if (f.status !== 'outbound' || now < f.arrivalTime) continue;

        if (f.mission === 'embargo' || f.mission === 'occupy' || f.mission === 'blockade') {
          const siegeType = f.mission === 'occupy' ? 'occupy' : 'embargo';
          const key = `${f.targetCoords.g}:${f.targetCoords.s}:${f.targetCoords.p}`;
          const target = SiegeMissions.getSiegeTarget(universe, f.targetCoords);
          const Galaxy = window.UniversumGalaxy;
          const O=window.UniversumOccupation;
          if (siegeType==='occupy' && f.occupationVersion===1 && !O.mayStart(universe,f.targetCoords,now)) {
            f.status='returning';
            universe.messages.unshift({id:'msg_'+now+'_occ_'+f.id,type:'combat',title:`Occupazione respinta [${key}]`,body:'Occupazione già presente o riposo di 24 ore non concluso. La flotta rientra.',time:now});
            continue;
          }

          if (!target.data || !Galaxy?.resolveCombat) {
            f.status = 'returning';
            f.returnTime = now + 60000;
            universe.messages.unshift({
              id: 'msg_' + now + '_' + Math.random().toString(36).slice(2, 5),
              type: 'combat',
              title: `Missione ${siegeType === 'embargo' ? 'Embargo' : 'Occupazione'} annullata [${key}]`,
              body: 'Nessun bersaglio valido alle coordinate: la flotta rientra alla base.',
              time: now
            });
            continue;
          }

          // Battaglia preliminare: solo chi vince puo' imporre embargo/occupazione
          const manifest = f.carrierHangars || [];
          const newOccupation=siegeType==='occupy' && f.occupationVersion===1;
          const defender=target.planet;
          const H=window.UniversumHangars;
          const defending=newOccupation && defender?.fleet?.mothership && H
            ? H.normalizePlanet({...defender}) : [];
          const combat = Galaxy.resolveCombat(f.ships || f.fleet || {}, universe.researches,target.data,{
            ...(manifest.length ? {attackerTags:{mothership:manifest.map(h=>h.id)}} : {}),
            ...(defending.length ? {defenderTags:{mothership:defending.map(h=>h.id)}} : {})
          });
          let occupation;
          try {
            occupation=O.preflightActivation(universe,f,combat,target.kind,target.planet?.id,now);
          } catch (error) {
            f.status='returning';
            universe.messages.unshift({id:'msg_'+now+'_occ_'+f.id,type:'combat',title:`Occupazione respinta [${key}]`,body:error.message,time:now});
            continue;
          }
          const alive = new Set(combat.attackerTagsAlive?.mothership || []);
          f.carrierHangars = manifest.filter(h=>alive.has(h.id));
          if (combat.attackerCrepuscoloDamaged && combat.attackerSurvivors?.crepuscolo) f.crepuscoloDamaged=true;
          if (newOccupation && defender) {
            if (defending.length) {
              const ids=new Set(combat.defenderTagsAlive?.mothership || []);
              defender.mothershipHangars=defending.filter(h=>ids.has(h.id));
            }
            window.UniversumServices?.settlePlanet(universe,defender,now);
          }
          SiegeMissions.applySiegeDefenderOutcome(universe, target, combat, f.targetCoords, {keepUnaccountedResources:newOccupation});
          if (newOccupation && defender) window.UniversumServices?.settlePlanet(universe,defender,now);

          // Report per l'attaccato (difensore) nel diario di bordo
          universe.messages.unshift({
            id: 'msg_def_' + now + '_' + Math.random().toString(36).slice(2, 5),
            type: 'combat',
            title: `Rapporto Difesa [${key}] — ${combat.result.toUpperCase()} (${siegeType === 'embargo' ? 'Embargo' : 'Occupazione'})`,
            body: `Il pianeta attaccato ha affrontato la flotta ${siegeType === 'embargo' ? 'da embargo' : 'di occupazione'}. Round: ${combat.roundsPlayed}. ${SiegeMissions.combatDetails(combat)}`,
            time: now
          });

          const survivors = combat.attackerSurvivors || {};
          const survivorCount = Object.values(survivors).reduce((acc, q) => acc + Number(q || 0), 0);

          if (combat.result !== 'attacker_win' || survivorCount <= 0) {
            universe.messages.unshift({
              id: 'msg_' + now + '_' + Math.random().toString(36).slice(2, 5),
              type: 'combat',
              title: `Rapporto Battaglia [${key}] — ${combat.result.toUpperCase()} (${siegeType === 'embargo' ? 'Embargo' : 'Occupazione'} respinto)`,
              body: `Round: ${combat.roundsPlayed}. Detriti: ${combat.debris.metal.toLocaleString('it-IT')} M, ${combat.debris.crystal.toLocaleString('it-IT')} C. ${SiegeMissions.combatDetails(combat)}`,
              time: now
            });
            if (survivorCount <= 0) {
              universe.fleetsInFlight.splice(i, 1);
            } else {
              f.ships = { ...survivors };
              f.fleet = { ...survivors };
              f.status = 'returning';
              const back = Galaxy.getFleetSpeedAndFuel ? Galaxy.getFleetSpeedAndFuel(universe, survivors, Galaxy.calculateDistance(f.targetCoords, f.originCoords)) : { durationSec: 60 };
              f.returnTime = now + Math.max(5, back.durationSec || 60) * 1000;
              f.arrivalTime = f.returnTime;
            }
            continue;
          }

          const startFuel = siegeType === 'embargo' ? Number(f.cargo?.deuterium || 0) : 0;
          const targetDeut = Number(target.data.resources?.deuterium || 0);
          const siegeObj = {
            id: 'siege_' + now + '_' + Math.random().toString(36).slice(2, 6),
            type: siegeType,
            ...occupation,
            originPlanetId: f.originPlanetId,
            originGalatticaId: f.originGalatticaId,
            birthBacinoAt: f.birthBacinoAt,
            crepuscoloDamaged: f.crepuscoloDamaged,
            carrierHangars: f.carrierHangars,
            originCoords: { ...f.originCoords },
            targetCoords: { ...f.targetCoords },
            targetName: target.planet?.name || target.slot?.name || key,
            ships: { ...survivors },
            cargo: { ...(f.cargo || { metal: 0, crystal: 0, deuterium: 0 }) },
            fuelRemaining: startFuel,
            targetDeuterium: targetDeut,
            deuteriumInitial: siegeType === 'embargo' ? startFuel : targetDeut,
            ransom: f.ransomDemand || f.ransom || { metal: 10000, crystal: 5000, deuterium: 2500 },
            startedAt: now,
            lastTickAt: now
          };
          if (siegeType === 'embargo') siegeObj.cargo.deuterium = startFuel;

          O.recordStart(universe,siegeObj);
          universe.fleetsInFlight.splice(i,1);
          universe.activeSieges.push(siegeObj);
          universe.messages.unshift({
            id: 'msg_' + now + '_' + Math.random().toString(36).slice(2, 5),
            type: 'combat',
            title: siegeType === 'embargo'
              ? `Embargo Planetario attivo su [${key}]`
              : `Occupazione Planetaria avviata su [${key}]`,
            body: (siegeType === 'embargo'
              ? `Battaglia vinta. Rotte da/per il pianeta bloccate finche' resta deuterio in stiva (${Math.floor(siegeObj.fuelRemaining).toLocaleString('it-IT')} D). `
              : f.occupationVersion===1
                ? 'Battaglia vinta. Mantenimento dalla riserva della flotta; prelievo unico alla conclusione. '
                : `Battaglia vinta. La flotta occupa il pianeta: preleva il 5% delle risorse al giorno e consuma il deuterio del pianeta occupato (${Math.floor(targetDeut).toLocaleString('it-IT')} D). `) +
              `Round: ${combat.roundsPlayed}. ${SiegeMissions.combatDetails(combat)}`,
            time: now
          });

        }
      }

      // B. Aggiornamento continuo degli embarghi & Occupazioni attivi
      const Data = window.UniversumData;
      for (let i = universe.activeSieges.length - 1; i >= 0; i--) {
        const s = universe.activeSieges[i];
        if (s.type==='occupy' && s.occupationTerms) {
          SiegeMissions.settleOccupationIfExpired(universe,s,now);
          continue;
        }
        const elapsedSec = Math.max(0, (now - (s.lastTickAt || now)) / 1000);
        if (elapsedSec < 1) continue;
        s.lastTickAt = now;

        // Calcola consumo orario dei motori in orbita
        let hourlyBurn = 0;
        for (const [sid, qty] of Object.entries(s.ships || {})) {
          hourlyBurn += Data.getShipFuelConsumption(sid) * Number(qty || 0);
        }
        hourlyBurn = Math.max(40, hourlyBurn);
        const burnThisTick = (hourlyBurn / 3600) * elapsedSec;

        if (s.type === 'embargo') {
          // Embargo: dura finche' le stive della flotta assediante hanno Deuterio
          if (typeof s.fuelRemaining !== 'number') s.fuelRemaining = Number(s.cargo?.deuterium || 0);
          if (!s.deuteriumInitial) s.deuteriumInitial = s.fuelRemaining;
          s.fuelRemaining = Math.max(0, s.fuelRemaining - burnThisTick);
          s.cargo.deuterium = s.fuelRemaining;
          if (s.fuelRemaining <= 0) {
            SiegeMissions.withdrawSiege(universe, s.id, 'Deuterio in stiva esaurito: embargo terminato, flotta in rientro.');
          }
        } else if (s.type === 'occupy') {
          // Occupazione: ruba il 5%/giorno delle risorse reali del pianeta e ne consuma il Deuterio
          const target = SiegeMissions.getSiegeTarget(universe, s.targetCoords);
          const res = target.data?.resources;
          if (!res) {
            SiegeMissions.withdrawSiege(universe, s.id, 'Pianeta occupato non piu raggiungibile: flotta in rientro con il bottino.');
            continue;
          }
          if (!s.deuteriumInitial) s.deuteriumInitial = Number(res.deuterium || 0);

          const rate = (0.05 / 86400) * elapsedSec;
          if (!s.theftPending) s.theftPending = { metal: 0, crystal: 0, deuterium: 0 };
          s.theftPending.metal += Number(res.metal || 0) * rate;
          s.theftPending.crystal += Number(res.crystal || 0) * rate;
          s.theftPending.deuterium += Number(res.deuterium || 0) * rate;

          for (const k of ['metal', 'crystal', 'deuterium']) {
            const take = Math.floor(s.theftPending[k]);
            if (take > 0) {
              const actual = Math.min(take, Math.floor(Number(res[k] || 0)));
              res[k] = Math.max(0, Number(res[k] || 0) - actual);
              s.cargo[k] = (s.cargo[k] || 0) + actual;
              s.theftPending[k] -= take;
            }
          }

          // Mantenimento orbitale pagato con il Deuterio del pianeta occupato
          const deutBefore = Number(res.deuterium || 0);
          res.deuterium = Math.max(0, deutBefore - burnThisTick);
          s.targetDeuterium = res.deuterium;

          if (target.kind === 'bot') {
            const key = `${s.targetCoords.g}:${s.targetCoords.s}:${s.targetCoords.p}`;
            if (!universe.galaxyDeltas) universe.galaxyDeltas = {};
            universe.galaxyDeltas[key] = {
              ...(universe.galaxyDeltas[key] || {}),
              botRolls:window.__UniversumGalaxyModules.botRolls(universe.galaxyDeltas[key]),
              resourcesOverride: { metal: res.metal, crystal: res.crystal, deuterium: res.deuterium }
            };
          }

          if (s.targetDeuterium <= 0) {
            SiegeMissions.withdrawSiege(universe, s.id, 'Deuterio del pianeta occupato esaurito: occupazione terminata, flotta in rientro con il bottino.');
          }
        }
      }
    },

    // Ritira manualmente una flotta in embargo/occupazione facendola rientrare con il bottino
    withdrawSiege(universe, siegeId, reasonText = '', now = Date.now()) {
      const idx = (universe.activeSieges || []).findIndex((s) => s.id === siegeId);
      if (idx === -1) return;
      const siege = universe.activeSieges[idx];

      const Galaxy = window.UniversumGalaxy;
      const dist = Galaxy.calculateDistance(siege.originCoords, siege.targetCoords);
      const stats = Galaxy.getFleetSpeedAndFuel(universe, siege.ships, dist);
      let returnedCargo=siege.cargo, returnStart=now;
      if (siege.type==='occupy' && siege.occupationTerms) {
        const O=window.UniversumOccupation;
        const target=SiegeMissions.getSiegeTarget(universe,siege.targetCoords);
        const identity=siege.occupationTarget;
        const same=identity?.kind===target.kind && (target.kind==='bot' || (target.kind==='planet' && target.planet?.id===identity.id));
        const k=O.key(siege.targetCoords);
        // Il saldo già contabilizzato è quello effettivamente conservato nello stato.
        // La vista procedurale di un BOT senza override non è un saldo persistito.
        const source=same && O.lootEligible(universe,siege)
          ? (target.kind==='planet' ? target.planet.resources : universe.galaxyDeltas?.[k]?.resourcesOverride) : null;
        const result=O.settle({terms:siege.occupationTerms,ships:siege.ships,cargo:siege.cargo,resources:source || {},now});
        // Prepara l'intera liquidazione prima delle mutazioni; nessun accredito su un bersaglio sostituito.
        returnStart=O.logicalEnd(siege.occupationTerms,now);
        O.recordEnd(universe,siege.targetCoords,siege.occupationFleetId,returnStart,siege.occupationTerms.startedAt);
        if (source) Object.assign(source,result.resources);
        returnedCargo=result.cargo;

      }
      universe.activeSieges.splice(idx,1);
      universe.fleetsInFlight.push({
        id: siege.occupationTerms ? siege.occupationFleetId : 'flt_ret_' + now + '_' + Math.random().toString(36).slice(2, 6),
        originPlanetId: siege.originPlanetId,
            originGalatticaId: siege.originGalatticaId,
            birthBacinoAt: siege.birthBacinoAt,
            crepuscoloDamaged: siege.crepuscoloDamaged,
            carrierHangars: siege.carrierHangars,
        originCoords: { ...siege.originCoords },
        targetCoords: { ...siege.targetCoords },
        mission: siege.type,
        ships: { ...siege.ships },
        cargo: {
          metal: Math.floor(returnedCargo?.metal || 0),
          crystal: Math.floor(returnedCargo?.crystal || 0),
          deuterium: Math.floor(returnedCargo?.deuterium || 0)
        },
        status: 'returning',
        departureTime: returnStart - stats.durationSec * 1000,
        arrivalTime: returnStart,
        returnStartTime: returnStart,
        returnTime: returnStart + stats.durationSec * 1000
      });

      if (reasonText) {
        universe.messages.unshift({
          id: 'msg_' + now,
          title: `Fine operazione orbitale [${siege.targetCoords.g}:${siege.targetCoords.s}:${siege.targetCoords.p}]`,
          body: reasonText,
          time: now
        });
      }
    },

    recordIncomingEnd(universe,siege,now) {
      if (siege.type!=='occupy' || !siege.occupationTerms) return;
      const O=window.UniversumOccupation;
      const end=O.logicalEnd(siege.occupationTerms,now);
      O.recordEnd(universe,siege.targetCoords,siege.occupationFleetId,end,siege.occupationTerms.startedAt);
    },

    // Il difensore paga il riscatto per liberare il proprio pianeta dall'occupazione
    payOccupationRansom(universe, incomingSiegeId) {
      const idx = (universe.incomingSieges || []).findIndex((s) => s.id === incomingSiegeId);
      if (idx === -1) throw new Error('Occupazione non piÃ¹ attiva.');
      const siege = universe.incomingSieges[idx];
      if (!window.UniversumOccupation.mayEngage(siege)) throw Error('Occupazione scaduta.');
      const planet = universe.planets.find((p) => SiegeMissions.sameCoords(p.coords, siege.targetCoords));
      if (!planet) throw new Error('Pianeta non trovato.');

      const rM = Number(siege.ransom?.metal || 0);
      const rC = Number(siege.ransom?.crystal || 0);
      const rD = Number(siege.ransom?.deuterium || 0);

      if ((planet.resources.metal || 0) < rM ||
          (planet.resources.crystal || 0) < rC ||
          (planet.resources.deuterium || 0) < rD) {
        throw new Error('Risorse insufficienti sul pianeta per pagare il riscatto richiesto.');
      }

      SiegeMissions.recordIncomingEnd(universe,siege,Date.now());
      planet.resources.metal -= rM;
      planet.resources.crystal -= rC;
      planet.resources.deuterium -= rD;
      universe.incomingSieges.splice(idx, 1);

      window.UniversumUI?.toast('Riscatto pagato! La flotta occupante ha lasciato l’orbita.', 'success');
    },

    // Il difensore lancia un contrattacco locale contro la flotta orbitale
    attackOrbitingSiege(universe, incomingSiegeId) {
      const idx = (universe.incomingSieges || []).findIndex((s) => s.id === incomingSiegeId);
      if (idx === -1) throw new Error('Flotta orbitale non piÃ¹ presente.');
      const siege = universe.incomingSieges[idx];
      if (!window.UniversumOccupation.mayEngage(siege)) throw Error('Occupazione scaduta.');
      const planet = universe.planets.find((p) => SiegeMissions.sameCoords(p.coords, siege.targetCoords));
      if (!planet) throw new Error('Pianeta non trovato.');

      const combat = window.UniversumGalaxy.resolveCombat(planet.fleet, universe.researches, {
        fleet: siege.ships || {},
        defenses: {},
        tech: { weaponsTech: 2, shieldingTech: 2, armourTech: 2 },
        resources: { metal: 0, crystal: 0, deuterium: 0 },
        buildings: {}
      });

      if (combat.result==='attacker_win') SiegeMissions.recordIncomingEnd(universe,siege,Date.now());
      planet.fleet = combat.attackerSurvivors;
      if (!Array.isArray(universe.messages)) universe.messages = [];
      universe.messages.unshift({
        id: 'msg_def_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        type: 'combat',
        title: `Rapporto Difesa [${siege.targetCoords.g}:${siege.targetCoords.s}:${siege.targetCoords.p}] — ${combat.result.toUpperCase()} (Flotta orbitale)`,
        body: `${planet.name} ha ingaggiato la flotta nemica in orbita (${siege.type === 'occupy' ? 'Occupazione' : 'Embargo'}). Round: ${combat.roundsPlayed}. Detriti: ${combat.debris.metal.toLocaleString('it-IT')} M, ${combat.debris.crystal.toLocaleString('it-IT')} C. ${SiegeMissions.combatDetails(combat)}`,
        time: Date.now()
      });
      if (combat.result === 'attacker_win') {
        universe.incomingSieges.splice(idx, 1);
        window.UniversumUI?.toast('Flotta orbitale distrutta! Il blocco sul pianeta Ã¨ stato spezzato.', 'success');
      } else {
        siege.ships = combat.defenderFleetSurvivors;
        window.UniversumUI?.toast('Contrattacco respinto: la flotta nemica mantiene ancora l’orbita!', 'error');
      }
    }
  };

  // Aggancia automaticamente il tick degli assedi dentro il loop principale senza toccare engine-core.js
  const origTick = window.UniversumEngine?.tick;
  if (typeof origTick === 'function') {
    window.UniversumEngine.tick = function (universe, deltaSec) {
      const completed = origTick.call(window.UniversumEngine, universe, deltaSec);
      SiegeMissions.tickSiegesAndMissions(universe);
      return completed;
    };
  }

  window.UniversumSiege = SiegeMissions;
})();
