/** UNIVERSUM / modules/ui/ui-moon.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';

  const UI = window.UniversumUI;


  // =========================================================
  // LUNA / BACINO / GALATTICA SUL PIANETA
  // =========================================================
  UI.renderMoon = function (viewport) {
    const { escapeHTML, formatNum, formatDuration, svgIcon, resIconTag, artTag } = UI;
    const st = UI.state;
    const uni = st.currentUniverse;
    const Data = window.UniversumData;
    const Engine = window.UniversumEngine;
    const Galaxy = window.UniversumGalaxy;
    const pIdx = UI.getActivePlanetIndex();
    const planet = UI.getActivePlanet();
    const isCreative = uni.creativeMode && !st.isMultiplayerMode;

    const galHere = Galaxy.findGalatticaAt ? Galaxy.findGalatticaAt(uni, planet.coords) : null;
    if (galHere) {
      viewport.innerHTML = _renderGalatticaPanelHTML(galHere, planet, null);
      _bindGalatticaPanelHandlers(viewport, galHere);
      return;
    }

    if (planet.galatticaOrigin && !planet.moon && !planet.bacinoSpaziale) {
      viewport.innerHTML = `
        <div class="glass-panel" style="padding:20px; text-align:center;">
          <div style="display:flex; justify-content:center; margin-bottom:10px;">${artTag('galattica', 'unit-art', 'Galattica')}</div>
          <h2 style="font-size:1.15rem; color:var(--res-crystal); margin-bottom:8px;">SLOT ORBITALE CONSUMATO SU ${escapeHTML(planet.name)}</h2>
          <p class="text-muted">Il Bacino è diventato una Galattica: questo pianeta non ha più uno slot orbitale (niente Luna né Bacino).</p>
        </div>
      `;
      return;
    }

    if (!planet.moon && planet.bacinoSpaziale) {
      const def = Data.BACINO_SPAZIALE;
      const b = planet.bacinoSpaziale;
      const missing = Engine.getBacinoMissingForDay(planet);
      const daysRemaining = Math.max(0, def.totalDays - (Number(b.daysPaid) || 0));
      const statusLabel = b.status === 'active' ? 'Attivo' : (b.status === 'stopped' ? 'Fermato' : 'In costruzione');
      const pct = Math.min(100, Math.floor(((Number(b.daysPaid) || 0) / def.totalDays) * 100));
      const invDef = Data.INVICTUS;
      const invCounts = Galaxy.getInvictusCount(planet, uni);
      const invMissing = Engine.getInvictusMissingForDay(planet);
      const invictusHtml = b.status === 'active' ? `
          <div style="margin-top:14px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.12);">
            <p class="bacino-art-line">${artTag('invictus', 'unit-art-sm bacino-art', 'Invictus')}<span><strong>INVICTUS</strong> · Attive: <strong>${invCounts.active}</strong> · In costruzione: <strong>${invCounts.building}</strong> · Totale: <strong>${invCounts.total} / ${invDef.maxPerBacino}</strong></span></p>
            ${(b.invictusConstructions || []).map((c, i) => `<p class="text-muted" style="margin-bottom:6px;">Costruzione ${i + 1}: ${c.status === 'stopped' ? 'Fermato' : 'In costruzione'} · Giorni ${Number(c.daysPaid) || 0} / ${invDef.totalDays} · Mancanti oggi: ${formatNum(invMissing.metal)} M · ${formatNum(invMissing.crystal)} C · ${formatNum(invMissing.deuterium)} D</p>`).join('')}
            <p class="text-muted" style="margin-bottom:10px;">Costruzione: ${invDef.totalDays} giorni reali, rata ${formatNum(invDef.dailyCost.metal)} M / ${formatNum(invDef.dailyCost.crystal)} C / ${formatNum(invDef.dailyCost.deuterium)} D al giorno.</p>
            <button type="button" id="btn-start-invictus" class="btn btn-blue" ${invCounts.total >= invDef.maxPerBacino || b.raiderConstruction ? 'disabled' : ''}>COSTRUISCI INVICTUS</button>
          </div>` : '';

      const crepDef = Data.CREPUSCOLO;
      const crep = b.crepuscolo;
      const crepMissing = Engine.getCrepuscoloMissingForDay(planet);
      const isVuoto = b.status === 'active' && Galaxy.isBacinoVuoto(planet, uni);
      const limboHere = uni.crepuscoloLimbo && uni.planets[0] && uni.planets[0].id === planet.id;

      // === M2: immagine Crepuscolo dinamica in base allo stato ===
      const crepuscoloArtId = limboHere
        ? 'crepuscoloLimbo'
        : (crep && (crep.status === 'repairing' || crep.status === 'building'))
          ? 'crepuscoloRepair'
          : 'crepuscolo';

      const crepuscoloHtml = b.status === 'active' ? `
          <div style="margin-top:14px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.12);">
            <p class="bacino-art-line">${artTag(crepuscoloArtId, 'unit-art-sm bacino-art', 'Crepuscolo degli Dei')}<span><strong>CREPUSCOLO DEGLI DEI</strong> · Bacino: <strong>${isVuoto ? 'VUOTO (attualmente libero)' : 'non vuoto'}</strong>${limboHere ? ' · <strong>LIMBO su questo pianeta madre</strong>' : ''}</span></p>
            ${crep ? `<p class="text-muted" style="margin-bottom:8px;">Stato: <strong>${escapeHTML(crep.status)}</strong>${crep.status !== 'active' ? ` · Giorni ${Number(crep.daysPaid) || 0} / ${Number(crep.daysTotal) || crepDef.buildDays} · Mancanti oggi: ${formatNum(crepMissing.metal)} M · ${formatNum(crepMissing.crystal)} C · ${formatNum(crepMissing.deuterium)} D` : ' · Operativa'}</p>` : '<p class="text-muted" style="margin-bottom:8px;">Nessuna Crepuscolo legata a questo Bacino.</p>'}
            ${!crep && isVuoto ? `<p class="text-muted" style="margin-bottom:10px;">Costruzione: ${crepDef.buildDays} giorni reali, rata ${formatNum(crepDef.dailyCost.metal)} M / ${formatNum(crepDef.dailyCost.crystal)} C / ${formatNum(crepDef.dailyCost.deuterium)} D al giorno. Max 1 per impero.</p><button type="button" id="btn-start-crepuscolo" class="btn btn-creative">COSTRUISCI CREPUSCOLO DEGLI DEI</button>` : ''}
            ${!crep && !isVuoto ? '<p class="text-muted">Costruzione Crepuscolo disponibile solo in un Bacino attualmente libero.</p>' : ''}
          </div>` : '';

      const galDef = Data.GALATTICA;
      const galReq = Data.checkRequirements(galDef.requirements, planet, uni, false);
      const galMissing = Engine.getGalatticaMissingForDay(planet);
      const galProject = b.galatticaConstruction;

      // === M3: immagine Galattica nel pannello Bacino ===
      const galatticaHtml = b.status === 'active' ? `
          <div style="margin-top:14px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.12);">
            <p class="bacino-art-line">${artTag('galattica', 'unit-art-sm bacino-art', 'Galattica')}<span><strong>GALATTICA</strong> · Totali impero: <strong>${Galaxy.getGalatticaCount(uni)} / ${galDef.maxPerEmpire}</strong></span></p>
            ${galProject ? `<p class="text-muted">Costruzione Galattica: ${galProject.status === 'stopped' ? 'Fermato' : 'In costruzione'} · Giorni ${Number(galProject.daysPaid) || 0} / ${galDef.buildDays} · Mancanti oggi: ${formatNum(galMissing.metal)} M · ${formatNum(galMissing.crystal)} C · ${formatNum(galMissing.deuterium)} D</p>` : `
              ${!galReq.met ? `<p style="color:#ff5252; margin-bottom:8px;">Requisiti mancanti: ${escapeHTML(galReq.missing.join(', '))}</p>` : ''}
              <p class="text-muted" style="margin-bottom:10px;">Costruzione: ${galDef.buildDays} giorni reali, rata ${formatNum(galDef.dailyCost.metal)} M / ${formatNum(galDef.dailyCost.crystal)} C / ${formatNum(galDef.dailyCost.deuterium)} D. Al termine prende il posto del Bacino. Richiede Bacino senza navi legate.</p>
              <button type="button" id="btn-start-galattica" class="btn btn-creative" ${!galReq.met || b.raiderConstruction ? 'disabled' : ''}>COSTRUISCI GALATTICA</button>`}
          </div>` : '';

      const raidDock = window.__UniversumGalaxyModules;
      const raiderUnit = Data.SHIPS.raider;
      const raiderLot = b.raiderConstruction;
      const raiderReq = raiderUnit && Data.checkRequirements(raiderUnit.requirements,planet,uni,false);
      const raiderBusy = raidDock?.isRaiderDockBusy?.(planet);
      const raiderReady = Boolean(!raiderBusy && (uni.creativeMode || raiderReq?.met));
      const raidersHtml = b.status === 'active' && raiderUnit ? `
        <div style="margin-top:14px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.12);">
          <p class="bacino-art-line">${artTag('raider', 'unit-art-sm bacino-art', 'Razziatore')}<span><strong>RAZZIATORI</strong> · Operativi in orbita: <strong>${formatNum(planet.fleet?.raider || 0)}</strong></span></p>
          ${raiderLot ? `<p class="text-muted">Lotto di ${formatNum(raiderLot.count)} · <span class="live-timer" data-end="${Number(raiderLot.endAt) || 0}">${UI.formatDuration(Math.max(0,Math.ceil((raiderLot.endAt-Date.now())/1000)))}</span></p>` : `
            ${raiderBusy ? '<p class="text-muted">Il Bacino è già impegnato.</p>' : ''}
            ${!uni.creativeMode && !raiderReq.met ? `<p class="text-muted">Requisiti mancanti: ${escapeHTML(raiderReq.missing.join(', '))}</p>` : ''}
            <p class="text-muted">Costo unitario: ${formatNum(raiderUnit.cost.metal)} M · ${formatNum(raiderUnit.cost.crystal)} C.</p>
            <form id="raider-dock-order">
              <label for="raider-dock-quantity">Quantità</label>
              <input id="raider-dock-quantity" name="quantity" type="number" class="form-control" min="1" step="1" value="1" required ${raiderReady ? '' : 'disabled'}>
              <button type="submit" class="btn btn-blue" ${raiderReady ? '' : 'disabled'}>COSTRUISCI RAZZIATORI</button>
            </form>`}
        </div>` : '';

      const bacinoArtId = b.status === 'stopped' ? 'bacinoSpazialeStopped' : b.status === 'building' ? 'bacinoSpazialeBuilding' : 'bacinoSpaziale';
      viewport.innerHTML = `
        <div class="glass-panel" style="padding:20px;">
          <div class="bacino-art-line">${artTag(bacinoArtId, 'unit-art bacino-structure-art', 'Bacino Spaziale')}<h2 style="font-size:1.15rem; color:var(--res-crystal); margin-bottom:8px;">BACINO SPAZIALE SU ${escapeHTML(planet.name)}</h2></div>
          <p style="margin-bottom:10px;">Stato: <strong>${statusLabel}</strong> · Giorni: <strong>${Number(b.daysPaid) || 0} / ${def.totalDays}</strong> · Rimasti: <strong>${daysRemaining}</strong></p>
          <div style="height:10px; background:rgba(255,255,255,0.12); border-radius:6px; overflow:hidden; margin-bottom:12px;">
            <div style="height:100%; width:${pct}%; background:var(--res-crystal);"></div>
          </div>
          ${b.status === 'active'
            ? '<p class="text-muted">Bacino operativo: occupa lo slot orbitale al posto della Luna. Distruggibile solo con missione Distruzione Luna/Bacino (Morte Nera); se distrutto si forma una Luna.</p>'
            : `<p style="margin-bottom:8px;">Rata giornaliera: <span class="cost-item text-metal">${resIconTag('metal')} ${formatNum(def.dailyCost.metal)}</span> <span class="cost-item text-crystal">${resIconTag('crystal')} ${formatNum(def.dailyCost.crystal)}</span> <span class="cost-item text-deuterium">${resIconTag('deuterium')} ${formatNum(def.dailyCost.deuterium)}</span></p>
               <p class="text-muted">Risorse mancanti per il giorno corrente: ${formatNum(missing.metal)} M · ${formatNum(missing.crystal)} C · ${formatNum(missing.deuterium)} D${b.status === 'stopped' ? ' — cantiere fermato, il giorno non viene conteggiato finché la rata non è coperta.' : ''}</p>`}
          ${invictusHtml}
          ${crepuscoloHtml}
          ${galatticaHtml}
          ${raidersHtml}
        </div>
      `;
      document.getElementById('raider-dock-order')?.addEventListener('submit',async event=>{
        event.preventDefault();
        if (UI.blockPendingMutation(uni)) return;
        const form=event.currentTarget;
        const button=form.querySelector('button');
        if (button.disabled) return;
        button.disabled=true;
        try {
          const qty=Number(form.elements.quantity.value);
          let result;
          if (st.isMultiplayerMode) {
            const build=window.__UniversumMPModules?.buildOnlineRaiders;
            if (typeof build!=='function') throw Error('Costruzione online non disponibile.');
            result=await build(uni,pIdx,qty);
          } else {
            result=raidDock.startRaiderConstruction(uni,pIdx,qty);
            await UI.persistUniverseState();
          }
          if (st.currentUniverse!==uni) return;
          UI.updateTopBarNumbers();
          UI.renderCurrentView();
          UI.playSound('complete');
          UI.toast(result.instant ? 'Razziatori pronti.' : 'Lotto di Razziatori avviato.', 'success');
        } catch (error) {
          UI.playSound('error');
          UI.toast(error.message, 'error');
          button.disabled=false;
        }
      });
      document.getElementById('btn-start-galattica')?.addEventListener('click', async () => {
        if (UI.blockPendingMutation(uni)) return;
        try {
          const res = Galaxy.startGalatticaConstruction(uni, pIdx);
          await UI.persistUniverseState();
          UI.updateTopBarNumbers();
          UI.renderCurrentView();
          UI.playSound('complete');
          UI.toast(res.instant ? 'Galattica completata: ha preso il posto del Bacino!' : 'Costruzione Galattica avviata: 100 giorni reali a rate giornaliere.', 'success');
        } catch (err) {
          UI.playSound('error');
          UI.toast(err.message, 'error');
        }
      });
      document.getElementById('btn-start-crepuscolo')?.addEventListener('click', async () => {
        if (UI.blockPendingMutation(uni)) return;
        try {
          const res = Galaxy.startCrepuscoloConstruction(uni, pIdx);
          await UI.persistUniverseState();
          UI.updateTopBarNumbers();
          UI.renderCurrentView();
          UI.playSound('complete');
          UI.toast(res.instant ? 'Crepuscolo degli Dei operativa!' : 'Costruzione Crepuscolo avviata: 100 giorni reali a rate giornaliere.', 'success');
        } catch (err) {
          UI.playSound('error');
          UI.toast(err.message, 'error');
        }
      });
      document.getElementById('btn-start-invictus')?.addEventListener('click', async () => {
        if (UI.blockPendingMutation(uni)) return;
        try {
          const res = Galaxy.startInvictusConstruction(uni, pIdx);
          await UI.persistUniverseState();
          UI.updateTopBarNumbers();
          UI.renderCurrentView();
          UI.playSound('complete');
          UI.toast(res.instant ? 'Invictus pronta al Bacino!' : 'Costruzione Invictus avviata: 20 giorni reali a rate giornaliere.', 'success');
        } catch (err) {
          UI.playSound('error');
          UI.toast(err.message, 'error');
        }
      });
      return;
    }

    if (!planet.moon) {
      const cost = Galaxy.getMoonCreationCost(uni);
      const bDef = Data.BACINO_SPAZIALE;
      const bacinoReq = Data.getBacinoStartRequirements(uni, planet);
      viewport.innerHTML = `
        <div class="glass-panel" style="padding:20px; text-align:center;">
          <div style="margin-bottom:12px; display:flex; justify-content:center;">${artTag('lunarBase', 'unit-art', 'Base Lunare')}</div>
          <h2 style="font-size:1.15rem; color:var(--res-crystal); margin-bottom:8px;">NESSUNA LUNA IN ORBITA SU ${escapeHTML(planet.name)}</h2>
          <p class="text-muted" style="margin-bottom:14px;">${uni.creativeMode && !st.isMultiplayerMode ? 'Modalità Creativa: creazione diretta della Luna.' : 'In modalità Normale la Luna può nascere da un grande scontro orbitale. Vai in Commercio e BOT e ingaggia il Mercante di Lune: consuma la flotta stazionata e 1.000.000 di Deuterio, senza toccare difese o pianeta.'}</p>
          ${uni.creativeMode && !st.isMultiplayerMode ? `<div style="margin-bottom:16px; font-weight:700; display:flex; justify-content:center; flex-wrap:wrap; gap:12px;">
            <span class="cost-item text-metal">${resIconTag('metal')} ${formatNum(cost.metal)}</span>
            <span class="cost-item text-crystal">${resIconTag('crystal')} ${formatNum(cost.crystal)}</span>
            <span class="cost-item text-deuterium">${resIconTag('deuterium')} ${formatNum(cost.deuterium)}</span>
          </div>
          <button type="button" id="btn-create-moon" class="btn btn-green">${svgIcon('moon')} CREA LUNA ORA</button>` : `<button type="button" id="btn-go-moon-merchant" class="btn btn-blue">${svgIcon('moon')} VAI AL MERCANTE DI LUNE</button>`}
          <div style="margin-top:18px; padding-top:14px; border-top:1px solid rgba(255,255,255,0.12);">
            <p class="text-muted" style="margin-bottom:10px;">Oppure, al posto della Luna: Bacino Spaziale in ${bDef.totalDays} giorni reali, rate di ${formatNum(bDef.dailyCost.metal)} M / ${formatNum(bDef.dailyCost.crystal)} C / ${formatNum(bDef.dailyCost.deuterium)} D al giorno (totale ${formatNum(bDef.totalCost.metal)} M / ${formatNum(bDef.totalCost.crystal)} C / ${formatNum(bDef.totalCost.deuterium)} D).</p>
            ${!isCreative && !bacinoReq.met ? `<p style="color:var(--btn-red);font-size:0.87rem;margin-bottom:10px">${svgIcon('lock')} Requisiti mancanti: ${escapeHTML(bacinoReq.missing.join(', '))}</p>` : ''}
            <button type="button" id="btn-start-bacino" class="btn btn-blue" ${!isCreative && !bacinoReq.met ? 'disabled' : ''}>AVVIA BACINO SPAZIALE</button>
          </div>
        </div>
      `;

      document.getElementById('btn-go-moon-merchant')?.addEventListener('click', () => UI.switchView('diplomacy'));
      document.getElementById('btn-create-moon')?.addEventListener('click', async () => {
        if (UI.blockPendingMutation(uni)) return;
        try {
          Galaxy.createMoon(uni, pIdx);
          await UI.persistUniverseState();
          UI.refreshPlanetSelector();
          UI.updateTopBarNumbers();
          UI.renderCurrentView();
          UI.playSound('complete');
          UI.toast('Nuova Luna stabilizzata in orbita!', 'success');
        } catch (err) {
          UI.playSound('error');
          UI.toast(err.message, 'error');
        }
      });
      document.getElementById('btn-start-bacino')?.addEventListener('click', async () => {
        if (UI.blockPendingMutation(uni)) return;
        try {
          Galaxy.startBacinoSpaziale(uni, pIdx);
          await UI.persistUniverseState();
          UI.refreshPlanetSelector();
          UI.updateTopBarNumbers();
          UI.renderCurrentView();
          UI.playSound('complete');
          UI.toast('Cantiere Bacino Spaziale avviato: 20 giorni reali a rate giornaliere.', 'success');
        } catch (err) {
          UI.playSound('error');
          UI.toast(err.message, 'error');
        }
      });
      return;
    }

    const moon = planet.moon;
    const usedFields = Data.getMoonUsedFields(moon);
    const maxFields = Data.getMoonMaxFields(moon);
    const freeFields = Math.max(0, maxFields - usedFields);
    const lunarOrder = moon.buildQueue?.[0];
    const phalanxLevel=Number(moon.buildings?.sensorPhalanx || 0);
    const phalanxReady=isCreative || phalanxLevel>=1;
    const otherMoons = uni.planets
      .map((pl, i) => ({ pl, i }))
      .filter((item) => item.i !== pIdx && item.pl.moon);

    const gateStatus = moon=>{
      if (isCreative) return 'Disponibile in modalità Creativa';
      if (!(moon?.buildings?.jumpGate >= 1)) return 'Portale non costruito';
      const until=Number(moon.jumpGateCooldownUntil || 0);
      if (until<=Date.now()) return 'Pronto';
      return `Ricarica residua <span class="live-timer" data-end="${until}">${formatDuration(Math.ceil((until-Date.now())/1000))}</span>`;
    };

    viewport.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:14px;">
        <div class="glass-panel" style="padding:14px;">
          <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
            <div style="display:flex; align-items:center; gap:10px;">
              <h2 style="font-size:1.2rem; color:#fff; display:inline-flex; align-items:center; gap:6px;">${svgIcon('moon')} ${escapeHTML(moon.name || 'Luna')}</h2>
              <button type="button" id="btn-rename-moon" class="btn btn-blue btn-sm" style="min-width:44px; min-height:44px;">${svgIcon('edit')} Rinomina Luna</button>
            </div>
            <span class="badge badge-blue">Campi lunari · ${usedFields} occupati · ${maxFields} totali · ${freeFields} liberi</span>
          </div>
          ${lunarOrder ? `<p class="text-muted">In costruzione: ${escapeHTML(Data.MOON_BUILDINGS[lunarOrder.id]?.name || lunarOrder.id)} Lv.${Number(lunarOrder.targetLevel)}</p>` : ''}
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(305px, 1fr)); gap:12px;">
          ${Object.values(Data.MOON_BUILDINGS).map((mb) => {
            const curLv = Number(moon.buildings?.[mb.id] || 0);
            const nextLv = curLv + 1;
            const cost = Data.getBuildingCost(mb.id, nextLv, true);
            const maxed = mb.maxLevel && curLv >= mb.maxLevel;
            const canQueue = isCreative || (!lunarOrder && (mb.id === 'lunarBase' || freeFields > 0));
            const buildSec = maxed ? 0 : Engine.getBuildingBuildTime(uni, planet, mb.id, nextLv, true);
            return `
              <div class="glass-panel" style="padding:14px; display:flex; flex-direction:column; gap:10px;">
                <div style="display:flex; gap:12px; align-items:flex-start;">
                  ${artTag(mb.id, 'unit-art', mb.name)}
                  <div style="flex:1; min-width:0;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; margin-bottom:4px;">
                      <strong>${escapeHTML(mb.name)}</strong>
                      <span class="badge badge-blue">Lv.${curLv}</span>
                    </div>
                    <p class="text-muted" style="font-size:0.86rem;">${escapeHTML(mb.description)}</p>
                    ${mb.id === 'lunarBase' ? '<p class="text-muted">Per livello: +3 campi totali, 1 occupato dalla Base, +2 liberi netti.</p>' : ''}
                  </div>
                </div>
                ${curLv>0 ? `<button type="button" class="btn btn-ghost btn-sm" data-down="${mb.id}" data-down-level="${curLv}">DEPOTENZIA A LV.${curLv-1}</button>` : ''}
                ${maxed ? '<p class="text-muted">Livello massimo raggiunto.</p>' : `
                <div style="font-size:0.88rem; font-weight:700; display:flex; flex-wrap:wrap; gap:10px;">
                  <span class="cost-item text-metal">${resIconTag('metal')} ${formatNum(cost.metal)}</span>
                  <span class="cost-item text-crystal">${resIconTag('crystal')} ${formatNum(cost.crystal)}</span>
                  <span class="cost-item text-deuterium">${resIconTag('deuterium')} ${formatNum(cost.deuterium)}</span>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:auto;">
                  <span style="display:inline-flex; align-items:center;">${svgIcon('clock')} ${isCreative ? '<strong class="text-metal">ISTANTANEO (0s)</strong>' : formatDuration(buildSec)}</span>
                  <button type="button" class="btn btn-green btn-sm btn-build-moon" data-mbid="${mb.id}" ${canQueue ? '' : 'disabled'}>COSTRUISCI</button>
                </div>`}
              </div>
            `;
          }).join('')}
        </div>

        <div class="glass-panel" style="padding:14px;">
          <h3 style="font-size:1rem; color:var(--btn-gold); margin-bottom:8px;">Falange dei Sensori</h3>
          ${phalanxReady ? `<form id="moon-phalanx-form">
            <label for="phalanx-system">Sistema nella galassia ${planet.coords.g} · ±${isCreative ? 999 : 2*phalanxLevel} sistemi</label>
            <input id="phalanx-system" type="number" step="1" min="1" max="${Number(uni.systemsPerGalaxy || 250)}"
              class="form-control" value="${planet.coords.s}" required>
            <button type="submit" class="btn btn-blue">${svgIcon('radar')} Scansiona ${isCreative ? '' : '· 5.000 D'}</button>
          </form><div id="moon-phalanx-result" aria-live="polite"></div>` : '<p class="text-muted">Costruisci la Falange per scansionare i sistemi vicini.</p>'}
        </div>

        <div class="glass-panel" style="padding:14px;">
          <h3 style="font-size:1rem; color:var(--btn-gold); margin-bottom:8px;">PORTALE IPERSPAZIALE</h3>
          ${otherMoons.length === 0 ? '<p class="text-muted">Crea almeno un’altra Luna su una colonia per attivare i salti tra Portali.</p>' : `
            <div class="form-group">
              <label for="jumpgate-dest-select">Luna di destinazione</label>
              <select id="jumpgate-dest-select" class="form-control">
                ${otherMoons.map((m) => `<option value="${m.i}">${escapeHTML(m.pl.moon.name || 'Luna')} (${escapeHTML(m.pl.name)} [${m.pl.coords.g}:${m.pl.coords.s}:${m.pl.coords.p}])</option>`).join('')}
              </select>
            </div>
            <p class="text-muted">Origine · ${gateStatus(moon)}</p>
            <p class="text-muted" id="jumpgate-dest-status">Destinazione · ${gateStatus(otherMoons[0]?.pl.moon)}</p>
            <button type="button" id="btn-trigger-jumpgate" class="btn btn-creative" style="width:100%;">${svgIcon('bolt')} TELETRASPORTA LA FLOTTA ${isCreative ? '' : '· 10.000 D'}</button>
          `}
        </div>
      </div>
    `;

    document.getElementById('btn-rename-moon')?.addEventListener('click', () => UI.openRenameMoonModal(pIdx));

    UI.bindEconomySettings?.(viewport,uni,planet,true);
    viewport.querySelectorAll('.btn-build-moon').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (UI.blockPendingMutation(uni)) return;
        try {
          const res = Engine.startBuilding(uni, pIdx, btn.dataset.mbid, true);
          await UI.persistUniverseState();
          UI.updateTopBarNumbers();
          UI.renderCurrentView();
          UI.playSound(res.instant ? 'complete' : 'click');
          UI.toast(res.instant ? 'Struttura lunare completata!' : 'Costruzione lunare avviata.', 'success');
        } catch (err) {
          UI.playSound('error');
          UI.toast(err.message, 'error');
        }
      });
    });

    document.getElementById('moon-phalanx-form')?.addEventListener('submit',async event=>{
      event.preventDefault();
      const form=event.currentTarget, button=form.querySelector('button');
      if (button.disabled || UI.blockPendingMutation(uni)) return;
      const system=form.querySelector('input').valueAsNumber;
      const output=viewport.querySelector('#moon-phalanx-result');
      button.disabled=true;
      try {
        const scan=st.isMultiplayerMode
          ? await window.UniversumMP.scanOnlinePhalanx(uni,pIdx,planet.coords.g,system)
          : Galaxy.scanWithPhalanx(uni,pIdx,planet.coords.g,system);
        if (!st.isMultiplayerMode) await UI.persistUniverseState();
        if (st.currentUniverse!==uni || !output.isConnected) return;
        const {galaxy,system:scanned}=scan.system;
        output.innerHTML=`<p>Scansione [${galaxy}:${scanned}]</p>`+(scan.movements.length
          ? '<ul>'+scan.movements.map(({attackerName,targetCoords,arrivalTime})=>
            `<li>${escapeHTML(attackerName)} → [${targetCoords.g}:${targetCoords.s}:${targetCoords.p}] · `+
            `<span class="live-timer" data-end="${arrivalTime}">${formatDuration(Math.max(0,Math.ceil((arrivalTime-Date.now())/1000)))}</span></li>`).join('')+'</ul>'
          : '<p class="text-muted">Nessun movimento in arrivo rilevabile in questo sistema.</p>');
        UI.updateTopBarNumbers();
      } catch (error) {
        if (st.currentUniverse===uni) UI.toast(error.message,'error');
      } finally { button.disabled=false; }
    });

    document.getElementById('jumpgate-dest-select')?.addEventListener('change',event=>{
      const selected=uni.planets[Number(event.currentTarget.value)];
      viewport.querySelector('#jumpgate-dest-status').innerHTML='Destinazione · '+gateStatus(selected?.moon);
    });

    document.getElementById('btn-trigger-jumpgate')?.addEventListener('click', async (event) => {
      const button=event.currentTarget;
      if (button.disabled || UI.blockPendingMutation(uni)) return;
      button.disabled=true;
      try {
        const destIdx = Number(document.getElementById('jumpgate-dest-select').value);
        const res = st.isMultiplayerMode
          ? await window.UniversumMP.jumpOnlineMoon(uni,pIdx,destIdx)
          : Galaxy.useJumpGate(uni,pIdx,destIdx,planet.fleet);
        if (!st.isMultiplayerMode) await UI.persistUniverseState();
        if (st.currentUniverse!==uni) return;
        UI.updateTopBarNumbers();
        UI.renderCurrentView();
        UI.playSound('complete');
        UI.toast(`Salto iperspaziale completato: ${res.movedCount} navi teletrasportate!`, 'creative');
      } catch (err) {
        UI.playSound('error');
        UI.toast(err.message, 'error');
      } finally { button.disabled=false; }
    });
  };
})();
