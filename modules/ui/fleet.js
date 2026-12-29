/** UNIVERSUM / modules/ui/fleet.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';
  const UI = window.UniversumUI;

  let occupationPreview=null;
  function previewIsCurrent(entry) {
    const st=UI.state;
    return occupationPreview===entry && st.isMultiplayerMode && st.currentUniverse===entry.universe &&
      st.currentUniverse.id===entry.uniId && UI._ordinaryEntryGeneration===entry.generation &&
      window.fbAuth?.currentUser?.uid===entry.uid &&
      window.__UniversumMPModules?.isOnlineSessionCurrent?.(entry.universe)!==false;
  }
  function previewOccupationMode(universe) {
    if (occupationPreview && previewIsCurrent(occupationPreview)) return occupationPreview;
    const uid=window.fbAuth?.currentUser?.uid;
    const online=window.__UniversumMPModules;
    const load=online?.readOccupationV2LaunchMode;
    if (!uid || !universe?.id || typeof load!=='function' || online?.isOnlineSessionCurrent?.(universe)===false) return null;
    const entry={universe,uniId:universe.id,uid,generation:UI._ordinaryEntryGeneration,mode:'pending'};
    occupationPreview=entry;
    // Un'unica lettura per sessione e universo: nessun listener o timer. Il
    // preventivo è informativo; la partenza rilegge comunque dal server.
    entry.promise=Promise.resolve().then(()=>{
      if (!previewIsCurrent(entry)) return null;
      return load.call(online,entry.uniId);
    }).then(v=>{
      if (previewIsCurrent(entry)) entry.mode=v===true ? 'v2' : v===false ? 'legacy' : 'unknown';
    },()=>{
      if (previewIsCurrent(entry)) entry.mode='unknown';
    });
    return entry;
  }



  // =========================================================
  // FLOTTA & MISSIONI (SPINTA 10-100%, ESPLORAZIONE, EMBARGO, OCCUPAZIONE)
  // =========================================================
  UI.renderFleet = function (viewport) {
    const { escapeHTML, formatNum, formatDuration, svgIcon, artTag } = UI;
    const st = UI.state;
    const uni = st.currentUniverse;
    const Data = window.UniversumData;
    const Galaxy = window.UniversumGalaxy;
    const MCore = window.UniversumMissionsCore;
    const Siege = window.UniversumSiege;
    const pIdx = UI.getActivePlanetIndex();
    const planet = UI.getActivePlanet();
    const targetKey = () => [st.fleetTarget.g,st.fleetTarget.s,st.fleetTarget.p].join(':');
    const ownColony = uni.planets.find(p => p !== planet && p.coords &&
      [p.coords.g,p.coords.s,p.coords.p].join(':') === targetKey());
    // Su una colonia propria richiedi una scelta, senza togliere le azioni di liberazione.
    if (st.attackChoice?.generation !== UI._ordinaryEntryGeneration || st.attackChoice?.key !== targetKey()) st.attackChoice = null;
    if (st.fleetMission === 'attack' && ownColony && !ownColony.occupation && !ownColony.embargo && !st.attackChoice)
      st.fleetMission = '';
    if (!ownColony && !st.fleetMission) st.fleetMission = 'attack';
    const Hangars = window.UniversumHangars;
    const mothers = Hangars && Number(planet?.fleet?.mothership || 0) ? Hangars.normalizePlanet(planet) : [];
    if (st.fleetHangarPlanetId !== planet.id || st.fleetHangarGeneration !== UI._ordinaryEntryGeneration) {
      st.fleetHangarPlanetId = planet.id;
      st.fleetHangarGeneration = UI._ordinaryEntryGeneration;
      st.fleetHangarIds = [];
    }
    const chosenIds = new Set(st.fleetHangarIds || []);
    const explicitCarriers = mothers.filter(h => chosenIds.has(h.id)).map(h => h.id);
    // Inspecting a carrier must never select it for departure.
    const viewedId = st.fleetHangarContext && st.fleetHangarContext.generation === UI._ordinaryEntryGeneration &&
      st.fleetHangarContext.planetId === planet.id ? st.fleetHangarContext.id : '';
    const viewedMother = mothers.find(h => h.id === viewedId);
    const hangarSelectionDisabled = h => st.fleetMission === 'incursion' && !h.fighters;
    const raidSelected = Math.max(0,Math.floor(Number(st.fleetSelection?.mothership || 0)));
    let raidManifest = [];
    let raidError = '';
    if (st.fleetMission === 'incursion') {
      try {
        if (Object.entries(st.fleetSelection || {}).some(([id,n]) => id !== 'mothership' && Number(n)>0)) throw Error('Rimuovi tutte le navi diverse dalle Navi Madre.');
        raidManifest=Hangars.select(planet,raidSelected,explicitCarriers.length===raidSelected?explicitCarriers:null,true);
      } catch(e) {raidError=e.message;}
    }

    if (!st.fleetFuelPercent) st.fleetFuelPercent = 100;
    if (!st.fleetExploreHours) st.fleetExploreHours = 1;
    if (!st.fleetRansom) st.fleetRansom = { metal: 10000, crystal: 5000, deuterium: 2500 };

    const maxSlots = MCore ? MCore.getMaxFleetSlots(uni) : (5 + Number(uni.researches?.computerTech || 0));
    const usedSlots = MCore ? MCore.getUsedFleetSlots(uni) : (uni.fleetsInFlight || []).length;
    const maxExpHours = MCore ? MCore.getMaxExploreHours(uni) : 1;
    if (st.fleetExploreHours > maxExpHours) st.fleetExploreHours = maxExpHours;

    const raiding=st.fleetMission==='raid';
    const availableShips = Object.values(Data.SHIPS).filter(s=>s.id!=='solarSatellite' &&
      (raiding ? s.id==='raider' : s.id!=='raider'));
    const getShipAvail = (shipId) => shipId === 'invictus'
      ? Number(planet.bacinoSpaziale?.invictusActive || 0)
      : shipId === 'crepuscolo'
        ? (planet.bacinoSpaziale?.crepuscolo?.status === 'active' ? 1 : 0)
        : Number(planet.fleet[shipId] || 0);
    const dist = Galaxy.calculateDistance(planet.coords, st.fleetTarget);
    // La capacità si calcola dalle navi selezionate, come nei motori offline/online.
    const cargoCapacity = Object.entries(st.fleetSelection).reduce((sum, [sid, quantity]) => {
      const validQty = Math.min(getShipAvail(sid), Math.max(0, Math.floor(Number(quantity) || 0)));
      return sum + validQty * Number(Data.SHIPS[sid]?.cargo || 0);
    }, 0);
    const hasSelectedShips = availableShips.some(ship =>
      Math.min(getShipAvail(ship.id), Math.max(0, Math.floor(Number(st.fleetSelection[ship.id]) || 0))) > 0);
    let flightStats, flightError='';
    try {
      const path=st.isMultiplayerMode ? 'online' : Siege?.launchEnhancedFleet ? 'enhanced' : 'direct';
      const route = {origin:planet.coords,target:st.fleetTarget};
      flightStats = MCore
        ? MCore.getAdjustedFlightStats(uni, st.fleetSelection, dist, st.fleetFuelPercent, st.fleetExploreHours, st.fleetMission,path,route)
        : Galaxy.getFleetSpeedAndFuel(uni, st.fleetSelection, dist,st.fleetFuelPercent,{planetaryMission:st.fleetMission,route});
    } catch (e) {flightError=e.message; flightStats={durationSec:0,fuelCost:0};}

    // Il carburante occupa spazio in Galaxy.launchFleet: riservarlo anche
    // nel caricamento assistito evita di suggerire spedizioni non valide.
    const invictusSelected = Math.min(getShipAvail('invictus'), Math.max(0, Math.floor(Number(st.fleetSelection.invictus) || 0)));
    // L'Invictus paga il viaggio ordinario E il salto di sistema: la UI deve
    // riservare entrambe le voci, esattamente come Galaxy.launchFleet.
    const invictusJumpFuel = invictusSelected > 0 && Number(planet.coords.g) === Number(st.fleetTarget.g)
      ? Galaxy.getInvictusJumpCost(planet.coords, st.fleetTarget, invictusSelected) : 0;
    const siegeFuelQuote = !uni.creativeMode && (st.fleetMission === 'embargo' || st.fleetMission === 'occupy');
    const ordinaryFuel = invictusSelected > 0 && !flightStats.ordinary && !siegeFuelQuote
      ? Galaxy.getFleetSpeedAndFuel(uni, st.fleetSelection, dist, st.fleetFuelPercent).fuelCost
      : flightStats.fuelCost;
    const holdFuelCost=flightStats.holdFuelCost || 0;
    const fuelReserved = hasSelectedShips ? Math.max(0, Math.ceil(Number(ordinaryFuel) || 0) + invictusJumpFuel + holdFuelCost) : 0;
    const cargoUsable = Math.max(0, Math.floor(cargoCapacity - fuelReserved));
    const raidWait = raiding ? Math.max(0,Math.ceil(((uni.raidReadyAt || 0)-Date.now())/1000)) : 0;
    const raidActive = raiding && (uni.fleetsInFlight || []).some(f=>(f.mission==='raid' || Boolean(f.raidTargetId)) && !f.resolved && ['outbound','returning'].includes(f.status));
    st.raidLaunchBlocked=raiding && (Boolean(raidWait) || raidActive);
    if (raiding) {
      if (raidActive)
        flightError='Una Razzia è in corso, anche durante il rientro.';
      else if (raidWait) flightError='Ricarica imperiale della Razzia non ancora conclusa.';
      else if (!(Number(st.fleetSelection?.raider)>0)) flightError='Seleziona almeno un Razziatore.';
      else if (Number(planet.resources?.deuterium || 0)<fuelReserved) flightError='Deuterio insufficiente per il viaggio.';
    }
    if (flightStats.ordinary && (invictusSelected>0 || Number(st.fleetSelection.crepuscolo)>0)) {
      try {
        if (invictusSelected>0 && Number(planet.coords.g)!==Number(st.fleetTarget.g)) throw Error('Invictus: salto tra galassie vietato.');
        Galaxy.validateOrdinaryFlight(flightStats,{metal:0,crystal:0,deuterium:0},0,0,Date.now(),holdFuelCost,invictusJumpFuel,[planet.coords,st.fleetTarget]);
      } catch(e) { flightError=e.message; }
    }
    if (st.fleetMission==='spy' && !(Math.floor(Number(st.fleetSelection.espionageProbe))>=1 && getShipAvail('espionageProbe')>=1))
      flightError='Devi includere almeno una Sonda Spia.';
    if (st.fleetMission==='colonize') {
      const D=window.UniversumData;
      flightError=D.colonyLimitError(uni.researches?.astrophysics,uni.planets.length,D.pendingColonizations(uni.fleetsInFlight)) || flightError;
    }
    const cargoLoaded = ['metal', 'crystal', 'deuterium'].reduce((n, key) =>
      n + Math.max(0, Math.floor(Number(st.fleetCargo[key]) || 0)), 0);
    const specialistCargoInvalid = values => flightStats.specialistTravel && (
      ['metal','crystal','deuterium'].reduce((n,k)=>n+Math.max(0,Math.floor(Number(values[k])||0)),0)>cargoUsable ||
      ['metal','crystal','deuterium'].some(k=>Math.max(0,Math.floor(Number(values[k])||0))+
        (k==='deuterium'?fuelReserved:0)>Number(planet.resources?.[k]||0)));
    if ((flightStats.ordinary || siegeFuelQuote) && fuelReserved>cargoCapacity &&
        !flightStats.emptySpecialist)
      flightError='Capacità di carico insufficiente anche per il solo carburante.';
    const embargoHours = (st.fleetMission === 'embargo' && MCore)
      ? MCore.calculateEmbargoHours(st.fleetSelection, st.fleetCargo.deuterium)
      : 0;

    const occupationQuote=st.isMultiplayerMode && st.fleetMission==='occupy' ? previewOccupationMode(uni) : null;
    const occupationV2=()=>!st.isMultiplayerMode || Boolean(occupationQuote?.mode==='v2' && previewIsCurrent(occupationQuote));
    const occupationHours = values => {
      try {
        const ships=Object.fromEntries(Object.entries(st.fleetSelection || {}).filter(([,n])=>Number(n)>0)
          .map(([id,n])=>[id,Math.min(getShipAvail(id),Math.floor(Number(n)))]));
        const O=window.UniversumOccupation;
        return Math.min(O.MAX/O.HOUR, Math.max(0,Math.floor(Number(values.deuterium)||0))/O.fleetStats(ships).hourlyBurn).toFixed(2);
      } catch (_) { return '0.00'; }
    };
    const occupationPreviewText = () => {
      if (occupationV2()) {
        return `<strong>Prelievo unico del 5% per giorno reale</strong>, proporzionale alla durata, sul saldo già contabilizzato al momento della liquidazione e nei limiti della stiva dei superstiti. La produzione non ancora contabilizzata non fa parte del bottino. ${st.isMultiplayerMode ? "Prima della contabilizzazione, una quota di deuterio calcolata in modo prudenziale resta riservata alla fusione." : "Il deuterio già consumato dalla fusione è già fuori dal saldo."} Il deuterio caricato mantiene l’orbita ed è distinto dal carburante di viaggio. Autonomia stimata prima della battaglia: <strong id="flt-occupation-hours" class="text-deuterium">${occupationHours(st.fleetCargo)} ore</strong>, massimo 168 ore reali.`;
      }
      if (occupationQuote?.mode==='legacy' && previewIsCurrent(occupationQuote)) return `<strong>Prelievo periodico del 5% per giorno maturato.</strong>`;
      return occupationQuote?.mode==='pending' ? 'Verifica della modalità Occupazione in corso…' :
        'Modalità Occupazione non ancora verificata. La partenza ricontrollerà la modalità sul server.';
    };
    viewport.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:14px;">
        <div class="glass-panel" style="padding:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h2 style="font-size:1.05rem; color:var(--res-crystal);">1. SELEZIONE SQUADRONE</h2>
              <span class="badge ${usedSlots >= maxSlots ? 'badge-red' : 'badge-green'}">Slot: ${usedSlots}/${maxSlots}</span>
            </div>
            <div style="display:flex; gap:8px;">
              <button type="button" id="btn-fleet-all" class="btn btn-blue btn-sm">TUTTI</button>
              <button type="button" id="btn-fleet-zero" class="btn btn-ghost btn-sm">AZZERA</button>
            </div>
          </div>

          <div style="display:flex; flex-direction:column; gap:8px;">
            ${availableShips.map((s) => {
              const avail = getShipAvail(s.id);
              const sel = Number(st.fleetSelection[s.id] || 0);
              return `
                <div class="fleet-ship-row">
                  <div style="min-width:0; flex:1; display:flex; align-items:center; gap:10px;">
                    ${artTag(s.id, 'unit-art-sm fleet-ship-art', s.name)}
                    <div style="min-width:0;">
                      <strong>${escapeHTML(s.name)}</strong>
                      <div class="text-muted" style="font-size:0.85rem;">Disp: ${formatNum(avail)}</div>
                    </div>
                  </div>
                  <div style="display:flex; gap:6px; align-items:center;">
                    <input type="number" class="form-control fleet-ship-input" data-sid="${s.id}" min="0" max="${avail}" value="${sel}" style="width:82px; text-align:center;" ${avail === 0 ? 'disabled' : ''}>
                    <button type="button" class="btn btn-ghost btn-sm btn-fleet-plus10" data-sid="${s.id}" ${avail === 0 ? 'disabled' : ''}>+10</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        ${mothers.length ? `<div class="glass-panel" style="padding:14px;">
          <h2 style="font-size:1.05rem; color:var(--res-crystal); margin-bottom:10px;">HANGAR NAVI MADRE</h2>
          <p class="text-muted" style="font-size:0.85rem;">Ogni Nave Madre dispone di 50 posti per Caccia Leggeri. Il caricamento è manuale: i caccia imbarcati non sono contati nella flotta libera.</p>
          <p class="text-muted" style="font-size:0.85rem; margin:8px 0;">Caccia liberi: ${formatNum(planet.fleet?.lightFighter || 0)}</p>
          <div class="mother-hangar-picker">
            <label for="mother-hangar-picker">Nave Madre da gestire</label>
            <select id="mother-hangar-picker" class="form-control" data-native-select>
              <option value="" ${!viewedMother ? 'selected' : ''}>Scegli una Nave Madre</option>
              ${mothers.map((h,i) => `<option value="${escapeHTML(h.id)}" ${h === viewedMother ? 'selected' : ''}>Nave Madre #${i+1} · ${h.fighters}/50${chosenIds.has(h.id) ? ' · in flotta' : ''}</option>`).join('')}
            </select>
            <p class="text-muted"><strong>${formatNum(explicitCarriers.length)}</strong> hangar selezionati individualmente per la partenza.</p>
            ${viewedMother ? `<div class="mother-hangar-detail">
              <p><strong>${viewedMother.fighters}/50</strong> Caccia Leggeri a bordo</p>
              <label class="mother-hangar-choice"><input type="checkbox" class="mother-hangar-select" ${chosenIds.has(viewedMother.id) ? 'checked' : ''} ${hangarSelectionDisabled(viewedMother) ? 'disabled' : ''}> Includi questa Nave Madre nella flotta</label>
              <div class="mother-hangar-actions">
                <label for="mother-hangar-amount">Caccia da spostare</label>
                <input type="number" inputmode="numeric" id="mother-hangar-amount" class="form-control" value="1" min="1" max="50">
                <button type="button" class="btn btn-blue btn-sm mother-hangar-load" ${viewedMother.fighters===50?'disabled':''}>CARICA</button>
                <button type="button" class="btn btn-ghost btn-sm mother-hangar-unload" ${viewedMother.fighters===0?'disabled':''}>SCARICA</button>
              </div>
            </div>` : ''}
          </div>
          <small class="text-muted">Per selezionare più Navi Madri, includile una alla volta nel menu. Ogni hangar conserva il proprio carico e la propria identità.</small>
        </div>` : ''}

        <div class="glass-panel" style="padding:14px;">
          <h2 style="font-size:1.05rem; color:var(--res-crystal); margin-bottom:10px;">2. COORDINATE, SPINTA &amp; MISSIONE</h2>
          <div class="form-grid-3">
            <div class="form-group">
              <label>Galassia</label>
              <input type="number" id="flt-target-g" class="form-control" min="1" max="${uni.galaxies}" value="${st.fleetTarget.g}">
            </div>
            <div class="form-group">
              <label>Sistema</label>
              <input type="number" id="flt-target-s" class="form-control" min="1" max="${uni.systemsPerGalaxy}" value="${st.fleetTarget.s}">
            </div>
            <div class="form-group">
              <label>Posizione</label>
              <input type="number" id="flt-target-p" class="form-control" min="1" max="16" value="${st.fleetTarget.p}">
            </div>
          </div>

          <div style="background:rgba(0,0,0,0.35); padding:10px 12px; border-radius:8px; margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <label style="margin:0; font-size:0.88rem; color:var(--res-crystal);">POTENZA MOTORI &amp; CARBURANTE</label>
              <strong id="flt-fuel-pct-label" class="font-display text-deuterium">${st.fleetFuelPercent}%</strong>
            </div>
            <input type="range" id="flt-fuel-slider" min="10" max="100" step="10" value="${st.fleetFuelPercent}" style="width:100%; height:28px;">
            <div class="text-muted" style="font-size:0.8rem;">${flightStats.ordinary ? 'Riduci la spinta per risparmiare Deuterio (aumenta il tempo di volo).' : "Riduci la spinta per risparmiare fino all'80% di Deuterio (aumenta il tempo di volo)."}</div>
          </div>

          <div class="form-group">
            <label>Tipo Missione</label>
            <select id="flt-mission-select" class="form-control">
              ${!st.fleetMission ? '<option value="" selected disabled>Colonia propria · scegli la missione</option>' : ''}
              <option value="attack" ${st.fleetMission === 'attack' ? 'selected' : ''}>Attacca Bersaglio</option>
              <option value="incursion" ${st.fleetMission === 'incursion' ? 'selected' : ''}>Incursione Planetaria (Navi Madre e Caccia imbarcati)</option>
              <option value="spy" ${st.fleetMission === 'spy' ? 'selected' : ''}>Spionaggio</option>
              <option value="raid" ${raiding ? 'selected' : ''}>Razzia (solo Razziatori)</option>
              <option value="embargo" ${st.fleetMission === 'embargo' ? 'selected' : ''}>Embargo Planetario (Blocca Rotte)</option>
              <option value="occupy" ${st.fleetMission === 'occupy' ? 'selected' : ''}>Occupazione Planetaria (Prelievo 5%/g + Riscatto)</option>
              <option value="colonize" ${st.fleetMission === 'colonize' ? 'selected' : ''}>Colonizza Pianeta Vuoto</option>
              <option value="transport" ${st.fleetMission === 'transport' ? 'selected' : ''}>Trasporta Risorse</option>
              <option value="deploy" ${st.fleetMission === 'deploy' ? 'selected' : ''}>Schiera Flotta su Tuo Pianeta</option>
              <option value="explore" ${st.fleetMission === 'explore' ? 'selected' : ''}>Esplora Spazio Profondo (Pos. 16)</option>
              <option value="recycle" ${st.fleetMission === 'recycle' ? 'selected' : ''}>Ricicla Campo Detriti</option>
              ${st.isMultiplayerMode ? `<option value="destroyGalattica" ${st.fleetMission === 'destroyGalattica' ? 'selected' : ''}>Distruggi Galattica (Morte Nera)</option>` : ''}
              <option value="destroyMoon" ${st.fleetMission === 'destroyMoon' ? 'selected' : ''}>Distruggi Luna/Bacino (Morte Nera)</option>
            </select>
          </div>

          ${raiding ? `<p class="text-muted">Razzia: spazio massimo per il bottino: <strong>${formatNum(Math.max(0,cargoUsable-cargoLoaded))}</strong>, ridotto se si perdono unità. Ricarica imperiale: 3 ore reali dalla partenza.${raidWait ? ` Restano <strong class="live-timer" data-end="${Number(uni.raidReadyAt)}">${formatDuration(raidWait)}</strong>.` : ''}</p>` : ''}
          ${st.isMultiplayerMode && st.fleetMission === 'destroyGalattica' ? '<label>Galattica bersaglio <select id="gal-target" class="form-control"><option value="">Seleziona nome e proprietario</option></select></label><button type="button" id="gal-target-load" class="btn btn-blue">Cerca alle coordinate</button>' : ''}
          <div id="explore-options-box" class="${st.fleetMission === 'explore' ? '' : 'hidden'}" style="background:rgba(0,210,255,0.08); border:1px solid rgba(0,210,255,0.25); padding:10px; border-radius:8px; margin-bottom:12px;">
            <div class="form-group" style="margin-bottom:8px;">
              <label>Durata Stazionamento Esplorativo (Max ${maxExpHours}h con Esplorazione Profonda Lv.${Number(uni.researches?.expeditionTech || 0)})</label>
              <p class="text-muted" style="font-size:0.85rem; margin-bottom:8px;">Esplorazione Spaziale Profonda — Livello attuale: <strong class="text-crystal">${Number(uni.researches?.expeditionTech || 0)}</strong> • Max attuale: <strong class="text-crystal">${maxExpHours}h</strong> • Ogni livello aggiunge <strong>+1h</strong> di durata massima (1h base + 1h per livello).</p>
              <select id="flt-explore-hours" class="form-control">
                ${Array.from({ length: maxExpHours }, (_, idx) => idx + 1).map((h) => `
                  <option value="${h}" ${st.fleetExploreHours === h ? 'selected' : ''}>${h} ${h === 1 ? 'Ora' : 'Ore'} di Esplorazione</option>
                `).join('')}
              </select>
            </div>
            <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
              <input type="checkbox" id="flt-blackhole-chk" ${st.fleetBlackHole ? 'checked' : ''} style="width:20px; height:20px;">
              <span>Spedizione Segreta nel Buco Nero (+50.000 Deuterio)</span>
            </label>
          </div>

          <div class="${st.fleetMission === 'embargo' ? '' : 'hidden'}" style="background:rgba(255,23,68,0.1); border:1px solid rgba(255,23,68,0.35); padding:10px; border-radius:8px; margin-bottom:12px; font-size:0.88rem;">
            <strong>Blocca completamente partenze e arrivi del pianeta bersaglio.</strong><br>
            Carica <strong>Deuterio</strong> nelle stive per alimentare l'orbita • Autonomia stimata: <strong id="flt-embargo-hours" class="text-deuterium">${embargoHours} ore</strong>.
          </div>

          <div class="${st.fleetMission === 'occupy' ? '' : 'hidden'}" style="background:rgba(255,215,0,0.08); border:1px solid rgba(255,215,0,0.35); padding:10px; border-radius:8px; margin-bottom:12px;">
            <div style="font-size:0.88rem; margin-bottom:8px;">
              <span id="flt-occupation-preview">${occupationPreviewText()}</span> Imposta il <strong>Riscatto</strong> che il nemico può pagare per liberare il pianeta:
            </div>
            <div class="form-grid-3">
              <div class="form-group" style="margin-bottom:0;">
                <label>Riscatto Metallo</label>
                <input type="number" id="flt-ransom-m" class="form-control" min="0" value="${st.fleetRansom.metal}">
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label>Riscatto Cristallo</label>
                <input type="number" id="flt-ransom-c" class="form-control" min="0" value="${st.fleetRansom.crystal}">
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label>Riscatto Deuterio</label>
                <input type="number" id="flt-ransom-d" class="form-control" min="0" value="${st.fleetRansom.deuterium}">
              </div>
            </div>
          </div>

          <div class="fleet-cargo-panel">
            <div class="fleet-cargo-heading">
              <strong>${svgIcon('cargo')} GESTIONE STIVA</strong>
              <button type="button" id="flt-cargo-thirds" class="btn btn-blue btn-sm" title="Distribuisci un terzo della stiva per ciascuna risorsa disponibile">SMEZZA · ⅓ PER RISORSA</button>
            </div>
            <div class="fleet-cargo-meter" role="progressbar" aria-label="Occupazione stiva" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${cargoUsable ? Math.min(100, Math.round(cargoLoaded * 100 / cargoUsable)) : 0}">
              <div id="flt-cargo-meter-fill" style="width:${cargoUsable ? Math.min(100, Math.round(cargoLoaded * 100 / cargoUsable)) : 0}%"></div>
            </div>
            <p class="text-muted fleet-cargo-status" id="flt-cargo-status" aria-live="polite">Carico ${formatNum(cargoLoaded)} / ${formatNum(cargoUsable)} · Carburante riservato ${hasSelectedShips ? formatNum(fuelReserved) + ' D' : '— (seleziona le navi)'}</p>
            <div class="fleet-cargo-grid">
              ${[
                { key: 'metal', label: 'Metallo', short: 'm' },
                { key: 'crystal', label: 'Cristallo', short: 'c' },
                { key: 'deuterium', label: st.fleetMission === 'embargo' ? 'Deuterio Embargo' : 'Deuterio', short: 'd' }
              ].map((r) => `<div class="fleet-cargo-resource">
                <label for="flt-cargo-${r.short}">${UI.resIconTag(r.key)} ${r.label}</label>
                <input type="number" inputmode="numeric" id="flt-cargo-${r.short}" class="form-control fleet-cargo-input" min="0" value="${Math.max(0, Math.floor(Number(st.fleetCargo[r.key]) || 0))}">
                <div class="fleet-cargo-actions">
                  <button type="button" class="btn btn-ghost btn-sm fleet-cargo-fill" data-resource="${r.key}" title="Carica al massimo lo spazio rimasto">RIEMPI</button>
                  <button type="button" class="btn btn-ghost btn-sm fleet-cargo-half" data-resource="${r.key}" title="Carica metà dello spazio ancora libero">METÀ</button>
                </div>
              </div>`).join('')}
            </div>
          </div>

          <div style="background:rgba(0,0,0,0.4); padding:12px; border-radius:8px; margin-bottom:14px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
            <span>Distanza: <strong>${formatNum(dist)}</strong></span>
            <span>Viaggio: <strong class="text-crystal">${hasSelectedShips ? formatDuration(flightStats.durationSec) : '—'}</strong></span>
            <span>Carburante: <strong class="text-deuterium">${hasSelectedShips ? formatNum(fuelReserved) + ' D' : '—'}</strong>${invictusJumpFuel ? ` <small>(viaggio ${formatNum(ordinaryFuel)} + salto ${formatNum(invictusJumpFuel)})</small>` : ''}${holdFuelCost ? ` <small>(viaggio ${formatNum(ordinaryFuel)} + permanenza ${formatNum(holdFuelCost)})</small>` : ''}</span>
          </div>

          ${st.fleetMission==='incursion' ? `<div class="glass-panel" style="padding:10px; margin-bottom:10px;">
            <strong>INCURSIONE PLANETARIA</strong>
            <p class="text-muted">Due combattimenti da massimo 3 round: Navi Madre contro flotta orbitale, caccia imbarcati contro difese. Nessun altro tipo di nave ammesso.</p>
            <div>Cariche selezionate: <strong>${raidManifest.length}</strong> / ${raidSelected}</div>
            <div>Caccia imbarcati: <strong>${formatNum(raidManifest.reduce((n,h)=>n+h.fighters,0))}</strong></div>
            <div>Bottino teorico massimo: <strong>${formatNum(raidManifest.reduce((n,h)=>n+h.fighters,0)*1000)}</strong> risorse, soggetto a stiva e protezione nemica.</div>
            ${raidError?`<div class="text-danger">Requisiti mancanti: ${escapeHTML(raidError)}</div>`:''}
          </div>` : ''}
          ${flightError ? `<div class="text-danger">${escapeHTML(flightError)}</div>` : ''}
          <button type="button" id="btn-launch-fleet" class="btn btn-green" style="width:100%;" ${!hasSelectedShips || !st.fleetMission || flightError || specialistCargoInvalid(st.fleetCargo) || usedSlots >= maxSlots || (st.fleetMission==='incursion' && raidError) ? 'disabled' : ''}>
            ${svgIcon('rocket')} ${usedSlots >= maxSlots ? `SLOT FLOTTA PIENI (${usedSlots}/${maxSlots})` : 'INVIA FLOTTA IN MISSIONE'}
          </button>
        </div>
      </div>
    `;

    viewport.querySelector('#mother-hangar-picker')?.addEventListener('change', event => {
      st.fleetHangarContext = { generation:UI._ordinaryEntryGeneration, planetId:planet.id, id:event.target.value };
      UI.renderCurrentView();
      viewport.querySelector('#mother-hangar-picker')?.focus({ preventScroll:true });
    });
    viewport.querySelector('.mother-hangar-select')?.addEventListener('change', event => {
      if (!viewedMother || hangarSelectionDisabled(viewedMother)) return;
      if (event.target.checked) chosenIds.add(viewedMother.id);
      else chosenIds.delete(viewedMother.id);
      st.fleetHangarIds = mothers.filter(h => chosenIds.has(h.id)).map(h => h.id);
      st.fleetSelection.mothership = st.fleetHangarIds.length;
      UI.renderCurrentView();
      viewport.querySelector('.mother-hangar-select')?.focus({ preventScroll:true });
    });
    const operateHangar=async (button,direction)=>{
      if (!viewedMother || UI.blockPendingMutation(uni)) return;
      const id=viewedMother.id;
      const amountBox=viewport.querySelector('#mother-hangar-amount');
      const amount=Number(amountBox?.value);
      if (!Number.isSafeInteger(amount) || amount<1 || amount>50) return UI.toast('Inserisci da 1 a 50 Caccia Leggeri.', 'error');
      button.disabled=true;
      try {
        if (st.isMultiplayerMode) {
          if (!window.UniversumMP?.changeOnlineMothershipHangar) throw Error('Servizio hangar online non disponibile.');
          await window.UniversumMP.changeOnlineMothershipHangar(uni,pIdx,id,amount*direction);
        } else {
          Hangars.changeLoad(planet,id,amount*direction);
          await window.UniversumDB.save(uni);
        }
        if (UI.state.currentUniverse!==uni || UI.blockPendingMutation(uni)) return;
        UI.updateTopBarNumbers();
        UI.renderCurrentView();
      } catch(e) {button.disabled=false;if (UI.state.currentUniverse===uni) UI.toast(e.message,'error');}
    };
    viewport.querySelectorAll('.mother-hangar-load').forEach(b=>b.addEventListener('click',()=>operateHangar(b,1)));
    viewport.querySelectorAll('.mother-hangar-unload').forEach(b=>b.addEventListener('click',()=>operateHangar(b,-1)));

    const occupationPreviewEl=occupationQuote?.mode==='pending' && viewport.querySelector('#flt-occupation-preview');
    if (occupationPreviewEl) occupationQuote.promise.then(()=>{
      if (UI.state!==st || st.currentView!=='fleet' || st.fleetMission!=='occupy' || !previewIsCurrent(occupationQuote) ||
          viewport.querySelector('#flt-occupation-preview')!==occupationPreviewEl) return;
      occupationPreviewEl.innerHTML=occupationPreviewText();
    });
    const cargoFields = { metal: 'flt-cargo-m', crystal: 'flt-cargo-c', deuterium: 'flt-cargo-d' };
    const cargoKeys = Object.keys(cargoFields);
    const cargoInt = (value) => Math.max(0, Math.floor(Number(value) || 0));
    const cargoRead = () => Object.fromEntries(cargoKeys.map(key =>
      [key, cargoInt(document.getElementById(cargoFields[key])?.value)]));
    const cargoAvailable = (key) => uni.creativeMode
      ? Number.MAX_SAFE_INTEGER
      : Math.max(0, cargoInt(planet.resources?.[key]) - (key === 'deuterium' ? fuelReserved +
          (st.fleetMission === 'explore' && st.fleetBlackHole ? 50000 : 0) : 0));
    const cargoWrite = (values) => {
      for (const key of cargoKeys) {
        document.getElementById(cargoFields[key]).value = String(cargoInt(values[key]));
        st.fleetCargo[key] = cargoInt(values[key]);
      }
      cargoUpdateDisplay();
    };
    const cargoUpdateDisplay = () => {
      const current = cargoRead();
      for (const key of cargoKeys) st.fleetCargo[key] = current[key];
      if (st.fleetMission === 'embargo' && MCore) {
        const hours = document.getElementById('flt-embargo-hours');
        if (hours) hours.textContent = `${MCore.calculateEmbargoHours(st.fleetSelection, current.deuterium)} ore`;
      }
      if (st.fleetMission==='occupy' && occupationV2()) {
        const hours=document.getElementById('flt-occupation-hours');
        if (hours) hours.textContent=`${occupationHours(current)} ore`;
      }
      if (flightStats.specialistTravel) {
        const button = document.getElementById('btn-launch-fleet');
        if (button) button.disabled=Boolean(!hasSelectedShips || !st.fleetMission || flightError || usedSlots>=maxSlots || specialistCargoInvalid(current));
      }
      const load = Object.values(current).reduce((a,b) => a + b, 0);
      const percent = cargoUsable ? Math.round(load / cargoUsable * 100) : 0;
      const fill = document.getElementById('flt-cargo-meter-fill');
      if (fill) fill.style.width = `${Math.min(100, percent)}%`;
      const meter = viewport.querySelector('.fleet-cargo-meter');
      if (meter) meter.setAttribute('aria-valuenow', String(Math.min(100, percent)));
      const status = document.getElementById('flt-cargo-status');
      if (status) {
        status.textContent = `Carico ${formatNum(load)} / ${formatNum(cargoUsable)} · Carburante riservato ${hasSelectedShips ? formatNum(fuelReserved) + ' D' : '— (seleziona le navi)'}`;
        status.classList.toggle('fleet-cargo-overload', load > cargoUsable || cargoKeys.some(k => current[k] > cargoAvailable(k)));
      }
    };
    const cargoSetOne = (key, part) => {
      const values = cargoRead();
      const other = cargoKeys.filter(k => k !== key).reduce((a,k) => a + values[k], 0);
      const free = Math.max(0, cargoUsable - other);
      const target = part === 1 ? free : Math.floor(free / 2);
      values[key] = Math.min(target, cargoAvailable(key));
      cargoWrite(values);
    };
    viewport.querySelectorAll('.fleet-cargo-fill').forEach(btn =>
      btn.addEventListener('click', () => cargoSetOne(btn.dataset.resource, 1)));
    viewport.querySelectorAll('.fleet-cargo-half').forEach(btn =>
      btn.addEventListener('click', () => cargoSetOne(btn.dataset.resource, 2)));
    document.getElementById('flt-cargo-thirds')?.addEventListener('click', () => {
      // Ogni risorsa riceve al massimo 1/3 della capienza utile. Non si
      // spostano arbitrariamente le quote mancanti su altre risorse.
      const third = Math.floor(cargoUsable / 3);
      const values = Object.fromEntries(cargoKeys.map(k => [k, Math.min(third, cargoAvailable(k))]));
      cargoWrite(values);
    });
    viewport.querySelectorAll('.fleet-cargo-input').forEach(input =>
      input.addEventListener('input', cargoUpdateDisplay));

    // La bozza resta nello stato anche se un altro controllo ricrea il modulo.
    const syncRansom = () => {
      st.fleetRansom = {
        metal: Math.max(0, Number(document.getElementById('flt-ransom-m')?.value) || 0),
        crystal: Math.max(0, Number(document.getElementById('flt-ransom-c')?.value) || 0),
        deuterium: Math.max(0, Number(document.getElementById('flt-ransom-d')?.value) || 0)
      };
    };
    for (const id of ['flt-ransom-m','flt-ransom-c','flt-ransom-d']) {
      viewport.querySelector('#'+id)?.addEventListener('input', syncRansom);
    }

    const syncTarget = () => {
      st.fleetTarget.g = Math.max(1, Number(document.getElementById('flt-target-g').value) || 1);
      st.fleetTarget.s = Math.max(1, Number(document.getElementById('flt-target-s').value) || 1);
      st.fleetTarget.p = Math.max(1, Number(document.getElementById('flt-target-p').value) || 1);
      st.fleetMission = document.getElementById('flt-mission-select').value;
      st.fleetFuelPercent = Math.min(100, Math.max(10, Number(document.getElementById('flt-fuel-slider')?.value) || 100));
      st.fleetExploreHours = Math.max(1, Number(document.getElementById('flt-explore-hours')?.value) || 1);
      st.fleetBlackHole = Boolean(document.getElementById('flt-blackhole-chk')?.checked);
      st.fleetCargo.metal = Math.max(0, Number(document.getElementById('flt-cargo-m').value) || 0);
      st.fleetCargo.crystal = Math.max(0, Number(document.getElementById('flt-cargo-c').value) || 0);
      st.fleetCargo.deuterium = Math.max(0, Number(document.getElementById('flt-cargo-d').value) || 0);
      syncRansom();
    };

    viewport.querySelectorAll('.fleet-ship-input').forEach((inp) => {
      inp.addEventListener('change', () => {
        const amount = Math.max(0, Math.floor(Number(inp.value) || 0));
        if (inp.dataset.sid === 'mothership' && amount !== Number(st.fleetSelection.mothership || 0)) st.fleetHangarIds = [];
        st.fleetSelection[inp.dataset.sid] = amount;
        UI.renderCurrentView();
      });
    });

    viewport.querySelectorAll('.btn-fleet-plus10').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.sid;
        const avail = getShipAvail(sid);
        const amount = Math.min(avail, (st.fleetSelection[sid] || 0) + 10);
        if (sid === 'mothership' && amount !== Number(st.fleetSelection.mothership || 0)) st.fleetHangarIds = [];
        st.fleetSelection[sid] = amount;
        UI.renderCurrentView();
      });
    });

    // Il blur su una coordinata ricreava il pulsante tra mousedown e click.
    const allButton = document.getElementById('btn-fleet-all');
    allButton?.addEventListener('mousedown', e => {
      if (e.button === 0 && document.activeElement?.matches('#flt-target-g,#flt-target-s,#flt-target-p,#flt-explore-hours,.fleet-ship-input'))
        e.preventDefault();
    });
    allButton?.addEventListener('click', () => {
      syncTarget();
      st.fleetHangarIds = [];
      for (const s of availableShips) st.fleetSelection[s.id] = getShipAvail(s.id);
      UI.renderCurrentView();
    });

    document.getElementById('btn-fleet-zero')?.addEventListener('click', () => {
      st.fleetSelection = {};
      st.fleetHangarIds = [];
      UI.renderCurrentView();
    });

    document.getElementById('flt-fuel-slider')?.addEventListener('input', (e) => {
      const lbl = document.getElementById('flt-fuel-pct-label');
      if (lbl) lbl.textContent = `${e.target.value}%`;
    });
    document.getElementById('flt-fuel-slider')?.addEventListener('change', () => {
      syncTarget();
      UI.renderCurrentView();
    });

    document.getElementById('flt-mission-select')?.addEventListener('change', (e) => {
      syncTarget();
      st.attackChoice = st.fleetMission === 'attack' && ownColony ? {generation:UI._ordinaryEntryGeneration,key:targetKey()} : null;
      if (e.target.value==='raid' || raiding) {
        st.fleetSelection={};
        st.fleetHangarIds=[];
        st.fleetCargo={metal:0,crystal:0,deuterium:0};
      }
      if (e.target.value === 'explore') st.fleetTarget.p = 16;
      UI.renderCurrentView();
    });

    ['flt-target-g', 'flt-target-s', 'flt-target-p', 'flt-explore-hours'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', () => {
        syncTarget();
        UI.renderCurrentView();
      });
    });

    viewport.querySelector('#gal-target-load')?.addEventListener('click', async () => {
      syncTarget();
      const select = viewport.querySelector('#gal-target');
      try {
        const targets = await window.__UniversumMPModules.listGalatticaTargets(uni.id, { ...st.fleetTarget });
        select.replaceChildren(new Option(targets.length ? 'Seleziona nome e proprietario' : 'Nessuna Galattica nemica', ''));
        for (const target of targets) select.add(new Option(target.name + ' — ' + target.owner, target.id));
      } catch (error) { UI.toast(error.message, 'error'); }
    });
    let launching = false;
    const button = document.getElementById('btn-launch-fleet');
    button?.addEventListener('click', async () => {
      if (launching || UI.blockPendingMutation(uni)) return;
      syncTarget();
      if (!st.fleetMission || !hasSelectedShips) return;
      launching = true;
      try {
        let missionObj;
        const opts = {
          targetGalatticaId: viewport.querySelector('#gal-target')?.value,
          blackHole: st.fleetBlackHole,
          fuelPercent: st.fleetFuelPercent,
          ...(flightStats.ordinary ? {expectedFlightStats:{durationSec:flightStats.durationSec,
            fuelCost:flightStats.fuelCost,capacity:flightStats.capacity,
            holdDurationSec:flightStats.holdDurationSec || 0,holdFuelCost,
            ...((invictusSelected>0 || Number(st.fleetSelection.crepuscolo)>0) ? {jumpFuel:invictusJumpFuel} : {})}} : {}),
          exploreHours: st.fleetExploreHours,
          ransom: st.fleetRansom,
          carrierIds: explicitCarriers.length && explicitCarriers.length===Math.floor(Number(st.fleetSelection.mothership)||0) ? explicitCarriers.slice() : null
        };

        const order = () => JSON.stringify([st.fleetTarget,st.fleetMission,st.fleetSelection,st.fleetCargo,
          st.fleetFuelPercent,st.fleetExploreHours,st.fleetBlackHole,st.fleetRansom,st.fleetHangarIds,
          viewport.querySelector('#gal-target')?.value]);
        const warning = UI.ownPlanetAttack(uni,st.fleetTarget,st.fleetMission);
        if (warning) {
          const signature = order(), generation = UI._ordinaryEntryGeneration;
          const uid = window.fbAuth?.currentUser?.uid, multiplayer = st.isMultiplayerMode;
          if (!await UI.confirmOwnPlanetAttack(warning)) return;
          const current = UI.ownPlanetAttack(uni,st.fleetTarget,st.fleetMission);
          if (!button.isConnected || UI.state.currentUniverse!==uni || st.currentView!=='fleet' ||
              UI.getActivePlanet()!==planet || generation!==UI._ordinaryEntryGeneration ||
              multiplayer!==st.isMultiplayerMode || uid!==window.fbAuth?.currentUser?.uid ||
              !current || current.id!==warning.id || order()!==signature || UI.blockPendingMutation(uni)) {
            UI.toast('Ordine cambiato: controlla la flotta prima di confermare.','info');
            return;
          }
        }
        if (st.isMultiplayerMode && window.UniversumMP?.launchOnlineFleet) {
          missionObj = await window.UniversumMP.launchOnlineFleet(
            uni,
            pIdx,
            st.fleetTarget,
            st.fleetMission,
            st.fleetSelection,
            st.fleetCargo,
            opts
          );
        } else if (Siege && typeof Siege.launchEnhancedFleet === 'function') {
          missionObj = Siege.launchEnhancedFleet(
            uni,
            pIdx,
            st.fleetTarget,
            st.fleetMission,
            st.fleetSelection,
            st.fleetCargo,
            opts
          );
          await window.UniversumDB.save(uni);
        } else {
          missionObj = Galaxy.launchFleet(
            uni,
            pIdx,
            st.fleetTarget,
            st.fleetMission,
            st.fleetSelection,
            st.fleetCargo,
            opts
          );
          await window.UniversumDB.save(uni);
        }

        if (UI.state.currentUniverse!==uni || UI.blockPendingMutation(uni)) return;
        st.fleetSelection = {};
        st.fleetHangarIds = [];
        st.fleetCargo = { metal: 0, crystal: 0, deuterium: 0 };
        UI.updateTopBarNumbers();
        UI.playSound('success');
        UI.toast(`Flotta inviata verso [${missionObj.targetCoords.g}:${missionObj.targetCoords.s}:${missionObj.targetCoords.p}]!`, 'success');
        UI.switchView('movements');
      } catch (err) {
        if (err.code==='flight-quote-changed') UI.renderCurrentView();
        UI.playSound('error');
        UI.toast(err.message, 'error');
      } finally { launching = false; }
    });
  };
})();
