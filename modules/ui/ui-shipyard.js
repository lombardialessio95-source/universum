/** UNIVERSUM / modules/ui/ui-shipyard.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';

  const UI = window.UniversumUI;


  // =========================================================
  // CANTIERE NAVALE & DIFESA
  // =========================================================
  UI.renderShipyardAndDefense = function (viewport) {
    const { escapeHTML, formatNum, formatDuration, svgIcon, resIconTag, artTag } = UI;
    const st = UI.state;
    const uni = st.currentUniverse;
    const Data = window.UniversumData;
    const Engine = window.UniversumEngine;
    const pIdx = UI.getActivePlanetIndex();
    const planet = UI.getActivePlanet();
    const isCreative = uni.creativeMode && !st.isMultiplayerMode;
    const isDef = st.shipyardTab === 'defense';

    const dict = isDef ? Data.DEFENSES : Data.SHIPS;
    const ownedMap = isDef ? planet.defenses : planet.fleet;

    const silo = isDef && window.UniversumMissiles?.storage(planet);
    const cards = Object.values(dict).filter((u) => isDef || u.specialConstruction !== 'bacino').map((u) => {
      const owned = Number(ownedMap[u.id] || 0);
      const specialist = window.UniversumServices?.ids.includes(u.id);
      const cost = specialist ? window.UniversumServices.quote(uni,u.id,1).cost : Engine.getUnitCostAdjusted(planet, u.id, isDef);
      const req = Data.checkRequirements(u.requirements, planet, uni, false);
      const unitSec = Engine.getSingleUnitTime(uni, planet, u.id, isDef);

      const maxByM = cost.metal > 0 ? Math.floor(planet.resources.metal / cost.metal) : 999999;
      const maxByC = cost.crystal > 0 ? Math.floor(planet.resources.crystal / cost.crystal) : 999999;
      const maxByD = cost.deuterium > 0 ? Math.floor(planet.resources.deuterium / cost.deuterium) : 999999;
      let maxAffordable = isCreative ? 100 : Math.max(0, Math.min(maxByM, maxByC, maxByD, u.maxCount ? 1 : 99999));

      if (specialist) {
        maxAffordable = window.UniversumServices.quote(uni,u.id,1).free;
        while (maxAffordable && !isCreative && Object.entries(window.UniversumServices.quote(uni,u.id,maxAffordable).cost)
          .some(([k,v])=>planet.resources[k]<v)) maxAffordable--;
      }
      const spaces = u.siloSlots ? Math.floor(silo.free/u.siloSlots) : 99999;
      maxAffordable=Math.min(maxAffordable,spaces);
      const quantityMax = Math.max(1,Math.min(u.maxCount || 99999,spaces));
      return `
        <div class="glass-panel" style="padding:14px; display:flex; flex-direction:column; gap:10px;">
          <div style="display:flex; gap:12px; align-items:flex-start;">
            ${artTag(u.id, 'unit-art', u.name)}
            <div style="flex:1; min-width:0;">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; margin-bottom:4px;">
                <strong style="font-size:1.05rem;">${escapeHTML(u.name)}</strong>
                <span class="badge badge-green">${u.siloSlots?'Nel silo':'In orbita'}: ${formatNum(owned)}</span>
              </div>
              <p class="text-muted" style="font-size:0.86rem;">${escapeHTML(u.description)}</p>
            </div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:10px; font-size:0.84rem; color:var(--res-crystal);">
            <span style="display:inline-flex; align-items:center;">${svgIcon('sword')} ${formatNum(u.attack)}</span>
            <span style="display:inline-flex; align-items:center;">${svgIcon('shield')} ${formatNum(u.shield)}</span>
            <span style="display:inline-flex; align-items:center;">${svgIcon('hull')} ${formatNum(u.hull)}</span>
            ${u.cargo > 0 ? `<span style="display:inline-flex; align-items:center;">${svgIcon('cargo')} ${formatNum(u.cargo)}</span>` : ''}
          </div>
          ${!req.met && !isCreative ? `<div style="color:#ff5252; font-size:0.85rem;">${svgIcon('lock')} Richiede: ${escapeHTML(req.missing.join(', '))}</div>` : ''}
          <div style="display:flex; flex-wrap:wrap; gap:10px; font-size:0.88rem; font-weight:700;">
            ${cost.metal > 0 ? `<span class="cost-item text-metal">${resIconTag('metal')} ${formatNum(cost.metal)}</span>` : ''}
            ${cost.crystal > 0 ? `<span class="cost-item text-crystal">${resIconTag('crystal')} ${formatNum(cost.crystal)}</span>` : ''}
            ${cost.deuterium > 0 ? `<span class="cost-item text-deuterium">${resIconTag('deuterium')} ${formatNum(cost.deuterium)}</span>` : ''}
            <span style="display:inline-flex; align-items:center;">${svgIcon('clock')} ${isCreative ? '<strong class="text-metal">ISTANTANEO (0s)</strong>' : formatDuration(unitSec)}</span>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin-top:auto;">
            <input type="number" inputmode="numeric" class="form-control unit-qty-input" data-uid="${u.id}" min="1" max="${quantityMax}" value="1" aria-label="Quantità da produrre" style="width:84px; text-align:center;">
            ${[1, 10, 100].filter(qty => qty <= quantityMax).map(qty =>
              `<button type="button" class="btn btn-ghost btn-sm btn-qty-preset" data-uid="${u.id}" data-qty="${qty}" aria-label="Imposta quantità: ${qty}">${qty}</button>`
            ).join('')}
            <button type="button" class="btn btn-blue btn-sm btn-qty-max" data-uid="${u.id}" data-max="${maxAffordable}">MAX</button>
          </div>
          <button type="button" class="btn btn-green btn-produce-unit" data-uid="${u.id}" ${(!spaces || (!req.met && !isCreative)) ? 'disabled' : ''}>
            ${spaces ? 'PRODUCI UNITÀ' : 'SILO PIENO'}
          </button>
          ${u.siloSlots && owned ? `<button type="button" class="btn btn-ghost btn-sm" data-scrap="${u.id}">Smantella scorte</button>` : ''}
        </div>
      `;
    }).join('');

    viewport.innerHTML = `
      <div style="display:flex; gap:10px; margin-bottom:14px;">
        <button type="button" id="tab-btn-ships" class="btn ${!isDef ? 'btn-blue' : 'btn-ghost'}" style="flex:1;">${svgIcon('rocket')} CANTIERE NAVALE</button>
        <button type="button" id="tab-btn-defense" class="btn ${isDef ? 'btn-blue' : 'btn-ghost'}" style="flex:1;">${svgIcon('shield')} DIFESA PLANETARIA</button>
      </div>
      ${silo ? `<section class="glass-panel" style="padding:14px;margin-bottom:12px">
        <strong>Silo missilistico · ${silo.used}/${silo.capacity} posti occupati</strong>
        ${silo.used > silo.capacity ? '<p class="text-muted">Le scorte oltre la capienza sono conservate. Per costruire altri missili, amplia il silo o libera posti.</p>' : ''}
        <p>${silo.queued} posti in coda · ${silo.free} liberi · Gittata ${window.UniversumMissiles.range(uni.researches)} sistemi</p>
        <p class="text-muted">Antibalistico 1 posto · Interplanetario 2 posti. Usa Galassia → Bombarda per lanciare.</p>
      </section>` : ''}
      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(min(100%, 310px), 1fr)); gap:12px;">
        ${cards}
      </div>
    `;

    viewport.querySelectorAll('[data-scrap]').forEach(btn=>btn.addEventListener('click',()=>UI.missileOrder(uni,planet,btn.dataset.scrap)));
    document.getElementById('tab-btn-ships')?.addEventListener('click', () => {
      st.shipyardTab = 'ships';
      UI.switchView('shipyard');
    });
    document.getElementById('tab-btn-defense')?.addEventListener('click', () => {
      st.shipyardTab = 'defense';
      UI.switchView('defense');
    });

    viewport.querySelectorAll('.btn-qty-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inp = viewport.querySelector(`.unit-qty-input[data-uid="${btn.dataset.uid}"]`);
        if (!inp) return;
        inp.value = btn.dataset.qty;
      });
    });

    viewport.querySelectorAll('.btn-qty-max').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inp = viewport.querySelector(`.unit-qty-input[data-uid="${btn.dataset.uid}"]`);
        if (!inp) return;
        const id = btn.dataset.uid;
        if (window.UniversumServices?.ids.includes(id)) {
          let qty = window.UniversumServices.quote(uni,id,1).free;
          while (!isCreative && qty && Object.entries(window.UniversumServices.quote(uni,id,qty).cost).some(([k,n])=>planet.resources[k]<n)) qty--;
          inp.value = Math.max(1,qty);
        } else inp.value = Math.max(1, Number(btn.dataset.max) || 1);
      });
    });

    viewport.querySelectorAll('.btn-produce-unit').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (UI.blockPendingMutation(uni)) return;
        const uid = btn.dataset.uid;
        const inp = viewport.querySelector(`.unit-qty-input[data-uid="${uid}"]`);
        const qty = Math.max(1, Math.floor(Number(inp?.value) || 1));
        try {
          const res = Engine.buildUnits(uni, pIdx, uid, qty, isDef);
          await UI.persistUniverseState();
          if (res.workId && UI.state.currentUniverse !== uni) return;
          UI.updateTopBarNumbers();
          UI.renderCurrentView();
          if (res.workId && planet.shipyardQueue.some(lot =>
            lot.workId === res.workId && window.UniversumHangars.isUnconfirmedBirth(planet,lot))) {
            UI.toast('Ordine Nave Madre in attesa di conferma dal server.', 'info');
            return;
          }
          UI.playSound(res.instant ? 'complete' : 'click');
          UI.toast(res.instant ? `${qty} unità pronte in orbita!` : `Produzione di ${qty} unità avviata.`, 'success');
        } catch (err) {
          UI.playSound('error');
          UI.toast(err.message, 'error');
        }
      });
    });
  };


  UI.refreshAffordabilityButtons = function () {
    const st = UI.state;
    const uni = st.currentUniverse;
    if (!uni || !['buildings', 'research', 'shipyard', 'defense'].includes(st.currentView)) return;
    const planet = UI.getActivePlanet();
    if (!planet) return;
    const Data = window.UniversumData;
    const Engine = window.UniversumEngine;
    const isCreative = uni.creativeMode && !st.isMultiplayerMode;
    const res = planet.resources || {};

    const setDisabled = (btn, disabled) => {
      if (btn.disabled !== disabled) btn.disabled = disabled;
    };
    if (st.currentView === 'buildings') {
      const prodNow = Engine.getPlanetProduction(planet, uni);
      const put = (id,value) => {
        const el=document.getElementById(id);
        if (el && el.textContent!==value) el.textContent=value;
        return el;
      };
      put('building-energy-produced',UI.formatNum(prodNow.energyProduced));
      put('building-energy-consumed',UI.formatNum(prodNow.energyConsumed));
      const balance=put('building-energy-balance',(prodNow.energyBalance>=0?'+':'')+UI.formatNum(prodNow.energyBalance));
      if (balance) balance.style.color=prodNow.energyBalance>=0?'var(--btn-green)':'#ff5252';
      document.querySelectorAll('.btn-build-structure').forEach((btn) => {
        const b = Data.BUILDINGS[btn.dataset.bid];
        if (!b) return;
        const curLv = Number(planet.buildings?.[b.id] || 0);
        const cost = Data.getBuildingCost(b.id, curLv + 1, false);
        const req = Data.checkRequirements(b.requirements, planet, uni, false);
        const energyDelta = UI.buildingEnergyDelta(uni,planet,b.id,curLv);
        const energyOk = isCreative || energyDelta >= 0 || (prodNow.energyBalance + energyDelta) >= 0;
        document.querySelector(`[data-energy-warning="${b.id}"]`)?.classList.toggle('hidden',energyOk);
        const canBuild = isCreative || (req.met && energyOk && res.metal >= cost.metal && res.crystal >= cost.crystal && res.deuterium >= cost.deuterium && (planet.buildQueue || []).length === 0 && (!b.maxLevel || curLv < b.maxLevel));
        setDisabled(btn, !canBuild);
      });
      return;
    }
    if (st.currentView === 'research') {
      document.querySelectorAll('.btn-start-research').forEach((btn) => {
        const r = Data.RESEARCHES[btn.dataset.rid];
        if (!r) return;
        const curLv = Data.getResearchLevel(uni, planet, r.id);
        const cost = Data.getResearchCost(r.id, curLv + 1);
        const req = Data.checkRequirements(r.requirements, planet, uni, false);
        const canResearch = isCreative || (req.met && res.metal >= cost.metal && res.crystal >= cost.crystal && res.deuterium >= cost.deuterium && !(r.scope === 'planetary' ? planet.localResearchQueue : uni.researchQueue));
        setDisabled(btn, !canResearch || Boolean(r.maxLevel && curLv >= r.maxLevel));
      });
      return;
    }

    const isDef = st.shipyardTab === 'defense';
    const dict = isDef ? Data.DEFENSES : Data.SHIPS;
    document.querySelectorAll('.btn-produce-unit').forEach((btn) => {
      const u = dict[btn.dataset.uid];
      if (!u) return;
      const req = Data.checkRequirements(u.requirements, planet, uni, false);
      setDisabled(btn, (!isCreative && !req.met) || Boolean(u.siloSlots && window.UniversumMissiles.storage(planet).free<u.siloSlots));
    });
    document.querySelectorAll('.btn-qty-max').forEach((btn) => {
      const u = dict[btn.dataset.uid];
      if (!u) return;
      if (window.UniversumServices?.ids.includes(u.id)) return;
      const cost = Engine.getUnitCostAdjusted(planet, u.id, isDef);
      const maxBy = (v, c) => (c > 0 ? Math.floor(v / c) : 999999);
      const limit=u.siloSlots ? Math.floor(window.UniversumMissiles.storage(planet).free/u.siloSlots) : 99999;
      const max = String(Math.min(limit,isCreative ? 100 : Math.max(0, Math.min(maxBy(res.metal, cost.metal), maxBy(res.crystal, cost.crystal), maxBy(res.deuterium, cost.deuterium), u.maxCount ? 1 : 99999))));
      if (btn.dataset.max !== max) btn.dataset.max = max;
    });
  };
})();
