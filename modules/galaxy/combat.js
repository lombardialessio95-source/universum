/** UNIVERSUM / modules/galaxy/combat.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';
  const G = window.__UniversumGalaxyModules;
  // Bridge lazy per le funzioni definite negli altri moduli.
  const generateProceduralSlot = (...args) => G.generateProceduralSlot(...args);



  // =========================================================
  // 3. MOTORE DI BATTAGLIA A 6 ROUND
  // =========================================================
  function expandUnitPool(unitMap, tech, isDefenseMap = false, tags = {}, shipSpecs = {}) {
    const Data = window.UniversumData;
    const pool = [];
    const wMult = 1 + (Number(tech?.weaponsTech || 0) * 0.1);
    const sMult = 1 + (Number(tech?.shieldingTech || 0) * 0.1);
    const aMult = 1 + (Number(tech?.armourTech || 0) * 0.1);

    for (const [id, countRaw] of Object.entries(unitMap || {})) {
      const count = Math.max(0, Math.floor(Number(countRaw) || 0));
      if (count <= 0) continue;
      const spec = isDefenseMap ? Data.DEFENSES[id] : (shipSpecs[id] || Data.SHIPS[id] || Data.DEFENSES[id]);
      if (!spec) continue;

      const maxHull = Math.floor(spec.hull * aMult);
      const maxShield = Math.floor(spec.shield * sMult);
      const attack = Math.floor(spec.attack * wMult);

      for (let i = 0; i < count; i++) {
        pool.push({
          carrierTag: tags?.[id]?.[i] || null,
          id,
          isDefense: Boolean(Data.DEFENSES[id]),
          maxHull,
          hull: maxHull,
          maxShield,
          shield: maxShield,
          attack,
          rapidFire: spec.rapidFire || {},
          cost: spec.cost
        });
      }
    }
    return pool;
  }


  function summarizePool(pool) {
    const counts = {};
    for (const u of pool) {
      if (u.hull > 0) {
        counts[u.id] = (counts[u.id] || 0) + 1;
      }
    }
    return counts;
  }


  // F-SPY: unico calcolo della politica storica UNIVERSUM. La formula
  // esatta OGame non è documentata: non spacciare questa probabilità per
  // controspionaggio OGame, né la perdita storica per esito di battaglia.
  function evaluateEspionage(probes, myEsp, defEsp, defProbes, random = Math.random) {
    const diff = (myEsp-defEsp)+Math.floor(Math.sqrt(probes));
    const catchChance = probes>0 ? Math.min(0.85,Math.max(0.02,(defProbes/(Math.max(1,probes)*8))*0.25-diff*0.03)) : 0;
    const intercepted = probes>0 && random()<catchChance;
    const probesLost = intercepted ? Math.min(probes,Math.ceil(probes*0.5)) : 0;
    return {diff,catchChance,intercepted,probesLost};
  }

  // ESP01. Snapshot before interception. Never serialize the entire planet.
  function spySnapshot(probes, own, other, planet, research) {
    if (!Number.isSafeInteger(probes) || probes<1 || !planet) return null;
    const d=other-own;
    const score=probes-d*Math.abs(d);
    const data=window.UniversumData;
    // Only the scanned planet's own local research may supplement imperial levels.
    if (score>=7 && planet.localResearches) {
      const local=Object.entries(planet.localResearches).filter(([id,n]) =>
        data.RESEARCHES[id]?.scope==='planetary' && Number.isSafeInteger(n) && n>=0);
      if (local.length) research={...research,...Object.fromEntries(local)};
    }
    function known(threshold, map, catalog) {
      if (!(score>=threshold) || !map) return null;
      return Object.fromEntries(Object.entries(map).filter(([id,n]) =>
        Object.hasOwn(catalog,id) && Number.isSafeInteger(n) && n>=0));
    }
    return {
      resources:Object.fromEntries(['metal','crystal','deuterium'].filter(k=>Number.isFinite(planet.resources?.[k])).map(k=>[k,planet.resources[k]])),
      fleet:known(2,planet.fleet,data.SHIPS), defenses:known(3,planet.defenses,data.DEFENSES),
      buildings:known(5,planet.buildings,data.BUILDINGS), tech:known(7,research,data.RESEARCHES)
    };
  }

  function spySummary(report) {
    const data=window.UniversumData;
    const lines=['Risorse: '+['metal','crystal','deuterium'].map((k,i)=>
      (Number.isFinite(report.resources?.[k]) ? Math.floor(report.resources[k]) : '?')+' '+['M','C','D'][i]).join(', ')+'.'];
    for (const [label,key,catalog,unknown] of [
      ['Flotta','fleet',data.SHIPS,'non rilevata'],['Difese','defenses',data.DEFENSES,'non rilevate'],
      ['Edifici','buildings',data.BUILDINGS,'non rilevati'],['Ricerche','tech',data.RESEARCHES,'non rilevate']
    ]) {
      const map=report[key];
      const values=Object.entries(map || {}).filter(([id,n])=>Object.hasOwn(catalog,id) && Number.isSafeInteger(n) && n>=0)
        .map(([id,n])=>catalog[id].name+' × '+n);
      const empty=map && !Object.keys(map).length && (key==='fleet'||key==='defenses');
      lines.push(label+': '+(values.join(', ') || (empty?'nessuna unità':unknown))+'.');
    }
    return lines.join('\n');
  }

  function spyInterceptionChance(probes, attackerLevel, defenderLevel, fleet) {
    if (!Number.isSafeInteger(probes) || probes<=0) return 0;
    let ships = 0;
    const catalog=window.UniversumData.SHIPS;
    for (const [id,quantity] of Object.entries(fleet || {})) {
      if (Object.hasOwn(catalog,id) && Number.isSafeInteger(quantity) && quantity>0) ships+=quantity;
    }
    if (!ships) return 0;
    const level = n=>Number.isSafeInteger(n) && n>=0 ? n : 0;
    const logOdds = Math.log(probes)+Math.log(ships)-Math.log(400)
      +(level(defenderLevel)-level(attackerLevel))*Math.LN2/2;
    return .85/(1+Math.exp(-logOdds));
  }

  function spyBattleRandom(seed) {
    return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  }

  function mergeSpyDebris(previous, added) {
    const result={...previous};
    for (const key of ['metal','crystal']) {
      const current=Number(previous?.[key] ?? 0), delta=added[key];
      if (!Number.isFinite(current) || current<0 || !Number.isSafeInteger(delta) ||
          delta<0 || current>Number.MAX_SAFE_INTEGER-delta) throw Error('Detriti di spionaggio non rappresentabili.');
      result[key]=current+delta;
    }
    return result;
  }

  function resolveSpyInterception(fleet, tech, defender, attackerHangars = [], defenderHangars = [], random = Math.random, options = {}) {
    const H=window.UniversumHangars, Data=window.UniversumData;
    // Un ID sconosciuto legacy non combatte e non può sparire dal manifesto.
    const retainUnknown = (source,catalog) => Object.fromEntries(Object.entries(source || {})
      .filter(([id])=>!Object.hasOwn(catalog,id)));
    const manifest = (items,ships) => ships?.mothership ? H.verifyManifest(items,ships.mothership) : [];
    const attacking = manifest(attackerHangars,fleet);
    const defending = manifest(defenderHangars,defender.fleet);
    const combat=G.resolveCombat(fleet,tech,{
      fleet:defender.fleet,defenses:defender.defenses,tech:defender.tech
    },{
      random,spyInterception:true,raiderInterception:options.raiderInterception===true,
      ...(attacking.length ? {attackerTags:{mothership:attacking.map(h=>h.id)}} : {}),
      ...(defending.length ? {defenderTags:{mothership:defending.map(h=>h.id)}} : {})
    });
    const survive = (items,tags,expected) => {
      const ids=new Set(tags?.mothership || []);
      const kept=items.filter(h=>ids.has(h.id));
      if (kept.length!==(expected || 0) || kept.length!==ids.size)
        throw Error('Superstiti degli hangar di spionaggio incoerenti.');
      return kept;
    };
    return {...combat,
      attackerSurvivors:{...combat.attackerSurvivors,...retainUnknown(fleet,Data.SHIPS)},
      defenderFleetSurvivors:{...combat.defenderFleetSurvivors,...retainUnknown(defender.fleet,Data.SHIPS)},
      repairedDefenses:{...combat.repairedDefenses,...retainUnknown(defender.defenses,Data.DEFENSES)},
      attackerHangars:survive(attacking,combat.attackerTagsAlive,combat.attackerSurvivors.mothership),
      defenderHangars:survive(defending,combat.defenderTagsAlive,combat.defenderFleetSurvivors.mothership)};
  }

  // Ogni difesa distrutta ha una probabilità indipendente di riparazione.
  // Le trappole consumate non arrivano qui. Il numero di perdite in battaglia
  // resta distinto dal numero di difese disponibili dopo la riparazione.
  function repairDestroyedDefenses(lost, random = Math.random) {
    const count = Math.floor(lost);
    if (!Number.isSafeInteger(count) || count < 0) throw Error('Perdite difensive non rappresentabili.');
    let recovered = 0;
    for (let i = 0; i < count; i++) if (random() < 0.7) recovered++;
    return recovered;
  }

  // Mantiene la ripartizione esistente 60% M, poi C; il posto rimasto
  // dopo il cristallo torna disponibile per il metallo residuo.
  // Calcolo puro, condiviso dai due resolver: nessun prelievo prima del commit.
  function collectDebris(ships, cargo, debris) {
    const Data = window.UniversumData;
    const amount = value => {
      const n = Number(value ?? 0);
      if (!Number.isFinite(n) || n < 0 || n > Number.MAX_SAFE_INTEGER)
        throw Error('Quantità di riciclaggio non rappresentabile.');
      return n;
    };
    let capacity = 0;
    for (const [id, qty] of Object.entries(ships || {})) {
      capacity += (Data.SHIPS[id]?.cargo || 0) * Math.floor(amount(qty));
    }
    const loaded = amount(cargo?.metal) + amount(cargo?.crystal) + amount(cargo?.deuterium);
    if (!Number.isSafeInteger(capacity) || loaded > Number.MAX_SAFE_INTEGER)
      throw Error('Capacità di riciclaggio non rappresentabile.');
    const free = Math.max(0, Math.floor(capacity - loaded));
    const metal = amount(debris?.metal), crystal = amount(debris?.crystal);
    // La divisione intera evita errori floating point nel 60% a grande scala.
    const quota = Math.floor(free / 5) * 3 + Math.floor((free % 5) * 3 / 5);
    let takeM = Math.min(Math.floor(metal), quota);
    const takeC = Math.min(Math.floor(crystal), free - takeM);
    takeM += Math.min(Math.floor(metal) - takeM, free - takeM - takeC);
    return {collected:{metal:takeM,crystal:takeC},
      remaining:{metal:metal-takeM,crystal:crystal-takeC}};
  }

  // COM01. Only new ordinary attack orders opt in. Other missions retain
  // the old engine, including the full structural integrity used in traps.
  const standard=new Set(['smallCargo','largeCargo','lightFighter','heavyFighter','cruiser',
    'battleship','bomber','battlecruiser','colonyShip','recycler','espionageProbe','solarSatellite','deathStar']);
  function prepareOrdinary(pool,tech) {
    for (const u of pool) {
      if (!u.isDefense && !standard.has(u.id)) continue;
      const spec=(u.isDefense ? window.UniversumData.DEFENSES : window.UniversumData.SHIPS)[u.id];
      // Reduce the surviving hull in the same proportion after any trap damage.
      const integrity=u.hull/u.maxHull;
      u.maxHull=Math.floor(spec.hull*(10+Number(tech?.armourTech || 0))/100);
      u.hull=Math.max(1,Math.ceil(u.maxHull*integrity));
      u.maxShield=spec.shield*(10+Number(tech?.shieldingTech || 0))/10;
      u.attack=spec.attack*(10+Number(tech?.weaponsTech || 0))/10;
    }
  }

  function ordinaryVolley(shooters,targets,invictus,random) {
    // Membership remains fixed for the whole round, including destroyed shooters.
    let alive=targets.length;
    for (const shooter of shooters) {
      const power=shooter.attack;
      if (!power) continue;
      let rf, previous, repeated=0;
      do {
        // Fail explicitly on a stuck injected RNG. Never truncate a valid chain.
        const draw=random();
        repeated=draw===previous ? repeated+1 : 0;
        if (repeated>4096) throw Error('Generatore di bersagli bloccato.');
        previous=draw;
        const t=targets[Math.floor(draw*targets.length)];
        rf=shooter.rapidFire[t.id] || 1;
        if (t.hull<=0 || (t.id==='crepuscolo' && invictus<4)) continue;
        if (t.shield>0 && power*100<=t.maxShield) continue;
        if (power>=t.shield) {
          t.hull-=power-t.shield;
          t.shield=0;
        } else {
          // Whole percentage points of the round's original shield.
          const steps=Math.floor(power*100/t.maxShield+1e-10);
          t.shield=Math.max(0,Math.round((t.shield-steps*t.maxShield/100)*1e9)/1e9);
        }
        if (t.hull>0 && t.hull<t.maxHull*.7 && random()<1-t.hull/t.maxHull) t.hull=0;
        if (t.hull<=0 && --alive===0) return;
      } while (rf>1 && random()>=1/rf);
    }
  }

  function ordinaryLoot(loot,free,m,c,d) {
    loot.metal=Math.min(m,Math.floor(free/3)); free-=loot.metal;
    loot.crystal=Math.min(c,Math.floor(free/2)); free-=loot.crystal;
    loot.deuterium=Math.min(d,free); free-=loot.deuterium;
    const extra=Math.min(m-loot.metal,Math.ceil(free/2));
    loot.metal+=extra;
    loot.crystal+=Math.min(c-loot.crystal,free-extra);
  }

  function resolveCombat(attackerFleet, attackerTech, defenderData, options = {}) {
    const Data = window.UniversumData;
    const random = options.random || Math.random;
    let attackers = expandUnitPool(attackerFleet, attackerTech, false, options.attackerTags || {}, options.shipSpecs);
    const defFleetUnits = expandUnitPool(defenderData.fleet || {}, defenderData.tech || {}, false, options.defenderTags || {}, options.shipSpecs);

    const defClean = Object.assign({}, defenderData.defenses || {});
    const trapCount = Math.max(0, Math.floor(Number(defClean.spaceTrap || 0)));
    delete defClean.spaceTrap;
    // Le scorte del silo non sono bersagli né unità combattenti.
    const silo = {};
    for (const id of ['antiBallisticMissile','interplanetaryMissile']) {
      if (defClean[id]>0) silo[id]=defClean[id];
      delete defClean[id];
    }

    const defDefenseUnits = expandUnitPool(defClean, defenderData.tech || {}, true);
    let defenders = defFleetUnits.concat(defDefenseUnits);

    const log = [];
    const attackerInvictusCount = Math.max(0, Math.floor(Number(attackerFleet?.invictus || 0)));
    const defenderInvictusCount = Math.max(0, Math.floor(Number(defenderData.fleet?.invictus || 0)));

    if (trapCount > 0 && attackers.length > 0) {
      const trapSpec = Data.DEFENSES.spaceTrap;
      const wMult = 1 + (Number(defenderData.tech?.weaponsTech || 0) * 0.1);
      const totalTrapDamage = Math.floor(trapCount * trapSpec.attack * wMult);
      let remainingDmg = totalTrapDamage;
      let destroyedByTraps = 0;

      for (let i = 0; i < attackers.length && remainingDmg > 0; i++) {
        const target = attackers[i];
        if (target.hull <= 0) continue;
        const dmg = Math.min(target.hull, remainingDmg);
        target.hull -= dmg;
        remainingDmg -= dmg;
        if (target.hull <= 0) destroyedByTraps++;
      }
      attackers = attackers.filter((u) => u.hull > 0);
      log.push(`💥 ${trapCount} Trappole Spaziali detonate prima del contatto: ${totalTrapDamage.toLocaleString()} danni inflitti (${destroyedByTraps} navi attaccanti distrutte).`);
    }

    const ordinary=options.ordinaryAttack===true && !options.spyInterception && !options.maxRounds;
    if (ordinary) {
      prepareOrdinary(attackers,attackerTech);
      prepareOrdinary(defenders,defenderData.tech);
    }
    let roundsPlayed = 0;
    const maxRounds = options.maxRounds === 3 ? 3 : 6;
    for (let round = 1; round <= maxRounds; round++) {
      if (attackers.length === 0 || defenders.length === 0) break;
      roundsPlayed = round;

      for (const u of attackers) u.shield = u.maxShield;
      for (const u of defenders) u.shield = u.maxShield;

      if (ordinary) {
        ordinaryVolley(attackers,defenders,attackerInvictusCount,random);
        ordinaryVolley(defenders,attackers,defenderInvictusCount,random);
        attackers=attackers.filter(u=>u.hull>0);
        defenders=defenders.filter(u=>u.hull>0);
        continue;
      }
      for (let i = 0; i < attackers.length; i++) {
        const shooter = attackers[i];
        if (shooter.attack <= 0) continue;
        let keepFiring = true;
        let safetyShots = 0;

        while (keepFiring && safetyShots < 40) {
          keepFiring = false;
          safetyShots++;
          const targetIdx = Math.floor(random() * defenders.length);
          const target = defenders[targetIdx];
          if (!target || target.hull <= 0) continue;

          const crepuscoloBlocked = target.id === 'crepuscolo' && attackerInvictusCount < 4;
          if (!crepuscoloBlocked) {
            if (target.shield > 0 && shooter.attack < target.shield * 0.01) {
            } else if (shooter.attack <= target.shield) {
              target.shield -= shooter.attack;
            } else {
              const hullDmg = shooter.attack - target.shield;
              target.shield = 0;
              target.hull -= hullDmg;
            }

            if (target.hull > 0 && target.hull < target.maxHull * 0.7) {
              const explodeProb = 1 - (target.hull / target.maxHull);
              if (random() < explodeProb) {
                target.hull = 0;
              }
            }
          }

          const rf = shooter.rapidFire[target.id];
          if (rf && rf > 1) {
            if (random() < (rf - 1) / rf) {
              keepFiring = true;
            }
          }
        }
      }

      for (let i = 0; i < defenders.length; i++) {
        const shooter = defenders[i];
        if (shooter.attack <= 0) continue;
        let keepFiring = true;
        let safetyShots = 0;

        while (keepFiring && safetyShots < 40) {
          keepFiring = false;
          safetyShots++;
          const targetIdx = Math.floor(random() * attackers.length);
          const target = attackers[targetIdx];
          if (!target || target.hull <= 0) continue;

          const crepuscoloBlocked = target.id === 'crepuscolo' && defenderInvictusCount < 4;
          if (!crepuscoloBlocked) {
            if (target.shield > 0 && shooter.attack < target.shield * 0.01) {
            } else if (shooter.attack <= target.shield) {
              target.shield -= shooter.attack;
            } else {
              const hullDmg = shooter.attack - target.shield;
              target.shield = 0;
              target.hull -= hullDmg;
            }

            if (target.hull > 0 && target.hull < target.maxHull * 0.7) {
              const explodeProb = 1 - (target.hull / target.maxHull);
              if (random() < explodeProb) {
                target.hull = 0;
              }
            }
          }

          // Nella sola intercettazione Razzia, lo scafo leggero è vulnerabile
          // al fuoco rapido antisonda senza cambiare classi o detriti.
          const rapidFireId=options.raiderInterception && target.id==='raider' ? 'espionageProbe' : target.id;
          const rf = shooter.rapidFire[rapidFireId];
          if (rf && rf > 1) {
            if (random() < (rf - 1) / rf) {
              keepFiring = true;
            }
          }
        }
      }

      attackers = attackers.filter((u) => u.hull > 0);
      defenders = defenders.filter((u) => u.hull > 0);
    }

    const attackerSurvivors = summarizePool(attackers);
    const defenderAllSurvivors = summarizePool(defenders);

    const attackerCrepUnit = attackers.find((unit) => unit.id === 'crepuscolo');
    const defenderCrepUnit = defenders.find((unit) => unit.id === 'crepuscolo');
    let attackerCrepuscoloDamaged = !!attackerCrepUnit && attackerCrepUnit.hull < attackerCrepUnit.maxHull;
    let defenderCrepuscoloDamaged = !!defenderCrepUnit && defenderCrepUnit.hull < defenderCrepUnit.maxHull;
    if (Number(attackerFleet?.crepuscolo || 0) > 0 && !attackerSurvivors.crepuscolo) {
      attackerSurvivors.crepuscolo = Math.floor(Number(attackerFleet.crepuscolo));
      attackerCrepuscoloDamaged = true;
    }
    if (Number(defenderData.fleet?.crepuscolo || 0) > 0 && !defenderAllSurvivors.crepuscolo) {
      defenderAllSurvivors.crepuscolo = Math.floor(Number(defenderData.fleet.crepuscolo));
      defenderCrepuscoloDamaged = true;
    }

    const defenderFleetSurvivors = {};
    const defenderDefenseSurvivors = {};
    for (const [id, cnt] of Object.entries(defenderAllSurvivors)) {
      if (Data.DEFENSES[id]) defenderDefenseSurvivors[id] = cnt;
      else defenderFleetSurvivors[id] = cnt;
    }

    let debrisMetal = 0;
    let debrisCrystal = 0;
    const attackerLosses = {};
    const defenderLosses = {};

    for (const [id, initCnt] of Object.entries(attackerFleet || {})) {
      const surv = attackerSurvivors[id] || 0;
      const lost = Math.max(0, initCnt - surv);
      if (lost > 0) {
        attackerLosses[id] = lost;
        const spec = Data.SHIPS[id];
        if (spec) {
          debrisMetal += Math.floor(spec.cost.metal * lost * 0.3);
          debrisCrystal += Math.floor(spec.cost.crystal * lost * 0.3);
        }
      }
    }

    for (const [id, initCnt] of Object.entries(defenderData.fleet || {})) {
      const surv = defenderFleetSurvivors[id] || 0;
      const lost = Math.max(0, initCnt - surv);
      if (lost > 0) {
        defenderLosses[id] = lost;
        const spec = Data.SHIPS[id];
        if (spec) {
          debrisMetal += Math.floor(spec.cost.metal * lost * 0.3);
          debrisCrystal += Math.floor(spec.cost.crystal * lost * 0.3);
        }
      }
    }

    let result = 'draw';
    if (attackers.length > 0 && defenders.length === 0) result = 'attacker_win';
    else if (attackers.length === 0 && defenders.length > 0) result = 'defender_win';

    const loot = { metal: 0, crystal: 0, deuterium: 0 };
    if (result === 'attacker_win' && !options.spyInterception) {
      const bunkerLv = Math.max(0, Math.min(9, Number(defenderData.buildings?.hiddenBunker) || 0));
      const unprotectedRatio = (100 - bunkerLv * 2) / 100;
      const maxLootM = Math.floor((defenderData.resources?.metal || 0) * 0.5);
      const maxLootC = Math.floor((defenderData.resources?.crystal || 0) * 0.5);
      const maxLootD = Math.floor((defenderData.resources?.deuterium || 0) * unprotectedRatio * 0.5);

      let totalCargoCap = 0;
      for (const [id, cnt] of Object.entries(attackerSurvivors)) {
        const spec = Data.SHIPS[id];
        if (spec) totalCargoCap += (spec.cargo || 0) * cnt;
      }

      const desiredTotal = maxLootM + maxLootC + maxLootD;
      if (ordinary) {
        const loaded=['metal','crystal','deuterium'].reduce((sum,k)=>sum+Math.max(0,Number(options.cargo?.[k])||0),0);
        ordinaryLoot(loot,Math.max(0,Math.floor(totalCargoCap-loaded)),maxLootM,maxLootC,maxLootD);
      } else if (desiredTotal > 0 && totalCargoCap > 0) {
        const ratio = Math.min(1, totalCargoCap / desiredTotal);
        loot.metal = Math.floor(maxLootM * ratio);
        loot.crystal = Math.floor(maxLootC * ratio);
        loot.deuterium = Math.floor(maxLootD * ratio);
      }
    }

    let moonDestroyed = false;
    let bacinoDestroyed = false;
    let planetDestroyed = false;
    const survivingDeathStars = attackerSurvivors.deathStar || 0;

    if (survivingDeathStars > 0 && !options.spyInterception) {
      for (let i = 0; i < survivingDeathStars; i++) {
        if (defenderData.moon && !moonDestroyed && random() < 0.10) {
          moonDestroyed = true;
          log.push('🌑💥 UNA MORTE NERA HA POLVERIZZATO LA LUNA NEMICA CON TUTTI I SUOI EDIFICI!');
        }
        if (options.allowBacinoDestruction && defenderData.bacinoSpaziale && defenderData.bacinoSpaziale.status === 'active' && !bacinoDestroyed && random() < 0.10) {
          bacinoDestroyed = true;
          log.push('🛠️💥 UNA MORTE NERA HA POLVERIZZATO IL BACINO SPAZIALE NEMICO!');
        }
        if (!planetDestroyed && random() < 0.01) {
          planetDestroyed = true;
          moonDestroyed = true;
          log.push('☄️☠️ EVENTO EPICO! IL SUPERLASER DELLA MORTE NERA HA DISINTEGRATO L’INTERO PIANETA!');
        }
      }
    }

    const repairedDefenses = Object.assign({}, defenderDefenseSurvivors, silo);
    for (const [id, initCnt] of Object.entries(defClean)) {
      const surv = defenderDefenseSurvivors[id] || 0;
      const lost = Math.max(0, initCnt - surv);
      if (lost > 0) {
        defenderLosses[id] = lost;
        const recovered = Data.DEFENSES[id] ? repairDestroyedDefenses(lost, random) : Math.floor(lost * 0.7);
        if (recovered > 0) {
          repairedDefenses[id] = (repairedDefenses[id] || 0) + recovered;
        }
      }
    }
    if (trapCount > 0) defenderLosses.spaceTrap = trapCount;

    return {
      result,
      roundsPlayed,
      attackerTagsAlive: options.attackerTags ? Object.fromEntries(Object.keys(options.attackerTags).map(id =>
        [id, attackers.filter(u => u.id === id && u.carrierTag).map(u => u.carrierTag)])) : undefined,
      attackerSurvivors,
      defenderTagsAlive: options.defenderTags ? Object.fromEntries(Object.keys(options.defenderTags).map(id =>
        [id, defenders.filter(u => u.id === id && u.carrierTag).map(u => u.carrierTag)])) : undefined,
      defenderFleetSurvivors,
      repairedDefenses,
      attackerLosses,
      defenderLosses,
      loot,
      debris: { metal: debrisMetal, crystal: debrisCrystal },
      moonDestroyed,
      bacinoDestroyed,
      invictusLost: (attackerLosses.invictus || 0) + (defenderLosses.invictus || 0),
      attackerCrepuscoloDamaged,
      defenderCrepuscoloDamaged,
      planetDestroyed,
      log
    };
  }


  // =========================================================
  // 4. SIMULATORE
  // =========================================================
  function simulateBattle(attackerFleet, attackerTech, targetCoords, universe, iterations = 30) {
    const Data = window.UniversumData;
    const targetSlot = generateProceduralSlot(universe, targetCoords.g, targetCoords.s, targetCoords.p);
    if (targetSlot.ownerType !== 'bot') {
      throw new Error('Seleziona un pianeta BOT valido come bersaglio di simulazione.');
    }

    const reportsForTarget = (universe.spyReports || []).filter(
      (r) => r.coords && r.coords.g === targetCoords.g && r.coords.s === targetCoords.s && r.coords.p === targetCoords.p
    );
    const spyCount = reportsForTarget.length;

    let uncertainty = 0.25;
    if (spyCount >= 3) uncertainty = 0.05;
    else if (spyCount === 2) uncertainty = 0.10;
    else if (spyCount === 1) uncertainty = 0.20;

    let wins = 0;
    let draws = 0;
    let losses = 0;
    let sumAttackerLossCost = 0;
    let worstAttackerLossCost = 0;
    let sumLoot = 0;
    let sumDebris = 0;

    for (let it = 0; it < iterations; it++) {
      const scaleMap = (map) => {
        const out = {};
        for (const [k, v] of Object.entries(map || {})) {
          const jitter = 1 + ((Math.random() * 2 - 1) * uncertainty);
          out[k] = Math.max(0, Math.round(v * jitter));
        }
        return out;
      };

      const simDef = {
        fleet: scaleMap(targetSlot.fleet),
        defenses: scaleMap(targetSlot.defenses),
        tech: targetSlot.tech,
        resources: targetSlot.resources,
        buildings: targetSlot.buildings,
        moon: targetSlot.moon
      };

      const res = resolveCombat(attackerFleet, attackerTech, simDef,{ordinaryAttack:true});
      if (res.result === 'attacker_win') wins++;
      else if (res.result === 'draw') draws++;
      else losses++;

      let iterLossCost = 0;
      for (const [id, lostCnt] of Object.entries(res.attackerLosses)) {
        const spec = Data.SHIPS[id];
        if (spec) iterLossCost += (spec.cost.metal + spec.cost.crystal + spec.cost.deuterium) * lostCnt;
      }

      sumAttackerLossCost += iterLossCost;
      if (iterLossCost > worstAttackerLossCost) worstAttackerLossCost = iterLossCost;
      sumLoot += res.loot.metal + res.loot.crystal + res.loot.deuterium;
      sumDebris += res.debris.metal + res.debris.crystal;
    }

    const winPct = Math.round((wins / iterations) * 100);
    const drawPct = Math.round((draws / iterations) * 100);
    const losePct = Math.max(0, 100 - winPct - drawPct);
    const dsCount = Math.max(0, Math.floor(Number(attackerFleet?.deathStar || 0)));

    const moonDestroyChance = targetSlot.moon
      ? Math.round((1 - Math.pow(0.90, dsCount)) * 1000) / 10
      : 0;
    const planetDestroyChance = Math.round((1 - Math.pow(0.99, dsCount)) * 1000) / 10;

    let advice = 'ATTACCO RISCHIOSO';
    if (winPct >= 80 && losePct <= 5) advice = 'ATTACCO CONSIGLIATO';
    else if (winPct < 45 || losePct >= 35) advice = 'NON ATTACCARE - SEI TROPPO DEBOLE';

    return {
      iterations,
      spyCount,
      uncertaintyPct: Math.round(uncertainty * 100),
      winPct,
      drawPct,
      losePct,
      avgLosses: Math.floor(sumAttackerLossCost / iterations),
      worstLosses: worstAttackerLossCost,
      estimatedLoot: Math.floor(sumLoot / iterations),
      debrisCreated: Math.floor(sumDebris / iterations),
      moonDestroyChance,
      planetDestroyChance,
      advice
    };
  }

  Object.assign(G, { spySnapshot, spySummary, evaluateEspionage, spyInterceptionChance, spyBattleRandom, mergeSpyDebris, resolveSpyInterception, expandUnitPool, summarizePool, resolveCombat, simulateBattle, repairDestroyedDefenses, collectDebris });

})();
