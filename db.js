/** UNIVERSUM / db.js / lobby offline — modulo estratto conservando la logica originale. */
(function () {
  'use strict';

  const {MAX_UNIVERSES, init, getAll, resolveStartingResources, create, save, load, remove, rename, exportJSON, importJSON} = window.__UniversumDBStore;

  let deferredInstallPrompt = null;


  // =========================================================
  // HELPER UI LOBBY IMMEDIATA (FUNZIONA ANCHE PRIMA DI ui.js)
  // =========================================================
  function showToastFallback(msg, type = 'info') {
    if (window.UniversumUI && typeof window.UniversumUI.toast === 'function') {
      window.UniversumUI.toast(msg, type);
      return;
    }
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }


  function formatBotLabel(uni) {
    if (uni.botMode === 'peaceful') return 'BOT: Pacifici';
    const levels = { 1: 'Lv.1 Fastidiosi', 2: 'Lv.2 Aggressivi', 3: 'Lv.3 Guerrafondai', 4: 'Lv.4 INFERNO' };
    return `BOT: Ostili (${levels[uni.botLevel] || 'Lv.2'})`;
  }


  function formatDate(ts) {
    if (!ts) return 'Mai';
    const d = new Date(ts);
    return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' }) +
      ' ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  }


  async function renderLobbyList() {
    const listEl = document.getElementById('universe-list');
    const countBadge = document.getElementById('universe-count-badge');
    if (!listEl) return;

    const universes = await getAll();
    if (countBadge) countBadge.textContent = `${universes.length} / ${MAX_UNIVERSES}`;

    if (universes.length === 0) {
      listEl.innerHTML = `
        <div class="glass-panel" style="padding:28px 16px; text-align:center;">
          <p style="font-size:1.1rem; font-weight:700; color:var(--res-crystal); margin-bottom:8px;">NESSUN UNIVERSO ATTIVO</p>
          <p class="text-muted">Crea il tuo primo impero galattico oppure importa un file di salvataggio JSON.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = universes.map((u) => `
      <article class="universe-card glass-panel" data-id="${u.id}">
        <div class="universe-card-header">
          <div>
            <div class="universe-name">${escapeHTML(u.name)}</div>
            <div class="text-muted" style="font-size:0.9rem;">Imperatore: <strong style="color:#fff;">${escapeHTML(u.emperor)}</strong></div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${u.creativeMode ? '<span class="badge badge-creative">CREATIVA</span>' : '<span class="badge badge-blue">NORMALE</span>'}
            <span class="badge badge-green">${u.speed}x</span>
            <span class="badge ${u.botMode === 'hostile' ? 'badge-red' : 'badge-blue'}">${formatBotLabel(u)}</span>
          </div>
        </div>
        <div class="universe-meta">
          <span>Pianeti: <strong>${(u.planets || []).length}</strong></span>
          <span>Mappa: <strong>${u.galaxies}G × ${u.systemsPerGalaxy}S</strong></span>
          <span>Ultimo accesso: <strong>${formatDate(u.lastSeen)}</strong></span>
        </div>
        <div class="universe-card-actions">
          <button type="button" class="btn btn-green btn-sm" data-action="play" data-id="${u.id}">▶ GIOCA</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="tutorial" data-id="${u.id}">🎓 ${u.tutorial?.enabled && !u.tutorial?.done ? "TUTORIAL" : "ACCADEMIA"}</button>
          <button type="button" class="btn btn-blue btn-sm" data-action="rename" data-id="${u.id}">✎ RINOMINA</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="export" data-id="${u.id}">⬇ JSON</button>
          <button type="button" class="btn btn-red btn-sm" data-action="delete" data-id="${u.id}">🗑 ELIMINA</button>
        </div>
      </article>
    `).join('');
  }


  function escapeHTML(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }


  function openModal(title, bodyHTML) {
    const modal = document.getElementById('universal-modal');
    const titleEl = document.getElementById('modal-title');
    const bodyEl = document.getElementById('modal-body');
    if (!modal || !titleEl || !bodyEl) return;
    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHTML;
    modal.classList.remove('hidden');
  }


  function closeModal() {
    const modal = document.getElementById('universal-modal');
    if (modal) modal.classList.add('hidden');
  }


  function openCreateUniverseModal() {
    const html = `
      <form id="form-create-universe">
        <div class="form-grid-2">
          <div class="form-group">
            <label for="cfg-name">Nome Universo</label>
            <input type="text" id="cfg-name" class="form-control" value="Andromeda Prime" maxlength="32" required>
          </div>
          <div class="form-group">
            <label for="cfg-emperor">Nome Imperatore</label>
            <input type="text" id="cfg-emperor" class="form-control" value="Comandante" maxlength="24" required>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="form-group">
            <label for="cfg-mode">Modalità di Gioco</label>
            <select id="cfg-mode" class="form-control">
              <option value="normal" selected>Normale (Strategia Classica)</option>
              <option value="creative">Creativa (Risorse & Energia Infinite)</option>
            </select>
          </div>
          <div class="form-group">
            <label for="cfg-speed">Velocità Universo</label>
            <select id="cfg-speed" class="form-control">
              <option value="1">1x (Reale)</option>
              <option value="2">2x</option>
              <option value="5">5x</option>
              <option value="10" selected>10x (Consigliata)</option>
              <option value="50">50x</option>
              <option value="100">100x</option>
              <option value="500">500x</option>
              <option value="1000">1000x</option>
              <option value="5000">5000x</option>
              <option value="10000">10000x (Caos)</option>
            </select>
          </div>
        </div>

        <div class="form-group" id="group-start-tier">
          <label for="cfg-start-tier">Risorse Iniziali</label>
          <select id="cfg-start-tier" class="form-control">
            <option value="poor">Povero (500 M / 500 C / 0 D)</option>
            <option value="normal" selected>Normale (5.000 M / 5.000 C / 1.000 D)</option>
            <option value="rich">Ricco (50.000 M / 50.000 C / 20.000 D)</option>
            <option value="millionaire">Milionario (500.000 M / 500.000 C / 200.000 D)</option>
            <option value="custom">Personalizzato...</option>
          </select>
        </div>

        <div id="group-custom-res" class="form-grid-3 hidden" style="margin-bottom:14px;">
          <div class="form-group" style="margin:0;">
            <label for="cfg-res-m">Metallo</label>
            <input type="number" id="cfg-res-m" class="form-control" value="10000" min="0">
          </div>
          <div class="form-group" style="margin:0;">
            <label for="cfg-res-c">Cristallo</label>
            <input type="number" id="cfg-res-c" class="form-control" value="10000" min="0">
          </div>
          <div class="form-group" style="margin:0;">
            <label for="cfg-res-d">Deuterio</label>
            <input type="number" id="cfg-res-d" class="form-control" value="5000" min="0">
          </div>
        </div>

        <div class="form-grid-3">
          <div class="form-group">
            <label for="cfg-galaxies">Galassie</label>
            <select id="cfg-galaxies" class="form-control">
              <option value="1">1</option>
              <option value="3" selected>3</option>
              <option value="5">5</option>
              <option value="9">9</option>
            </select>
          </div>
          <div class="form-group">
            <label for="cfg-systems">Sistemi/Gal.</label>
            <select id="cfg-systems" class="form-control">
              <option value="100">100</option>
              <option value="250" selected>250</option>
              <option value="499">499</option>
            </select>
          </div>
          <div class="form-group">
            <label for="cfg-fields">Pianeta Madre</label>
            <select id="cfg-fields" class="form-control">
              <option value="160">Piccolo (160)</option>
              <option value="220" selected>Medio (220)</option>
              <option value="300">Grande (300)</option>
            </select>
          </div>
        </div>

        <div class="form-group" style="padding:12px;border:1px solid rgba(0,210,255,.32);border-radius:10px;background:rgba(0,120,200,.08)">
          <label style="display:flex;gap:10px;align-items:center;cursor:pointer;">
            <input id="cfg-tutorial" type="checkbox" checked style="width:18px;height:18px;accent-color:#00d2ff;">
            <span><strong>🎓 Accademia Imperiale — Tutorial offline</strong><br><small>12 missioni guidate, progressi salvati. Puoi disattivarlo o riprenderlo quando vuoi.</small></span>
          </label>
        </div>
        <div class="form-group">
          <label><input id="cfg-turbo" type="checkbox"> Abilita Turbo</label>
          <label><input id="cfg-event-scan" type="checkbox"> Abilita Scansione evento</label>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label for="cfg-bot-mode">Comportamento BOT</label>
            <select id="cfg-bot-mode" class="form-control">
              <option value="peaceful">Pacifici (Solo Difesa/Commercio)</option>
              <option value="hostile" selected>Ostili (Attaccano & Spiano)</option>
            </select>
          </div>
          <div class="form-group" id="group-bot-level">
            <label for="cfg-bot-level">Aggressività BOT</label>
            <select id="cfg-bot-level" class="form-control">
              <option value="1">Livello 1 — Fastidiosi</option>
              <option value="2" selected>Livello 2 — Aggressivi</option>
              <option value="3">Livello 3 — Guerrafondai</option>
              <option value="4">Livello 4 — INFERNO</option>
            </select>
          </div>
        </div>

        <div style="display:flex; gap:10px; margin-top:16px;">
          <button type="submit" class="btn btn-green" style="flex:1;">🚀 AVVIA UNIVERSO</button>
          <button type="button" id="btn-cancel-create" class="btn btn-ghost">ANNULLA</button>
        </div>
      </form>
    `;

    openModal('CREA NUOVO UNIVERSO', html);

    const modeSelect = document.getElementById('cfg-mode');
    const tierSelect = document.getElementById('cfg-start-tier');
    const customBox = document.getElementById('group-custom-res');
    const tierGroup = document.getElementById('group-start-tier');
    const botModeSelect = document.getElementById('cfg-bot-mode');
    const botLevelGroup = document.getElementById('group-bot-level');

    modeSelect.addEventListener('change', () => {
      const isCreative = modeSelect.value === 'creative';
      tierGroup.classList.toggle('hidden', isCreative);
      if (isCreative) customBox.classList.add('hidden');
    });

    tierSelect.addEventListener('change', () => {
      customBox.classList.toggle('hidden', tierSelect.value !== 'custom');
    });

    botModeSelect.addEventListener('change', () => {
      botLevelGroup.classList.toggle('hidden', botModeSelect.value === 'peaceful');
    });

    document.getElementById('btn-cancel-create').addEventListener('click', closeModal);

    document.getElementById('form-create-universe').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const uni = await create({
          name: document.getElementById('cfg-name').value,
          emperor: document.getElementById('cfg-emperor').value,
          creativeMode: modeSelect.value === 'creative',
          tutorialEnabled: document.getElementById('cfg-tutorial').checked,
          turboEnabled: document.getElementById('cfg-turbo').checked,
          eventScanEnabled: document.getElementById('cfg-event-scan').checked,
          speed: Number(document.getElementById('cfg-speed').value),
          startTier: tierSelect.value,
          customMetal: Number(document.getElementById('cfg-res-m').value),
          customCrystal: Number(document.getElementById('cfg-res-c').value),
          customDeuterium: Number(document.getElementById('cfg-res-d').value),
          galaxies: Number(document.getElementById('cfg-galaxies').value),
          systemsPerGalaxy: Number(document.getElementById('cfg-systems').value),
          homeFields: Number(document.getElementById('cfg-fields').value),
          botMode: botModeSelect.value,
          botLevel: Number(document.getElementById('cfg-bot-level').value)
        });
        closeModal();
        await renderLobbyList();
        showToastFallback(`Universo "${uni.name}" creato!`, 'success');
        launchUniverse(uni.id);
      } catch (err) {
        showToastFallback(err.message, 'error');
      }
    });
  }


  async function launchUniverse(id) {
    const uni = await load(id);
    if (!uni) {
      showToastFallback('Impossibile caricare l\'universo selezionato.', 'error');
      return;
    }
    if (window.UniversumUI && typeof window.UniversumUI.startGame === 'function') {
      // Recupera l'assenza dal timestamp salvato prima di aggiornare IndexedDB.
      // L'orologio e gli effetti di code/flotte vanno salvati insieme.
      window.UniversumUI.startGame(uni);
      await save(uni, {touchLastSeen:false});
      return;
    }
    await save(uni, {touchLastSeen:false});

    // Fallback operativo per Step 1 se ui.js non è ancora caricato
    document.getElementById('screen-lobby').classList.add('hidden');
    document.body.classList.remove('lobby-black');
    document.getElementById('screen-game').classList.remove('hidden');
    const creativeBar = document.getElementById('creative-quick-bar');
    if (creativeBar) creativeBar.classList.toggle('hidden', !uni.creativeMode);

    const p = uni.planets[0];
    const select = document.getElementById('active-planet-select');
    if (select && p) {
      select.innerHTML = uni.planets.map((pl) =>
        `<option value="${pl.id}">${escapeHTML(pl.name)} [${pl.coords.g}:${pl.coords.s}:${pl.coords.p}]</option>`
      ).join('');
    }
    if (p) {
      document.getElementById('res-metal-val').textContent = uni.creativeMode ? '∞' : Math.floor(p.resources.metal).toLocaleString('it-IT');
      document.getElementById('res-crystal-val').textContent = uni.creativeMode ? '∞' : Math.floor(p.resources.crystal).toLocaleString('it-IT');
      document.getElementById('res-deuterium-val').textContent = uni.creativeMode ? '∞' : Math.floor(p.resources.deuterium).toLocaleString('it-IT');
      document.getElementById('res-energy-val').textContent = uni.creativeMode ? '∞' : '0 / 0';
    }
    const viewport = document.getElementById('game-viewport');
    if (viewport) {
      viewport.innerHTML = `
        <div class="glass-panel" style="padding:20px;">
          <h2 style="font-size:1.15rem; color:var(--res-crystal); margin-bottom:10px;">PLANCIA DI COMANDO: ${escapeHTML(uni.name)}</h2>
          <p style="margin-bottom:8px;">Imperatore: <strong>${escapeHTML(uni.emperor)}</strong> | Velocità: <strong>${uni.speed}x</strong></p>
          <p class="text-muted">Architettura DB e PWA inizializzata con successo. Pronto per collegare data.js, engine-core.js, engine-actions.js, galaxy.js e ui-core.js.</p>
        </div>
      `;
    }
  }


  function setupPWAInstall() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
    });

    const installBtn = document.getElementById('btn-install-pwa');
    if (!installBtn) return;

    installBtn.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') {
          showToastFallback('Installazione avviata!', 'success');
        }
        deferredInstallPrompt = null;
        return;
      }

      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
      if (isIOS) {
        openModal('INSTALLA SU iOS / iPAD', `
          <p style="margin-bottom:12px;">Per installare <strong>UNIVERSUM</strong> come app a schermo intero sul tuo dispositivo Apple:</p>
          <ol style="padding-left:20px; display:flex; flex-direction:column; gap:8px;">
            <li>Tocca l'icona <strong>Condividi</strong> (quadrato con freccia verso l'alto) nella barra di Safari.</li>
            <li>Scorri verso il basso e seleziona <strong>"Aggiungi a schermata Home"</strong>.</li>
            <li>Conferma toccando <strong>Aggiungi</strong> in alto a destra.</li>
          </ol>
        `);
      } else {
        openModal('INSTALLA APP', `
          <p>Apri il menu del browser (⋮) e seleziona <strong>"Installa app"</strong> oppure <strong>"Aggiungi a schermata Home"</strong>.</p>
        `);
      }
    });
  }


  function bindLobbyEvents() {
    document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
    document.getElementById('universal-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'universal-modal') closeModal();
    });

    document.getElementById('btn-open-create')?.addEventListener('click', openCreateUniverseModal);

    const fileInput = document.getElementById('input-import-file');
    document.getElementById('btn-import-json')?.addEventListener('click', () => fileInput?.click());

    fileInput?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const imported = await importJSON(text);
        await renderLobbyList();
        showToastFallback(`Universo "${imported.name}" importato!`, 'success');
      } catch (err) {
        showToastFallback(err.message, 'error');
      } finally {
        fileInput.value = '';
      }
    });

    document.getElementById('universe-list')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      try {
        if (action === 'play') {
          await launchUniverse(id);
        } else if (action === 'tutorial') {
          const uni = await load(id);
          if (!uni) return;
          uni.tutorial = { enabled: true, step: 0, done: false, hidden: false, visited: {}, baseline: {} };
          await save(uni, {touchLastSeen:false});
          showToastFallback('Accademia Imperiale attivata: progressi inizializzati.', 'success');
          await launchUniverse(id);
        } else if (action === 'rename') {
          const uni = await load(id);
          if (!uni) return;
          openModal('RINOMINA UNIVERSO', `
            <form id="form-rename-uni">
              <div class="form-group">
                <label for="input-new-uni-name">Nuovo Nome</label>
                <input type="text" id="input-new-uni-name" class="form-control" value="${escapeHTML(uni.name)}" maxlength="32" required>
              </div>
              <button type="submit" class="btn btn-blue" style="width:100%;">SALVA NOME</button>
            </form>
          `);
          document.getElementById('form-rename-uni').addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const val = document.getElementById('input-new-uni-name').value;
            await rename(id, val);
            closeModal();
            await renderLobbyList();
            showToastFallback('Universo rinominato.', 'success');
          });
        } else if (action === 'export') {
          const json = await exportJSON(id);
          const uni = await load(id);
          const blob = new Blob([json], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `UNIVERSUM_${(uni?.name || 'save').replace(/[^a-z0-9]/gi, '_')}.json`;
          a.click();
          URL.revokeObjectURL(url);
          showToastFallback('Esportazione JSON completata.', 'success');
        } else if (action === 'delete') {
          const uni = await load(id);
          if (!uni) return;
          openModal('ELIMINA UNIVERSO', `
            <p style="margin-bottom:16px;">Sei sicuro di voler eliminare definitivamente <strong>${escapeHTML(uni.name)}</strong>? L'azione è irreversibile.</p>
            <div style="display:flex; gap:10px;">
              <button type="button" id="confirm-del-uni" class="btn btn-red" style="flex:1;">ELIMINA DEFINITIVAMENTE</button>
              <button type="button" id="cancel-del-uni" class="btn btn-ghost">ANNULLA</button>
            </div>
          `);
          document.getElementById('cancel-del-uni').addEventListener('click', closeModal);
          document.getElementById('confirm-del-uni').addEventListener('click', async () => {
            await remove(id);
            closeModal();
            await renderLobbyList();
            showToastFallback('Universo eliminato.', 'info');
          });
        }
      } catch (err) {
        showToastFallback(err.message, 'error');
      }
    });

    document.getElementById('btn-back-lobby')?.addEventListener('click', async () => {
      document.getElementById('screen-game').classList.add('hidden');
      document.getElementById('screen-lobby').classList.remove('hidden');
      document.body.classList.add('lobby-black');
      await renderLobbyList();
    });
  }


  // Esposizione API pubblica globale
  window.UniversumDB = {
    init,
    getAll,
    create,
    save,
    load,
    delete: remove,
    rename,
    exportJSON,
    importJSON,
    renderLobbyList
  };


  // Avvio automatico al caricamento DOM
  document.addEventListener('DOMContentLoaded', async () => {
    setupPWAInstall();
    bindLobbyEvents();
    try {
      await init();
      await renderLobbyList();
    } catch (err) {
      console.error('[UniversumDB] Errore inizializzazione:', err);
      showToastFallback('Errore accesso memoria locale IndexedDB.', 'error');
    }
  });
})();
