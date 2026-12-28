/** UNIVERSUM / modules/ui/espionage.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';
  const UI = window.UniversumUI;


  // =========================================================
  // SPIONAGGIO & CALCOLATORE BATTAGLIA
  // =========================================================
  let archiveRequest = 0;
  UI.renderEspionageAndSim = async function (viewport) {
    const { escapeHTML, formatNum, svgIcon, artTag } = UI;
    const st = UI.state;
    const uni = st.currentUniverse;
    const Data = window.UniversumData;
    const reports = uni.spyReports || [];
    const ticket = ++archiveRequest;
    let scans = [];
    let failed = false;
    if (st.isMultiplayerMode) {
      let messages = uni.messages || [];
      if (window.UniversumMP?.getReports) {
        try {
          messages = await window.UniversumMP.getReports(uni.id, true);
        } catch {
          failed = true;
        }
        if (ticket !== archiveRequest || st.currentUniverse !== uni || st.currentView !== 'espionage') return;
      }
      scans = messages.filter(m => m.type === 'spy' && /^((Rapporto )?Spionaggio)\b/i.test(m.title || ''));
    }
    // Manual export only. Never copy titles, coordinates, owners or loss reports.
    const manual = (text) => {
      const clean=text.split(/ Intercettazione| Sonde perse:/)[0];
      if (!clean.startsWith('Risorse:')) return '';
      return `<details style="margin:8px 0;overflow-wrap:anywhere">
        <summary style="cursor:pointer">Dati per simulatori esterni · copia manuale</summary>
        <p>Solo difensore. Dati mancanti o non rilevati sono ignoti. Riparti da una scheda vuota.
        Unità esclusive e regole diverse possono rendere la stima parziale. Nessun invio automatico.</p>
        <textarea readonly aria-label="Riepilogo difensore" rows="6" style="width:100%;box-sizing:border-box">${escapeHTML('Difensore · dati mancanti ignoti\n'+clean)}</textarea>
        <button type="button" class="btn btn-blue btn-sm copy-spy">Copia riepilogo</button>
        <span role="status"></span>
        <a href="https://battlesim.logserver.org/it" target="_blank" rel="noopener noreferrer">Apri BattleSim senza dati</a>
      </details>`;
    };
    const selectedReport = reports.find((r) => r.id === st.selectedSpyReportId) || null;
    const planet = UI.getActivePlanet();
    const combatShips = Object.values(Data.SHIPS).filter((s) => s.attack > 0 && !s.normalShipyardOnly && s.id !== 'solarSatellite');

    viewport.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:14px;">
        ${selectedReport ? `
          <div class="glass-panel" style="padding:14px; border-color:var(--btn-gold);">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
              <h2 style="font-size:1.05rem; color:var(--btn-gold);">SIMULATORE TATTICO — ${escapeHTML(selectedReport.targetName)} [${selectedReport.key}]</h2>
              <button type="button" id="btn-close-sim" class="btn btn-ghost btn-sm"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="vertical-align:middle"><path d="M5 5l14 14M19 5L5 19"/></svg> CHIUDI</button>
            </div>
            ${['fleet','defenses','tech','buildings'].some(k=>!selectedReport[k]) ? '<p role="alert">Scansione incompleta. Le forze e le tecnologie ignote possono cambiare il risultato. Stima indicativa.</p>' : ''}
          <div id="sim-results-panel" style="background:rgba(0,0,0,0.45); padding:12px; border-radius:10px; margin-bottom:12px;"></div>
            <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px;">
              ${combatShips.map((s) => {
                const maxOwned = Math.max(Number(planet.fleet[s.id] || 0), (uni.creativeMode && !st.isMultiplayerMode) ? 500 : 0);
                const curVal = Number(st.simFleet[s.id] || 0);
                return `
                  <div style="background:rgba(0,0,0,0.35); padding:8px 10px; border-radius:8px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                      <span style="display:inline-flex; align-items:center; gap:8px;">${artTag(s.id, 'unit-art-sm', s.name)} <strong>${escapeHTML(s.name)}</strong> (Disp: ${formatNum(planet.fleet[s.id] || 0)})</span>
                      <span class="font-display text-crystal" id="sim-lbl-${s.id}">${curVal}</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                      <button type="button" class="btn btn-ghost btn-sm btn-sim-step" data-sid="${s.id}" data-delta="-10" style="min-width:44px;">-</button>
                      <input type="range" class="sim-range-slider" data-sid="${s.id}" min="0" max="${Math.max(100, maxOwned)}" value="${curVal}" style="flex:1; height:32px;">
                      <button type="button" class="btn btn-ghost btn-sm btn-sim-step" data-sid="${s.id}" data-delta="10" style="min-width:44px;">+</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
            <button type="button" id="btn-sim-real-attack" class="btn btn-red" style="width:100%;">${svgIcon('sword')} INVIA FLOTTA VERA CONTRO [${selectedReport.key}]</button>
          </div>
        ` : ''}

        <div class="glass-panel" style="padding:14px;">
          <h2 style="font-size:1.05rem; color:var(--res-crystal); margin-bottom:10px;">ARCHIVIO RAPPORTI DI SPIONAGGIO (${reports.length + scans.length})</h2>
          ${failed ? '<p>Archivio online non disponibile. Mostro i rapporti locali.</p>' : ''}
          ${scans.map(m => `<details style="margin:10px 0">
            <summary style="cursor:pointer">${escapeHTML(String(m.title))} · ${escapeHTML(new Date(m.timestamp).toLocaleString('it-IT'))}</summary>
            <div style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHTML(String(m.body || ''))}</div>
            ${manual(String(m.body || ''))}
          </details>`).join('')}
          ${reports.length + scans.length === 0 ? '<p class="text-muted">Nessun rapporto disponibile. Invia Sonde Spia dalla Galassia.</p>' : !reports.length ? '' : `
            <div style="display:flex; flex-direction:column; gap:10px;">
              ${reports.map((r) => {
                const summary=window.__UniversumGalaxyModules.spySummary(r);
                return `
                <div style="background:rgba(0,0,0,0.35); padding:12px; border-radius:8px; border:1px solid rgba(0,210,255,0.2);">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                    <strong>${escapeHTML(r.targetName)} [${r.key}] — ${escapeHTML(r.emperor || r.ownerName || '')}</strong>
                    <span class="badge badge-blue">Scansioni: ${r.scanCount || 1}</span>
                  </div>
                  <div style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHTML(summary)}</div>
                  ${manual(summary)}
                  <button type="button" class="btn btn-creative btn-sm btn-open-sim" data-rid="${r.id}">${svgIcon('radar')} SIMULA BATTAGLIA</button>
                </div>
              `;}).join('')}
            </div>
          `}
        </div>
      </div>
    `;

    for (const btn of viewport.querySelectorAll('.copy-spy')) btn.onclick=async()=>{
      const area=btn.previousElementSibling;
      const status=btn.nextElementSibling;
      try {
        await navigator.clipboard.writeText(area.value);
        status.textContent='Copiato.';
      } catch {
        area.focus(); area.select();
        status.textContent='Testo selezionato. Usa Copia sul dispositivo.';
      }
    };
    if (selectedReport) {
      UI.runDebouncedSimulation(selectedReport);

      document.getElementById('btn-close-sim')?.addEventListener('click', () => {
        st.selectedSpyReportId = null;
        UI.renderCurrentView();
      });

      viewport.querySelectorAll('.sim-range-slider').forEach((slider) => {
        slider.addEventListener('input', () => {
          const sid = slider.dataset.sid;
          const val = Math.max(0, Math.floor(Number(slider.value) || 0));
          st.simFleet[sid] = val;
          const lbl = document.getElementById(`sim-lbl-${sid}`);
          if (lbl) lbl.textContent = val;
          UI.runDebouncedSimulation(selectedReport);
        });
      });

      viewport.querySelectorAll('.btn-sim-step').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sid = btn.dataset.sid;
          const delta = Number(btn.dataset.delta);
          const slider = viewport.querySelector(`.sim-range-slider[data-sid="${sid}"]`);
          const next = Math.max(0, (st.simFleet[sid] || 0) + delta);
          st.simFleet[sid] = next;
          if (slider) {
            if (next > Number(slider.max)) slider.max = next;
            slider.value = next;
          }
          const lbl = document.getElementById(`sim-lbl-${sid}`);
          if (lbl) lbl.textContent = next;
          UI.runDebouncedSimulation(selectedReport);
        });
      });

      document.getElementById('btn-sim-real-attack')?.addEventListener('click', () => {
        st.fleetSelection = Object.assign({}, st.simFleet);
        st.fleetTarget = Object.assign({}, selectedReport.coords);
        st.fleetMission = 'attack';
        UI.switchView('fleet');
      });
    }

    viewport.querySelectorAll('.btn-open-sim').forEach((btn) => {
      btn.addEventListener('click', () => {
        st.selectedSpyReportId = btn.dataset.rid;
        st.simFleet = {};
        for (const s of combatShips) st.simFleet[s.id] = Number(planet.fleet[s.id] || 0);
        UI.renderCurrentView();
      });
    });
  };
})();
