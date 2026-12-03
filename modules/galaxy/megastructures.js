/** UNIVERSUM / modules/galaxy/megastructures.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';
  const G = window.__UniversumGalaxyModules;
  // Bridge lazy per le funzioni definite negli altri moduli.
  const addMessage = (...args) => G.addMessage(...args);
  const calculateDistance = (...args) => G.calculateDistance(...args);
  const coordKey = (...args) => G.coordKey(...args);
  const generateProceduralSlot = (...args) => G.generateProceduralSlot(...args);
  const getFleetSpeedAndFuel = (...args) => G.getFleetSpeedAndFuel(...args);



  // =========================================================
  // 2. CREAZIONE LUNA, PORTALE IPERSPAZIALE E FALANGE
  // =========================================================
  function getMoonCreationCost(universe) {
    if (universe.creativeMode) return { metal: 0, crystal: 0, deuterium: 0 };
    if (universe.startTier === 'rich' || universe.startTier === 'millionaire') {
      return { metal: 20000, crystal: 20000, deuterium: 10000 };
    }
    return { metal: 100000, crystal: 100000, deuterium: 50000 };
  }


  function makeMoon(name = 'Luna') {
    return {
      name,
      diameter: 8000,
      fieldsMax: 1,
      resources: { metal: 0, crystal: 0, deuterium: 0 },
      buildings: {
        lunarBase: 0,
        lunarStorage: 0,
        lunarShield: 0,
        secretShipyard: 0,
        sensorPhalanx: 0,
        jumpGate: 0
      },
      buildQueue: [],
      jumpGateCooldownUntil: 0
    };
  }


  function createMoon(universe, planetIndex) {
    if (!universe.creativeMode) throw new Error('In modalità Normale la Luna si ottiene con il Mercante di Lune, dal menu Commercio e BOT.');
    const planet = universe.planets[planetIndex];
    if (!planet) throw new Error('Pianeta non trovato.');
    if (planet.moon) throw new Error('Questo pianeta possiede già una Luna.');
    if (planet.galatticaOrigin) throw new Error('Slot orbitale consumato dalla Galattica: niente Luna su questo pianeta.');
    if (planet.bacinoSpaziale) throw new Error('Slot orbitale occupato dal Bacino Spaziale: niente Luna sullo stesso pianeta.');

    const lunarTechLv = Number(universe.researches?.lunarTech || 0);
    if (!universe.creativeMode && lunarTechLv < 1) {
      throw new Error('Richiede Ingegneria Lunare Livello 1.');
    }

    const cost = getMoonCreationCost(universe);
    if (!universe.creativeMode) {
      if (
        planet.resources.metal < cost.metal ||
        planet.resources.crystal < cost.crystal ||
        planet.resources.deuterium < cost.deuterium
      ) {
        throw new Error(`Risorse insufficienti (${cost.metal.toLocaleString()} M, ${cost.crystal.toLocaleString()} C, ${cost.deuterium.toLocaleString()} D).`);
      }
      planet.resources.metal -= cost.metal;
      planet.resources.crystal -= cost.crystal;
      planet.resources.deuterium -= cost.deuterium;
    }

    planet.moon = makeMoon('Luna');

    const key = coordKey(planet.coords.g, planet.coords.s, planet.coords.p);
    if (!universe.galaxyDeltas) universe.galaxyDeltas = {};
    universe.galaxyDeltas[key] = Object.assign({}, universe.galaxyDeltas[key], {
      hasMoon: true,
      hasBacino: false,
      moonName: 'Luna'
    });

    return planet.moon;
  }


  function startBacinoSpaziale(universe, planetIndex) {
    const Data = window.UniversumData;
    const def = Data.BACINO_SPAZIALE;
    const planet = universe.planets[planetIndex];
    if (!planet) throw new Error('Pianeta non trovato.');
    if (planet.moon) throw new Error('Questo pianeta possiede già una Luna: niente Bacino Spaziale.');
    if (planet.galatticaOrigin) throw new Error('Slot orbitale consumato dalla Galattica: niente Bacino su questo pianeta.');
    if (planet.bacinoSpaziale) throw new Error('Bacino Spaziale già presente su questo pianeta.');
    if (!universe.creativeMode) {
      const check = Data.getBacinoStartRequirements(universe, planet);
      if (!check.met) throw new Error(`Requisiti Bacino mancanti: ${check.missing.join(', ')}`);
    }
    const now = Date.now();
    if (universe.creativeMode) {
      planet.bacinoSpaziale = {
        status: 'active', daysPaid: def.totalDays, daysTotal: def.totalDays,
        paid: Object.assign({}, def.totalCost), startedAt: now, nextPaymentAt: 0, completedAt: now,
        invictusActive: 0, invictusConstructions: [], everUsed: false, crepuscolo: null
      };
    } else {
      planet.bacinoSpaziale = {
        status: 'building', daysPaid: 0, daysTotal: def.totalDays,
        paid: { metal: 0, crystal: 0, deuterium: 0 }, startedAt: now, nextPaymentAt: now + def.dayMs,
        invictusActive: 0, invictusConstructions: [], everUsed: false, crepuscolo: null
      };
    }
    if (universe.creativeMode && universe.crepuscoloLimbo && window.UniversumEngine?.checkCrepuscoloLimbo) {
      window.UniversumEngine.checkCrepuscoloLimbo(universe, now);
    }
    const key = coordKey(planet.coords.g, planet.coords.s, planet.coords.p);
    if (!universe.galaxyDeltas) universe.galaxyDeltas = {};
    universe.galaxyDeltas[key] = Object.assign({}, universe.galaxyDeltas[key], {
      hasMoon: false, hasBacino: true
    });
    return planet.bacinoSpaziale;
  }


  // Il Bacino produce un solo lotto di Razziatori, senza occupare gli
  // slot di Invictus o Crepuscolo. Le unità mature entrano nella flotta locale.
  function isRaiderDockBusy(planet) {
    const dock = planet?.bacinoSpaziale;
    return Boolean(dock?.raiderConstruction || dock?.invictusConstructions?.length ||
      (dock?.crepuscolo && ['building','repairing','stopped'].includes(dock.crepuscolo.status)) ||
      dock?.galatticaConstruction);
  }

  function settleRaiderConstruction(planet, now = Date.now()) {
    const dock = planet?.bacinoSpaziale;
    const lot = dock?.raiderConstruction;
    if (dock?.status !== 'active' || !lot || !Number.isSafeInteger(lot.count) || lot.count < 1 ||
        !Number.isSafeInteger(lot.endAt) || lot.endAt > now ||
        !Number.isSafeInteger(lot.startedAt) || lot.endAt <= lot.startedAt) return 0;
    const current = planet.fleet?.raider ?? 0;
    if (!Number.isSafeInteger(current) || current < 0 || !Number.isSafeInteger(current + lot.count)) return 0;
    planet.fleet = {...planet.fleet, raider:current + lot.count};
    // Copia il Bacino: i modelli di lettura online possono condividere il
    // documento originale e non devono modificare il suo snapshot.
    const {raiderConstruction, ...remainingDock} = dock;
    planet.bacinoSpaziale = remainingDock;
    return lot.count;
  }

  function startRaiderConstruction(universe, planetIndex, count, now = Date.now()) {
    const Data = window.UniversumData;
    const unit = Data.SHIPS.raider;
    const planet = universe.planets?.[planetIndex];
    if (!planet || planet.bacinoSpaziale?.status !== 'active') throw Error('Serve un Bacino Spaziale attivo.');
    const qty = Number(count);
    if (!Number.isSafeInteger(qty) || qty < 1 || !Number.isSafeInteger(now) || now < 0) throw Error('Quantità non valida.');
    settleRaiderConstruction(planet, now);
    if (isRaiderDockBusy(planet)) throw Error('Il Bacino è già impegnato.');
    const current = planet.fleet?.raider ?? 0;
    if (!Number.isSafeInteger(current) || current < 0 || !Number.isSafeInteger(current + qty)) throw Error('Quantità non valida.');
    if (universe.creativeMode) {
      planet.fleet = {...planet.fleet, raider:current + qty};
      planet.bacinoSpaziale.everUsed = true;
      return {instant:true,count:qty,durationSec:0};
    }
    const req = Data.checkRequirements(unit.requirements,planet,universe,false);
    if (!req.met) throw Error(`Requisiti mancanti: ${req.missing.join(', ')}`);
    const cost = Object.fromEntries(Object.entries(unit.cost).map(([id,value])=>[id,value*qty]));
    const durationSec = window.UniversumEngine.getSingleUnitTime(universe,planet,'raider',false,false,now)*qty;
    const endAt = now + durationSec*1000;
    if (!Number.isSafeInteger(durationSec) || durationSec < 1 || !Number.isSafeInteger(endAt) ||
        !Object.values(cost).every(Number.isSafeInteger)) throw Error('Quantità non valida.');
    if (!Object.entries(cost).every(([k,n])=>Number.isFinite(planet.resources?.[k]) && planet.resources[k]>=n)) throw Error('Risorse insufficienti per avviare la produzione.');
    for (const [k,n] of Object.entries(cost)) planet.resources[k]-=n;
    const construction = {count:qty,startedAt:now,endAt};
    planet.bacinoSpaziale.everUsed=true;
    planet.bacinoSpaziale.raiderConstruction=construction;
    return {instant:false,count:qty,durationSec,construction};
  }

  function getInvictusCount(planet, universe) {
    const b = planet && planet.bacinoSpaziale;
    if (!b) return { active: 0, building: 0, inFlight: 0, total: 0 };
    const building = Array.isArray(b.invictusConstructions) ? b.invictusConstructions.length : 0;
    const active = Number(b.invictusActive) || 0;
    let inFlight = 0;
    if (universe && Array.isArray(universe.fleetsInFlight) && planet.id) {
      for (const f of universe.fleetsInFlight) {
        if (f.originPlanetId === planet.id) {
          inFlight += Math.max(0, Math.floor(Number((f.fleet || f.ships || {}).invictus || 0)));
        }
      }
    }
    return { active, building, inFlight, total: active + building + inFlight };
  }


  function getInvictusJumpCost(fromCoords, toCoords, count = 1) {
    const def = window.UniversumData.INVICTUS;
    const systemDistance = Math.abs((Number(toCoords.s) || 0) - (Number(fromCoords.s) || 0));
    return Math.ceil(systemDistance / def.jumpSystemsStep) * def.jumpDeuteriumPerShip * Math.max(0, Math.floor(Number(count) || 0));
  }


  function addInvictusDebris(universe, coords, count) {
    const Data = window.UniversumData;
    const spec = Data.SHIPS.invictus;
    const key = coordKey(coords.g, coords.s, coords.p);
    if (!universe.galaxyDeltas) universe.galaxyDeltas = {};
    const prev = (universe.galaxyDeltas[key] && universe.galaxyDeltas[key].debris) || { metal: 0, crystal: 0 };
    universe.galaxyDeltas[key] = Object.assign({}, universe.galaxyDeltas[key], {
      debris: {
        metal: prev.metal + Math.floor(spec.cost.metal * count * 0.3),
        crystal: prev.crystal + Math.floor(spec.cost.crystal * count * 0.3)
      }
    });
  }


  function startInvictusConstruction(universe, planetIndex) {
    const Data = window.UniversumData;
    const def = Data.INVICTUS;
    const planet = universe.planets[planetIndex];
    if (!planet) throw new Error('Pianeta non trovato.');
    settleRaiderConstruction(planet);
    const bacino = planet.bacinoSpaziale;
    if (!bacino || bacino.status !== 'active') throw new Error('Serve un Bacino Spaziale attivo per costruire un Invictus.');
    if (bacino.raiderConstruction) throw Error('Il Bacino è impegnato nella costruzione dei Razziatori.');
    if (!Array.isArray(bacino.invictusConstructions)) bacino.invictusConstructions = [];
    const counts = getInvictusCount(planet, universe);
    if (counts.total >= def.maxPerBacino) throw new Error(`Massimo ${def.maxPerBacino} Invictus per Bacino (attive + in costruzione + in missione).`);
    bacino.everUsed = true;
    const now = Date.now();
    if (universe.creativeMode) {
      bacino.invictusActive = counts.active + 1;
      return { instant: true, invictusActive: bacino.invictusActive };
    }
    const construction = {
      status: 'building', daysPaid: 0, daysTotal: def.totalDays,
      paid: { metal: 0, crystal: 0, deuterium: 0 }, startedAt: now, nextPaymentAt: now + def.dayMs
    };
    bacino.invictusConstructions.push(construction);
    return { instant: false, construction };
  }


  function isBacinoVuoto(planet, universe) {
    const b = planet && planet.bacinoSpaziale;
    if (!b || b.status !== 'active') return false;
    const counts = getInvictusCount(planet, universe);
    return counts.total === 0 && !b.crepuscolo && !b.galatticaConstruction && !b.raiderConstruction;
  }


  function getCrepuscoloState(universe) {
    let count = 0;
    const locations = [];
    const inMissionFrom = new Set();
    for (const pl of universe.planets || []) {
      if (pl.bacinoSpaziale && pl.bacinoSpaziale.crepuscolo) {
        count += 1; locations.push(pl.id);
        if (pl.bacinoSpaziale.crepuscolo.status === 'inMission') inMissionFrom.add(pl.id);
      }
    }
    for (const f of universe.fleetsInFlight || []) {
      const n = Math.max(0, Math.floor(Number((f.fleet || f.ships || {}).crepuscolo || 0)));
      if (n <= 0) continue;
      // Gia' contata come oggetto nel Bacino con stato inMission: non contarla due volte.
      if (inMissionFrom.has(f.originPlanetId)) continue;
      count += n;
    }
    if (universe.crepuscoloLimbo) count += 1;
    return { count, locations, has: count > 0 };
  }


  function makeCrepuscoloProject(kind, daysTotal, now) {
    return {
      status: kind === 'build' ? 'building' : 'repairing',
      projectKind: kind,
      repairKind: kind === 'build' ? null : kind,
      daysPaid: 0, daysTotal,
      paid: { metal: 0, crystal: 0, deuterium: 0 },
      startedAt: now, nextPaymentAt: now + window.UniversumData.CREPUSCOLO.dayMs
    };
  }


  function beginCrepuscoloBattleRepair(planet, now = Date.now()) {
    const bacino = planet && planet.bacinoSpaziale;
    if (!bacino || !bacino.crepuscolo) return false;
    const def = window.UniversumData.CREPUSCOLO;
    bacino.crepuscolo = Object.assign({}, bacino.crepuscolo, {
      status: 'repairing', projectKind: 'battle', repairKind: 'battle',
      daysPaid: 0, daysTotal: def.battleRepairDays,
      paid: { metal: 0, crystal: 0, deuterium: 0 }, startedAt: now, nextPaymentAt: now + def.dayMs
    });
    return true;
  }


  function startCrepuscoloConstruction(universe, planetIndex) {
    const def = window.UniversumData.CREPUSCOLO;
    const planet = universe.planets[planetIndex];
    if (!planet) throw new Error('Pianeta non trovato.');
    settleRaiderConstruction(planet);
    if (getCrepuscoloState(universe).has) throw new Error('Hai già una Crepuscolo degli Dei nel tuo impero (max 1).');
    if (!isBacinoVuoto(planet, universe)) throw new Error('La Crepuscolo richiede un Bacino Spaziale attualmente libero, senza navi legate.');
    const now = Date.now();
    planet.bacinoSpaziale.everUsed = true;
    if (universe.creativeMode) {
      planet.bacinoSpaziale.crepuscolo = {
        status: 'active', projectKind: 'build', repairKind: null,
        daysPaid: def.buildDays, daysTotal: def.buildDays,
        paid: Object.assign({}, def.totalCost), startedAt: now, nextPaymentAt: 0, completedAt: now
      };
      return { instant: true };
    }
    planet.bacinoSpaziale.crepuscolo = makeCrepuscoloProject('build', def.buildDays, now);
    return { instant: false, crepuscolo: planet.bacinoSpaziale.crepuscolo };
  }


  function assignCrepuscoloWreck(universe, planet, now = Date.now()) {
    const def = window.UniversumData.CREPUSCOLO;
    if (!planet || !isBacinoVuoto(planet, universe) || getCrepuscoloState(universe).has) return false;
    planet.bacinoSpaziale.everUsed = true;
    planet.bacinoSpaziale.crepuscolo = makeCrepuscoloProject('wreck', def.wreckRepairDays, now);
    return true;
  }


  // =========================================================
  // GALATTICA
  // =========================================================
  function findGalatticaAt(universe, coords) {
    return (universe.galattiche || []).find((gal) => gal.coords && gal.coords.g === coords.g && gal.coords.s === coords.s && gal.coords.p === coords.p) || null;
  }


  function getGalatticaCount(universe) {
    let count = (universe.galattiche || []).length;
    for (const pl of universe.planets || []) {
      if (pl.bacinoSpaziale && pl.bacinoSpaziale.galatticaConstruction) count += 1;
    }
    return count;
  }


  function findGalattica(universe, galatticaId) {
    return (universe.galattiche || []).find((gal) => gal.id === galatticaId) || null;
  }


  function startGalatticaConstruction(universe, planetIndex) {
    const Data = window.UniversumData;
    const def = Data.GALATTICA;
    const planet = universe.planets[planetIndex];
    if (!planet) throw new Error('Pianeta non trovato.');
    const req = Data.checkRequirements(def.requirements, planet, universe, false);
    if (!universe.creativeMode && !req.met) throw new Error(`Requisiti mancanti: ${req.missing.join(', ')}`);
    settleRaiderConstruction(planet);
    const bacino = planet.bacinoSpaziale;
    if (!bacino || bacino.status !== 'active') throw new Error('Serve un Bacino Spaziale attivo per costruire una Galattica.');
    if (bacino.raiderConstruction) throw Error('Il Bacino è impegnato nella costruzione dei Razziatori.');
    if (bacino.galatticaConstruction) throw new Error('Costruzione Galattica già in corso in questo Bacino.');
    const invictus = getInvictusCount(planet, universe);
    if (invictus.total > 0 || bacino.crepuscolo) throw new Error('Il Bacino ha navi legate: la Galattica richiede un Bacino senza navi.');
    if (getGalatticaCount(universe) >= def.maxPerEmpire) throw new Error(`Massimo ${def.maxPerEmpire} Galattiche per impero.`);
    const now = Date.now();
    if (universe.creativeMode) {
      bacino.galatticaConstruction = { status: 'done', daysPaid: def.buildDays, paid: Object.assign({}, def.totalCost), startedAt: now, nextPaymentAt: 0 };
      if (window.UniversumEngine?.transformCompletedGalattiche) window.UniversumEngine.transformCompletedGalattiche(universe, null);
      return { instant: true };
    }
    bacino.galatticaConstruction = {
      status: 'building', daysPaid: 0,
      paid: { metal: 0, crystal: 0, deuterium: 0 }, startedAt: now, nextPaymentAt: now + def.dayMs
    };
    return { instant: false, construction: bacino.galatticaConstruction };
  }


  function getGalatticaJumpCost(fromCoords, toCoords) {
    const def = window.UniversumData.GALATTICA;
    const systemDistance = Math.abs((Number(toCoords.s) || 0) - (Number(fromCoords.s) || 0));
    const galaxyDistance = Math.abs((Number(toCoords.g) || 0) - (Number(fromCoords.g) || 0));
    return Math.ceil(systemDistance / def.jumpSystemsStep) * def.jumpDeuteriumPerSystemStep + galaxyDistance * def.jumpGalaxyExtraDeuterium;
  }


  function jumpGalattica(universe, galatticaId, targetCoords) {
    const galattica = findGalattica(universe, galatticaId);
    if (!galattica) throw new Error('Galattica non trovata.');
    const target = { g: Number(targetCoords.g) || 1, s: Number(targetCoords.s) || 1, p: Number(targetCoords.p) || 1 };
    const slot = generateProceduralSlot(universe, target.g, target.s, target.p);
    if (slot.moon || slot.bacinoSpaziale) {
      throw new Error('Salto bloccato: a destinazione è presente una Luna o un Bacino Spaziale.');
    }
    const cost = universe.creativeMode ? 0 : getGalatticaJumpCost(galattica.coords, target);
    if ((Number(galattica.resources.deuterium) || 0) < cost) {
      throw new Error(`Deuterio insufficiente nella stiva della Galattica per il salto (${cost.toLocaleString()} D richiesti).`);
    }

    const originSlot = generateProceduralSlot(universe, galattica.coords.g, galattica.coords.s, galattica.coords.p);
    const remaining = {};
    for (const [shipId, qtyRaw] of Object.entries(galattica.orbitingFleet || {})) {
      const qty = Math.max(0, Math.floor(Number(qtyRaw) || 0));
      if (qty <= 0) continue;
      remaining[shipId] = qty - Math.floor(qty / 2);
    }
    const now = Date.now();
    const survivingHangars = window.UniversumHangars && galattica.orbitingFleet?.mothership
      ? window.UniversumHangars.normalizePlanet({id:galattica.id,fleet:galattica.orbitingFleet,
        mothershipHangars:galattica.mothershipHangars}).slice(0,remaining.mothership || 0) : [];
    galattica.mothershipHangars = originSlot.ownerType === 'bot' ? survivingHangars : [];
    if (originSlot.ownerType === 'bot') {
      galattica.orbitingFleet = remaining;
    } else {
      galattica.orbitingFleet = {};
      const totalRemaining = Object.values(remaining).reduce((acc, q) => acc + q, 0);
      if (totalRemaining > 0 && (universe.planets || []).length > 0) {
        let nearest = null; let nearestDist = Infinity;
        for (const pl of universe.planets) {
          const d = calculateDistance(galattica.coords, pl.coords);
          if (d < nearestDist) { nearestDist = d; nearest = pl; }
        }
        const stats = getFleetSpeedAndFuel(universe, remaining, nearestDist);
        if (!Array.isArray(universe.fleetsInFlight)) universe.fleetsInFlight = [];
        universe.fleetsInFlight.push({
          id: 'flt_galreturn_' + galattica.id + '_' + now, carrierHangars:survivingHangars, mission: 'deploy', status: 'returning',
          originPlanetId: nearest.id, originCoords: Object.assign({}, galattica.coords),
          targetCoords: Object.assign({}, nearest.coords), fleet: Object.assign({}, remaining), ships: Object.assign({}, remaining),
          cargo: { metal: 0, crystal: 0, deuterium: 0 }, departureTime: now,
          arrivalTime: now + Math.max(1, stats.durationSec) * 20 * 1000, returnTime: now + Math.max(1, stats.durationSec) * 20 * 1000,
          galatticaReturn: true
        });
      }
    }

    galattica.resources.deuterium -= cost;
    const oldKey = coordKey(galattica.coords.g, galattica.coords.s, galattica.coords.p);
    const oldCoords = Object.assign({}, galattica.coords);
    galattica.coords = target;
    if (!universe.galaxyDeltas) universe.galaxyDeltas = {};
    universe.galaxyDeltas[oldKey] = Object.assign({}, universe.galaxyDeltas[oldKey], { galatticaId: null });
    const newKey = coordKey(target.g, target.s, target.p);
    universe.galaxyDeltas[newKey] = Object.assign({}, universe.galaxyDeltas[newKey], { galatticaId: galattica.id });

    const originPlanet = (universe.planets || []).find(
      (pl) => pl.coords && pl.coords.g === oldCoords.g && pl.coords.s === oldCoords.s && pl.coords.p === oldCoords.p
    );
    if (originPlanet && originPlanet.galatticaOrigin) {
      const galStillThere = findGalatticaAt(universe, originPlanet.coords);
      if (!galStillThere) {
        originPlanet.galatticaOrigin = false;
      }
    }

    return { cost, coords: Object.assign({}, target) };
  }


  function upgradeGalatticaStructure(universe, galatticaId, structureId) {
    const Engine = window.UniversumEngine;
    const galattica = findGalattica(universe, galatticaId);
    if (!galattica) throw new Error('Galattica non trovata.');
    const def = window.UniversumData.GALATTICA_STRUCTURES[structureId];
    if (!def) throw new Error('Struttura Galattica sconosciuta.');
    const curLv = Number(galattica.structures[structureId] || 0);
    const cost = Engine.getGalatticaStructureCost(structureId, curLv + 1);
    if (!universe.creativeMode) {
      if (structureId === 'generatoreMetallo' || structureId === 'generatoreCristallo' || structureId === 'sintetizzatoreDeuterio') {
        const projected = Object.assign({}, galattica, { structures: Object.assign({}, galattica.structures, { [structureId]: curLv + 1 }) });
        if (Engine.getGalatticaProduction(projected, universe).energyBalance < 0) {
          throw new Error('Energia insufficiente: potenzia prima il Reattore a Fusione.');
        }
      }
      if (galattica.resources.metal < cost.metal || galattica.resources.crystal < cost.crystal || galattica.resources.deuterium < cost.deuterium) {
        throw new Error('Risorse insufficienti nella stiva della Galattica.');
      }
      galattica.resources.metal -= cost.metal;
      galattica.resources.crystal -= cost.crystal;
      galattica.resources.deuterium -= cost.deuterium;
    }
    galattica.structures[structureId] = curLv + 1;
    return { level: curLv + 1, cost };
  }


  function buildGalatticaDefense(universe, galatticaId, defenseId, count = 1) {
    const Data = window.UniversumData;
    const galattica = findGalattica(universe, galatticaId);
    if (!galattica) throw new Error('Galattica non trovata.');
    const unit = Data.DEFENSES[defenseId];
    if (!unit) throw new Error('Difesa sconosciuta.');
    const qty = Math.max(1, Math.floor(Number(count) || 1));
    const mult = Data.GALATTICA.defenseCostMultiplier;
    const cost = { metal: unit.cost.metal * mult * qty, crystal: unit.cost.crystal * mult * qty, deuterium: unit.cost.deuterium * mult * qty };
    if (!universe.creativeMode) {
      if (galattica.resources.metal < cost.metal || galattica.resources.crystal < cost.crystal || galattica.resources.deuterium < cost.deuterium) {
        throw new Error('Risorse insufficienti nella stiva della Galattica per le difese (prezzo doppio).');
      }
      galattica.resources.metal -= cost.metal;
      galattica.resources.crystal -= cost.crystal;
      galattica.resources.deuterium -= cost.deuterium;
    }
    galattica.defenses[defenseId] = (galattica.defenses[defenseId] || 0) + qty;
    return { count: galattica.defenses[defenseId], cost };
  }


  function buildGalatticaShip(universe, galatticaId, shipId, count = 1) {
    const Data = window.UniversumData;
    const galattica = findGalattica(universe, galatticaId);
    if (!galattica) throw new Error('Galattica non trovata.');
    const unit = Data.SHIPS[shipId];
    if (!unit || unit.normalShipyardOnly || unit.specialConstruction === 'bacino') throw new Error('Nave non costruibile nel Cantiere Spaziale della Galattica.');
    const qty = Math.max(1, Math.floor(Number(count) || 1));
    const cost = { metal: unit.cost.metal * qty, crystal: unit.cost.crystal * qty, deuterium: unit.cost.deuterium * qty };
    if (!universe.creativeMode) {
      if (galattica.resources.metal < cost.metal || galattica.resources.crystal < cost.crystal || galattica.resources.deuterium < cost.deuterium) {
        throw new Error('Risorse insufficienti nella stiva della Galattica.');
      }
      galattica.resources.metal -= cost.metal;
      galattica.resources.crystal -= cost.crystal;
      galattica.resources.deuterium -= cost.deuterium;
    }
    galattica.orbitingFleet[shipId] = (galattica.orbitingFleet[shipId] || 0) + qty;
    return { count: galattica.orbitingFleet[shipId], cost };
  }


  function cancelBacinoConstruction(planet) {
    if (!planet || !planet.bacinoSpaziale || planet.bacinoSpaziale.status === 'active') return false;
    planet.bacinoSpaziale = null;
    return true;
  }


  function destroyBacinoAndFormMoon(universe, planet) {
    if (!planet || !planet.bacinoSpaziale || planet.bacinoSpaziale.status !== 'active') return false;
    const dockedInvictus = Number(planet.bacinoSpaziale.invictusActive) || 0;
    if (dockedInvictus > 0) addInvictusDebris(universe, planet.coords, dockedInvictus);
    const cp = planet.bacinoSpaziale.crepuscolo;
    if (cp) {
      if (cp.status === 'repairing') {
        addMessage(universe, 'combat', `Crepuscolo Distrutta [${planet.coords.g}:${planet.coords.s}:${planet.coords.p}]`,
          'La Crepuscolo degli Dei è stata distrutta definitivamente mentre era in riparazione nel Bacino.');
      }
      if (cp.status === 'active') {
        const inFlight = (universe.fleetsInFlight || []).some((f) => f.originPlanetId === planet.id && Number((f.fleet || f.ships || {}).crepuscolo || 0) > 0);
        if (!inFlight) {
          const home = (universe.planets || [])[0];
          if (home) {
            const dist = calculateDistance(planet.coords, home.coords);
            const stats = getFleetSpeedAndFuel(universe, { crepuscolo: 1 }, dist);
            universe.crepuscoloLimbo = {
              status: 'travelling', homePlanetId: home.id,
              arrivalAt: Date.now() + Math.max(1, stats.durationSec) * 100 * 1000
            };
          }
        }
      }
    }
    planet.bacinoSpaziale = null;
    planet.moon = makeMoon('Luna');
    const key = coordKey(planet.coords.g, planet.coords.s, planet.coords.p);
    if (!universe.galaxyDeltas) universe.galaxyDeltas = {};
    universe.galaxyDeltas[key] = Object.assign({}, universe.galaxyDeltas[key], {
      hasBacino: false, hasMoon: true, moonName: 'Luna'
    });
    return true;
  }


  const jumpGateFuel = 10000;
  const gateExcludedShips = new Set(['solarSatellite','invictus','crepuscolo','raider']);

  function getJumpGateCooldownSeconds(universe) {
    // Velocità base delle flotte. Il turbo di produzione non cambia il Portale.
    return Math.max(1,Math.floor(3600/Math.max(1,Number(universe.speed) || 1)));
  }

  function planJumpGate(universe, fromP, toP, fleetSelection = fromP?.fleet, now = Date.now()) {
    if (!fromP || !toP || fromP.id === toP.id || coordKey(fromP.coords.g,fromP.coords.s,fromP.coords.p) ===
        coordKey(toP.coords.g,toP.coords.s,toP.coords.p)) throw Error('Seleziona due pianeti diversi dotati di Luna.');
    if (!fromP.moon || !toP.moon) throw Error('Entrambi i pianeti devono possedere una Luna.');
    for (const [label,p] of [['Origine',fromP],['Destinazione',toP]]) {
      if (universe.creativeMode) continue;
      if (!(p.moon.buildings?.jumpGate >= 1)) throw Error(`${label}: Portale Iperspaziale non operativo.`);
      const until=Number(p.moon.jumpGateCooldownUntil ?? 0);
      if (!Number.isFinite(until) || until<0) throw Error(`${label}: ricarica del Portale non valida.`);
      if (until>now) throw Error(`${label}: Portale in ricarica per altri ${Math.ceil((until-now)/1000)} secondi.`);
    }

    const selected = Object.entries(fleetSelection || {}).filter(([id,n])=>!gateExcludedShips.has(id) && Number(n)!==0);
    if (!selected.length) throw Error('Seleziona almeno una nave da teletrasportare.');
    const specs=window.UniversumData.SHIPS;
    for (const [id,raw] of selected) {
      const n=Number(raw), from=Number(fromP.fleet?.[id] ?? 0), to=Number(toP.fleet?.[id] ?? 0);
      if (!Object.hasOwn(specs,id) || ![n,from,to,to+n].every(Number.isSafeInteger) || n<=0 || to<0 || from<n)
        throw Error('Navi insufficienti o quantità non valida per il salto.');
    }

    const stage = p=>JSON.parse(JSON.stringify(p));
    const origin=stage(fromP), destination=stage(toP);
    destination.fleet ||= {};
    const H=window.UniversumHangars, services=window.UniversumServices;
    const mother=Number(fleetSelection.mothership || 0);
    if (mother>0) {
      const manifest=p=>{
        const count=Number(p.fleet?.mothership || 0), list=p.mothershipHangars || [];
        if (count===0 && list.length===0) return [];
        return H.verifyManifest(list,count);
      };
      const a=manifest(origin), b=manifest(destination);
      const ids=new Set(a.map(h=>h.id));
      if (b.some(h=>ids.has(h.id))) throw Error('Identità Nave Madre duplicata: salto annullato.');
      const travelling=a.slice(0,mother);
      origin.mothershipHangars=a.slice(mother);
      destination.mothershipHangars=b.concat(travelling);
    }

    const specialist=selected.some(([id])=>services?.ids.includes(id));
    if (specialist) {
      services.settlePlanet(universe,origin,now);
      services.settlePlanet(universe,destination,now);
    }
    const fuel=Number(origin.resources?.deuterium);
    if (!universe.creativeMode && (!Number.isFinite(fuel) || fuel<jumpGateFuel))
      throw Error('Servono 10.000 Deuterio per alimentare il Portale Iperspaziale.');
    let movedCount=0;
    for (const [id,raw] of selected) {
      const n=Number(raw);
      origin.fleet[id]-=n;
      destination.fleet[id]=Number(destination.fleet[id] || 0)+n;
      movedCount+=n;
    }
    if (!Number.isSafeInteger(movedCount)) throw Error('Dimensione della flotta non rappresentabile.');
    if (!universe.creativeMode) {
      origin.resources.deuterium-=jumpGateFuel;
      const until=now+getJumpGateCooldownSeconds(universe)*1000;
      origin.moon.jumpGateCooldownUntil=until;
      destination.moon.jumpGateCooldownUntil=until;
    }
    if (specialist) {
      services.settlePlanet(universe,origin,now);
      services.settlePlanet(universe,destination,now);
    }
    return {origin,destination,movedCount};
  }

  function applyJumpGatePlanet(planet, staged) {
    planet.fleet=staged.fleet;
    planet.resources=staged.resources;
    if (staged.mothershipHangars) planet.mothershipHangars=staged.mothershipHangars;
    if (staged.services) planet.services=staged.services;
    if (staged.moon.jumpGateCooldownUntil!==undefined)
      planet.moon.jumpGateCooldownUntil=staged.moon.jumpGateCooldownUntil;
  }

  function useJumpGate(universe, fromPlanetIndex, toPlanetIndex, fleetSelection) {
    const fromP=universe.planets[fromPlanetIndex], toP=universe.planets[toPlanetIndex];
    const {origin,destination,movedCount}=planJumpGate(universe,fromP,toP,fleetSelection);
    applyJumpGatePlanet(fromP,origin);
    applyJumpGatePlanet(toP,destination);
    return {movedCount};
  }


  const phalanxFuel = 5000;

  function planPhalanxScan(universe, origin, galaxy, system, incoming, viewer, now = Date.now()) {
    if (!origin?.moon) throw Error('Il pianeta selezionato non ha una Luna.');
    const g=Number(galaxy), s=Number(system);
    if (!Number.isSafeInteger(g) || !Number.isSafeInteger(s) || g<1 || s<1 ||
        g>Number(universe.galaxies || 3) || s>Number(universe.systemsPerGalaxy || 250)) throw Error('Coordinate di scansione non valide.');
    const level=Number(origin.moon.buildings?.sensorPhalanx || 0);
    if (!universe.creativeMode && (!Number.isSafeInteger(level) || level<1))
      throw Error('Costruisci prima la Falange dei Sensori sulla Luna.');
    if (g!==origin.coords.g) throw Error('La Falange dei Sensori opera solo nella stessa galassia.');
    const range=universe.creativeMode ? 999 : 2*level;
    if (Math.abs(s-origin.coords.s)>range) throw Error(`Fuori portata: ±${range} sistemi.`);
    const cost=universe.creativeMode ? 0 : phalanxFuel;
    const available=Number(origin.resources?.deuterium);
    if (cost && (!Number.isFinite(available) || available<cost))
      throw Error('Servono 5.000 Deuterio per alimentare la scansione della Falange.');
    const ownTargets=new Set(universe.planets.filter(p=>p.coords?.g===g && p.coords.s===s).map(p=>p.coords.p));
    const movements=[];
    for(const flight of incoming){
      const target=flight.targetCoords, at=Number(flight.arrivalTime);
      if (flight.resolved || (flight.status && flight.status!=='outbound') ||
          (viewer && (flight.defenderUid!==viewer || flight.attackerUid===viewer)) ||
          target?.g!==g || target.s!==s || !ownTargets.has(target.p) || !Number.isSafeInteger(at) || at<=now) continue;
      movements.push({attackerName:String(flight.attackerName || 'Flotta in arrivo'),
        targetCoords:{g,s,p:target.p},arrivalTime:at});
    }
    movements.sort((a,b)=>a.arrivalTime-b.arrivalTime);
    return {system:{galaxy:g,system:s},movements,cost};
  }

  function scanWithPhalanx(universe, moonPlanetIndex, targetGalaxy, targetSystem) {
    const origin=universe.planets[moonPlanetIndex];
    const scan=planPhalanxScan(universe,origin,targetGalaxy,targetSystem,universe.incomingAttacks || []);
    if (scan.cost) origin.resources.deuterium-=scan.cost;
    return scan;
  }

  Object.assign(G, { getMoonCreationCost, makeMoon, createMoon, startBacinoSpaziale, startRaiderConstruction, settleRaiderConstruction, isRaiderDockBusy, getInvictusCount, getInvictusJumpCost, addInvictusDebris, startInvictusConstruction, isBacinoVuoto, getCrepuscoloState, makeCrepuscoloProject, beginCrepuscoloBattleRepair, startCrepuscoloConstruction, assignCrepuscoloWreck, findGalatticaAt, getGalatticaCount, findGalattica, startGalatticaConstruction, getGalatticaJumpCost, jumpGalattica, upgradeGalatticaStructure, buildGalatticaDefense, buildGalatticaShip, cancelBacinoConstruction, destroyBacinoAndFormMoon, useJumpGate, getJumpGateCooldownSeconds, planJumpGate, applyJumpGatePlanet, planPhalanxScan, scanWithPhalanx });

})();
