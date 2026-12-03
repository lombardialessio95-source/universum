/** Risoluzione condivisa delle ricompense. Nessuna lettura o scrittura di salvataggi. */
(function () {
  'use strict';
  const G = window.__UniversumGalaxyModules;
  const explorationRewardVersion = 2;
  const explorationRepairCost = Object.freeze({metal:250000,crystal:125000});
  const isExploration = mission => mission === 'explore' || mission === 'expedition';
  const isBlackHole = fleet => Boolean(fleet.blackHole ?? fleet.options?.blackHole);

  function explorationEvent(fleet, random) {
    if (fleet.rewardRulesVersion !== explorationRewardVersion) return 'legacy';
    const blackHole = isBlackHole(fleet);
    const def = window.UniversumData.CREPUSCOLO;
    const ships = fleet.ships || fleet.fleet || {};
    const hours = fleet.expeditionHours ?? fleet.exploreHours ?? fleet.options?.exploreHours ?? 1;
    if (!blackHole && hours >= def.wreckExploreHours && (ships.deathStar || 0) >= def.wreckMinDeathStars &&
        random() < def.wreckChance) return 'crepuscolo';
    const roll = random();
    if (blackHole) return roll < .05 ? 'singularity' : roll < .35 ? 'anomaly' : 'isotopes';
    if (roll < .35) return 'asteroids';
    if (roll < .55) return 'abandoned';
    if (roll < .62) return 'wreck';
    return roll < .80 ? 'pirates' : 'nothing';
  }

  function canRepairExplorationWreck(resources) {
    return Object.entries(explorationRepairCost).every(([key,cost])=>Number(resources?.[key])>=cost);
  }

  function clearExplorationCrepuscolo(planet, fleet) {
    const dock = planet?.bacinoSpaziale;
    const ship = dock?.crepuscolo;
    if (planet?.id!==fleet.originPlanetId || dock?.status!=='active' || ship?.status!=='inMission' ||
        (dock.startedAt ?? null)!==fleet.birthBacinoAt ||
        (ship.startedAt ?? null)!==fleet.expeditionCrepuscoloAt) return false;
    delete dock.crepuscolo;
    return true;
  }

  function resolveExploration(fleet, tech, effects = {}, random = Math.random, event = explorationEvent(fleet,random)) {
    const initial = fleet.ships || fleet.fleet || {};
    const key = fleet.targetKey || G.coordKey(fleet.targetCoords.g,fleet.targetCoords.s,fleet.targetCoords.p);
    let ships = {...initial};
    let cargo = {metal:0,crystal:0,deuterium:0,...fleet.cargo};
    let hangars = fleet.carrierHangars;
    let type = 'expedition', title, body, found, pirate, crepuscoloDamaged = false;
    switch (event) {
      case 'legacy':
        title='Rientro spedizione';
        body='La spedizione avviata prima dell’aggiornamento rientra con navi e carico già assegnati.';
        break;
      case 'crepuscolo': {
        const outcome=effects.recoverCrepuscolo?.();
        title='Relitto Crepuscolo';
        body=outcome==='recovered' ? 'Relitto assegnato a un Bacino libero. Riparazione di 30 giorni reali avviata.'
          : outcome==='owned' ? 'Relitto perso: l’impero possiede già una Crepuscolo.'
          : 'Relitto perso: nessun Bacino Spaziale disponibile.';
        break;
      }
      case 'singularity':
        title='Singolarità superata';
        found={metal:500000,crystal:300000,deuterium:200000};
        break;
      case 'anomaly':
        title='Anomalia gravitazionale';
        body='Il Buco Nero ha ridotto ogni classe al 70%, arrotondato per difetto.';
        ships=Object.fromEntries(Object.entries(ships).map(([id,n])=>[id,Math.floor(n*.7)]).filter(([,n])=>n>0));
        if (hangars?.length)
          hangars=window.UniversumHangars.verifyManifest(hangars,Number(initial.mothership || 0)).slice(0,ships.mothership || 0);
        break;
      case 'isotopes':
        title='Isotopi del Buco Nero';
        found={deuterium:25000};
        break;
      case 'asteroids':
        title='Giacimento di asteroidi';
        found={metal:Math.floor(15000+random()*45000),crystal:Math.floor(10000+random()*30000)};
        break;
      case 'abandoned':
        title='Flotta abbandonata';
        body='Recuperati 5 Caccia Leggeri e 1 Incrociatore.';
        ships.lightFighter=(ships.lightFighter || 0)+5;
        ships.cruiser=(ships.cruiser || 0)+1;
        break;
      case 'wreck':
        title='Relitto antico';
        if (effects.repairDeathStar?.()) {
          ships.deathStar=(ships.deathStar || 0)+1;
          body='Morte Nera riparata con 250.000 Metallo e 125.000 Cristallo.';
        } else {
          body='Relitto smantellato.';
          found={metal:80000};
        }
        break;
      case 'pirates': {
        const manifest=hangars?.length
          ? window.UniversumHangars.verifyManifest(hangars,Number(ships.mothership || 0)) : null;
        pirate=G.resolveCombat(ships,tech,{
          fleet:{lightFighter:12,cruiser:3},defenses:{},
          tech:{weaponsTech:3,shieldingTech:3,armourTech:3},
          resources:{metal:12000,crystal:8000,deuterium:2000}
        },{random,...(manifest ? {attackerTags:{mothership:manifest.map(h=>h.id)}} : {})});
        ships=pirate.attackerSurvivors;
        if (manifest) {
          const alive=new Set(pirate.attackerTagsAlive?.mothership || []);
          hangars=manifest.filter(h=>alive.has(h.id));
          if (hangars.length!==Number(ships.mothership || 0) || hangars.length!==alive.size)
            throw Error('Superstiti degli hangar di esplorazione incoerenti.');
        }
        crepuscoloDamaged=Boolean(pirate.attackerCrepuscoloDamaged && ships.crepuscolo);
        type='combat';
        title='Imboscata Pirata';
        body=`Esito: ${pirate.result}. Round: ${pirate.roundsPlayed}.`;
        found={metal:pirate.loot.metal,crystal:pirate.loot.crystal};
        break;
      }
      case 'nothing':
        title='Spedizione tranquilla';
        body='Nessuna anomalia rilevata nel settore.';
        break;
      default:
        throw Error('Evento di esplorazione non riconosciuto.');
    }
    const destroyed=event!=='legacy' && !Object.values(ships).some(n=>n>0);
    if (destroyed) {
      cargo={metal:0,crystal:0,deuterium:0};
      body=[body,'Flotta distrutta. Nessuna nave può riportare il carico.'].filter(Boolean).join(' ');
    }
    if (found) {
      const accepted=G.creditExplorationLoot(ships,cargo,found);
      body=[body,G.explorationLootText(accepted,found)].filter(Boolean).join(' ');
    }
    if (pirate) body+=` Detriti: ${pirate.debris.metal} M, ${pirate.debris.crystal} C. ${G.formatCombatDetails(pirate)}`;
    return {event,ships,cargo,hangars,destroyed,crepuscoloDamaged,
      crepuscoloLost:event!=='legacy' && initial.crepuscolo>0 && !ships.crepuscolo,
      type,title:`${title} [${key}]`,body};
  }

  Object.assign(G,{isExploration,explorationRewardVersion,explorationRepairCost,explorationEvent,resolveExploration,
    canRepairExplorationWreck,clearExplorationCrepuscolo});
})();
