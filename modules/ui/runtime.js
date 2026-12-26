/** UNIVERSUM / modules/ui/runtime.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';

  const UI = window.UniversumUI;
  const sessionOwners=new WeakMap();
  const online=window.__UniversumMPModules;
  if (online) online.isOnlineSessionCurrent=function (u) {
    return !sessionOwners.has(u) || (UI.state.isMultiplayerMode && UI.state.currentUniverse===u &&
      window.fbAuth?.currentUser?.uid===sessionOwners.get(u));
  };


  UI.exitActiveGameToLobby = async function () {
    const st = UI.state;
    const leaving=st.currentUniverse;
    if (leaving && st.economyMutation===leaving) {
      UI.toast('Modifica economica in verifica. Attendi prima di uscire.','info'); return;
    }
    let pending=UI.pendingDeparture(leaving);
    if (pending?.busy) { UI.toast('Verifica in corso: attendi la fine del tentativo.','info'); return; }
    UI._ordinaryEntryGeneration++;
    UI.closeActionConfirmation?.();
    UI.closeResourceDeposit?.();
    if (leaving && !pending) {
      await UI.persistUniverseState();
      if (st.currentUniverse!==leaving) return;
      pending=UI.pendingDeparture(leaving);
      if (pending?.busy) { UI.toast('Verifica in corso: attendi la fine del tentativo.','info'); return; }
    }
    UI.stopGameLoop();
    UI.cleanupMultiplayerListeners();
    st.isMultiplayerMode = false;
    st.currentUniverse = null;
    window.UniversumTutorial?.clear();

    document.getElementById('screen-game')?.classList.add('hidden');
    document.getElementById('screen-lobby')?.classList.remove('hidden');
    document.body.classList.add('lobby-black');
    UI.updateOrdinaryDeparturePanel();
    await window.UniversumDB.renderLobbyList();
    if (!pending) window.UniversumUpdater?.onSafeLobby();
  };


  UI.exitToLobbyAfterServerRemoval = async function ({releaseGate = false} = {}) {
    UI._ordinaryEntryGeneration++;
    UI.closeActionConfirmation?.();
    UI.closeResourceDeposit?.();
    const st = UI.state;
    UI.stopGameLoop();
    UI.cleanupMultiplayerListeners();
    st.isMultiplayerMode = false;
    st.currentUniverse = null;
    if (releaseGate) UI.closeModal?.();
    document.getElementById('screen-game')?.classList.add('hidden');
    document.getElementById('screen-lobby')?.classList.remove('hidden');
    document.body.classList.add('lobby-black');
    await window.UniversumDB.renderLobbyList();
    UI.updateOrdinaryDeparturePanel();
    if (!releaseGate) await UI.refreshOnlineLobbyState();
    window.UniversumUpdater?.onSafeLobby();
  };


  UI.cleanupMultiplayerListeners = function () {
    const st = UI.state;
    try { UI.stopChatListeners(); } catch (error) { console.warn('[MP] Arresto chat:',error); }
    for (const key of ['unsubServerListener','unsubFleetsListener','unsubOwnFleetsListener','unsubOwnPlanetsListener','unsubDiaryListener']) {
      const unsubscribe=st[key];st[key]=null;
      if (typeof unsubscribe==='function') {
        try { unsubscribe(); } catch (error) { console.warn('[MP] Arresto listener:',error); }
      }
    }
    if (UI._reconcileTimer) {
      clearTimeout(UI._reconcileTimer);
      UI._reconcileTimer = null;
    }
    UI._resetSyncRetry?.();

    st.chatMessagesCache = [];
    st.privateConversationsCache = [];
    st.unreadPrivateCount = 0;
    st.activePrivateTarget = null;
    UI.updateCommBadges();
  };


  UI.stopGameLoop = function () {
    const st = UI.state;
    if (st.gameLoopTimer) {
      clearInterval(st.gameLoopTimer);
      st.gameLoopTimer = null;
    }
    UI.stopPlanetCanvas?.();
  };


  UI.startGameLoop = function () {
    UI.stopGameLoop();
    const st = UI.state;
    let mpTickCounter = 0;
    let pendingCompletionRender = false;
    let lastTick = Date.now();
    const runOnlineTick=(uni,queueCompleted,blocked)=>{
      mpTickCounter++;
      if (!blocked && queueCompleted) UI.persistUniverseState().catch(() => {});
      if (mpTickCounter % 3 === 0 && window.UniversumMP?.resolveArrivedOnlineFleets) {
        window.UniversumMP.resolveArrivedOnlineFleets(uni.id, uni.speed).catch(() => {});
      }
      if (mpTickCounter % 30 === 0 && window.UniversumMP?.processOnlineOccupations) {
        window.UniversumMP.processOnlineOccupations(uni.id).catch(() => {});
      }
      if (mpTickCounter % 60 === 0) {
        if (!blocked && !queueCompleted) UI.persistUniverseState({force:false}).catch(() => {});
        if (uni.botConfig?.raids && uni.botConfig.personality?.hostile > 0 && window.UniversumMP?.maybeLaunchBotRaid) {
          window.UniversumMP.maybeLaunchBotRaid(uni.id,uni.botConfig).catch(e=>console.warn('[MP Bot] Raid:',e));
        }
      }
    };

    const uni=st.currentUniverse;
    let exactNextTick=false;
    UI.flushEconomyClock=(world,at)=>{
      if (world!==uni || st.currentUniverse!==uni || at<lastTick) throw Error('Simulazione non disponibile.');
      const elapsed=at-lastTick;
      if (elapsed>2000) {
        world.lastSeen=lastTick;
        window.UniversumEngine.processOfflineProgress(world,at,{exact:true});
      } else if (elapsed>0) window.UniversumEngine.tick(world,elapsed/1000);
      lastTick=at;
      exactNextTick=true;
    };
    st.gameLoopTimer = setInterval(async () => {
      if (!uni || st.currentUniverse!==uni || online?.isOnlineSessionCurrent(uni)===false) return;
      if (st.economyMutation===uni) return;
      const pending=UI.pendingDeparture(uni);
      if (pending) {
        UI.updateOrdinaryDeparturePanel();
        // Le risoluzioni server e gli accrediti legacy continuano. Si ferma
        // soltanto la simulazione locale dello stato ormai incerto.
        if (!window.__UniversumMPModules?.ordinaryDepartureInitialBusy?.(uni)) {
          runOnlineTick(uni,false,true);
          return;
        }
      }

      const activeP = UI.getActivePlanet();
      const raiderInProgress=Boolean(activeP?.bacinoSpaziale?.raiderConstruction);
      const prevQueueCount = (activeP?.buildQueue?.length || 0) +
        (activeP?.shipyardQueue?.length || 0) +
        (activeP?.defenseQueue?.length || 0) +
        (uni.researchQueue ? 1 : 0) +
        ((uni.planets || []).filter(p => p.localResearchQueue).length) + (raiderInProgress ? 1 : 0);

      const now = Date.now();
      const elapsed = Math.max(0,now-lastTick);
      let queueCompleted;
      if (elapsed > 2000 && (exactNextTick || window.UniversumServices?.hasServices(uni))) {
        uni.lastSeen = lastTick;
        const report = window.UniversumEngine.processOfflineProgress(uni,now,{exact:exactNextTick});
        queueCompleted = report.completedBuildings.length || report.completedResearches.length || Object.keys(report.completedUnits).length;
      } else {
        queueCompleted = window.UniversumEngine.tick(uni, exactNextTick ? elapsed/1000 : 1);
      }
      lastTick = now;
      exactNextTick=false;

      if (st.isMultiplayerMode) {
        runOnlineTick(uni,queueCompleted,Boolean(pending));
      } else {
        window.UniversumGalaxy.processFleetsAndBots(uni);
      }

      // In assenza di completamenti tick() non modifica le lunghezze delle code:
      // evita la seconda scansione di tutti i pianeti nel tick ordinario.
      const newQueueCount = queueCompleted ?
        (activeP?.buildQueue?.length || 0) +
        (activeP?.shipyardQueue?.length || 0) +
        (activeP?.defenseQueue?.length || 0) +
        (uni.researchQueue ? 1 : 0) +
        ((uni.planets || []).filter(p => p.localResearchQueue).length) + (activeP?.bacinoSpaziale?.raiderConstruction ? 1 : 0) : prevQueueCount;

      if (newQueueCount < prevQueueCount) {
        UI.playSound('complete');
        if (['buildings', 'research', 'shipyard'].includes(st.currentView) || (raiderInProgress && st.currentView==='moon')) {
          if (document.hidden) pendingCompletionRender = true;
          else UI.renderCurrentView();
        }
      }

      const atkCount = (uni.incomingAttacks || []).length;
      if (atkCount > st.lastAlertCount) {
        UI.playSound('alarm');
        UI.toast('ALLARME RADAR: Flotta ostile in arrivo sul tuo pianeta!', 'error');
      }
      st.lastAlertCount = atkCount;

      if (pending || document.hidden) return; // Mantieni la simulazione, evita soltanto il lavoro DOM.
      if (pendingCompletionRender) {
        pendingCompletionRender = false;
        if (['buildings', 'research', 'shipyard','moon'].includes(st.currentView)) UI.renderCurrentView();
      }
      if (st.currentView==='fleet' && st.fleetMission==='raid' &&
          st.raidLaunchBlocked===window.UniversumRaiders?.canLaunch(uni,now)) UI.renderCurrentView();
      if (st.currentView === 'overview') UI.refreshWorkOrders();
      UI.updateTopBarNumbers();
      if (!st.isMultiplayerMode) window.UniversumTutorial?.check();
      UI.refreshAffordabilityButtons?.();
      document.querySelectorAll('.live-timer').forEach((el) => {
        const value = UI.formatFleetDeadline(el.dataset.end, now);
        if (el.textContent !== value) el.textContent = value;
      });
    }, 1000);
  };


  UI.applyEconomyChange = async function (uni,planet,action) {
    const st=UI.state;
    const index=uni.planets.indexOf(planet);
    if (st.currentUniverse!==uni || index<0 || st.economyMutation || UI.blockPendingMutation(uni)) return;
    const guard=st.isMultiplayerMode ? online.ordinaryMutationGuard(uni) : null;
    st.economyMutation=uni;
    try {
      const now=Date.now();
      UI.flushEconomyClock(uni,now);
      if (guard) {
        guard.check();
        const saved=await online.syncPlayerState(uni,{force:true,economy:{...action,planetId:planet.id,at:now}});
        if (!saved) throw Error('Modifica non confermata.');
      } else {
        const patch=window.UniversumEngine.planEconomyChange(uni,planet,action);
        const old=Object.keys(patch).map(k=>[k,Object.hasOwn(planet,k),planet[k]]);
        Object.assign(planet,patch);
        uni.lastSeen=now;
        try { await window.UniversumDB.save(uni,{touchLastSeen:false}); }
        catch (error) {
          // Il tratto maturato col vecchio regime resta in RAM. Ripristina
          // solo la mutazione richiesta, non rigiocare quel tratto temporale.
          for (const [k,present,value] of old) {
            if (present) planet[k]=value;
            else delete planet[k];
          }
          throw error;
        }
      }
    } finally {
      if (st.economyMutation===uni) st.economyMutation=null;
      guard?.release();
    }
  };

  UI.configureGameShellUI = function () {
    const st = UI.state;
    const uni = st.currentUniverse;
    document.getElementById('screen-lobby')?.classList.add('hidden');
    document.body.classList.remove('lobby-black');
    document.getElementById('screen-game')?.classList.remove('hidden');

    const mpBadge = document.getElementById('mp-live-badge');
    if (mpBadge) mpBadge.classList.toggle('hidden', !st.isMultiplayerMode);

    const creativeBar = document.getElementById('creative-quick-bar');
    if (creativeBar) {
      creativeBar.classList.toggle('hidden', st.isMultiplayerMode || !uni.creativeMode);
    }

    const sbComm = document.querySelector('.sidebar-btn[data-view="chat"]');
    if (sbComm) {
      sbComm.classList.toggle('hidden', !st.isMultiplayerMode);
      sbComm.innerHTML = `${UI.svgIcon('chat')}<span class="sidebar-comm-label">Comunicazioni</span><span id="sidebar-chat-badge" class="badge badge-red ${st.unreadPrivateCount > 0 ? '' : 'hidden'}">${st.unreadPrivateCount}</span>`;
    }

    const drComm = document.querySelector('.drawer-item[data-view="chat"]');
    if (drComm) {
      drComm.classList.toggle('hidden', !st.isMultiplayerMode);
      drComm.innerHTML = `<span class="icon">${UI.svgIcon('chat')}</span><span>Comunicazioni</span> <span id="drawer-chat-badge" class="badge badge-red ${st.unreadPrivateCount > 0 ? '' : 'hidden'}" style="position:absolute; top:6px; right:6px;">${st.unreadPrivateCount}</span>`;
    }
  };


  UI.startGame = function (universe) {
    UI._ordinaryEntryGeneration++;
    UI.closeActionConfirmation?.();
    UI.closeResourceDeposit?.();
    UI.cleanupMultiplayerListeners();
    const st = UI.state;
    st.isMultiplayerMode = false;
    st.currentUniverse = universe;
    UI.updateOrdinaryDeparturePanel();

    const now = Date.now();
    const offlineReport = window.UniversumEngine.processOfflineProgress(universe,now);
    window.UniversumGalaxy.processFleetsAndBots(universe,now);
    // Un cambio d'identità maturato nel frattempo può invalidare solo il bottino.
    window.UniversumSiege?.settleExpiredOccupations(universe,now);

    const home = universe.planets[0];
    if (home) {
      st.galaxyG = home.coords.g;
      st.galaxyS = home.coords.s;
      st.fleetTarget = { g: home.coords.g, s: home.coords.s, p: home.coords.p };
    }
    st.lastAlertCount = (universe.incomingAttacks || []).length;

    UI.configureGameShellUI();
    UI.refreshPlanetSelector();
    UI.updateTopBarNumbers();
    // Il reset del loop annulla anche il canvas precedente: va fatto prima di montare la Panoramica.
    UI.startGameLoop();
    UI.switchView('overview');
    window.UniversumTutorial?.onStart();

    if (!universe.creativeMode && offlineReport.offlineSeconds >= 30) {
      const unitNames = Object.entries(offlineReport.completedUnits)
        .map(([k, v]) => `${v}× ${k}`)
        .join(', ');

      UI.openModal('RAPPORTO DI ASSENZA OFFLINE', `
        <p style="margin-bottom:10px;">Bentornato Imperatore! Tempo trascorso offline: <strong>${UI.formatDuration(offlineReport.offlineSeconds)}</strong>.</p>
        <div style="background:rgba(0,0,0,0.4); padding:12px; border-radius:8px; margin-bottom:12px;">
          <div>Metallo estratto: <strong class="text-metal">+${UI.formatNum(offlineReport.gained.metal)}</strong></div>
          <div>Cristallo estratto: <strong class="text-crystal">+${UI.formatNum(offlineReport.gained.crystal)}</strong></div>
          <div>Deuterio estratto: <strong class="text-deuterium">+${UI.formatNum(offlineReport.gained.deuterium)}</strong></div>
        </div>
        ${offlineReport.completedBuildings.length > 0 ? `<p style="font-size:0.9rem; margin-bottom:6px;">Edifici completati: <strong>${UI.escapeHTML(offlineReport.completedBuildings.join(', '))}</strong></p>` : ''}
        ${offlineReport.completedResearches.length > 0 ? `<p style="font-size:0.9rem; margin-bottom:6px;">Ricerche completate: <strong>${UI.escapeHTML(offlineReport.completedResearches.join(', '))}</strong></p>` : ''}
        ${unitNames ? `<p style="font-size:0.9rem;">Unità costruite: <strong>${UI.escapeHTML(unitNames)}</strong></p>` : ''}
      `);
    }
  };


  UI.startOnlineGame = function (universe) {
    // Un join iniziato prima del cambio di release può tornare dopo la notifica.
    if (window.UniversumUpdater?.isOnlineBlocked) {
      UI.toast('Modalità online sospesa. Nessuna partita è stata riaperta.', 'info');
      return;
    }
    UI._ordinaryEntryGeneration++;
    UI.closeActionConfirmation?.();
    UI.closeResourceDeposit?.();
    UI.cleanupMultiplayerListeners();
    const st = UI.state;
    st.isMultiplayerMode = true;
    st.currentUniverse = universe;
    sessionOwners.set(universe,window.fbAuth?.currentUser?.uid);
    const isCurrent=()=>st.currentUniverse===universe && online?.isOnlineSessionCurrent(universe)!==false;
    universe.creativeMode = false;
    if (universe.retiredSupremeDataDetected)
      UI.toast('Riferimenti legacy della Suprema rilevati e conservati. La funzione è disattivata.', 'info');

    const home = universe.planets[0];
    if (home) {
      st.galaxyG = home.coords.g;
      st.galaxyS = home.coords.s;
      st.fleetTarget = { g: home.coords.g, s: home.coords.s, p: home.coords.p };
    }

    if (window.UniversumMP?.listenDiary) {
      st.unsubDiaryListener = window.UniversumMP.listenDiary(universe.id, reports => {
        if (!isCurrent()) return;
        // I rapporti locali del bacino usano time e non provengono da Firestore.
        const local = (universe.messages || []).filter(m => m.time && !m.timestamp);
        universe.messages = [...reports, ...local]
          .sort((a,b) => (b.timestamp || b.time) - (a.timestamp || a.time)).slice(0, 6);
        if (st.currentView === 'overview') UI.refreshDiary();
      });
    }

    if (window.UniversumMP?.listenUniverseDeleted) {
      st.unsubServerListener = window.UniversumMP.listenUniverseDeleted(universe.id, async () => {
        if (!isCurrent()) return;
        UI.toast('Il server e stato eliminato dal creatore.', 'error');
        await UI.exitToLobbyAfterServerRemoval();
      });
    }

    if (window.UniversumMP?.listenIncomingFleets) {
      st.unsubFleetsListener = window.UniversumMP.listenIncomingFleets(universe, (incomingList) => {
        if (!isCurrent()) return;
        universe.incomingAttacks = incomingList;
        if (incomingList.length > st.lastAlertCount) {
          UI.playSound('alarm');
          const hasBot = incomingList.some((f) => String(f.attackerUid || '').startsWith('npc_raid_'));
          UI.toast(hasBot ? 'RADAR: Raid BOT in arrivo sul tuo pianeta!' : 'RADAR PvP: Un giocatore ha lanciato una flotta verso di te!', 'error');
        }
        st.lastAlertCount = incomingList.length;
        if (st.currentView === 'overview') UI.renderCurrentView();
      });
    }

    // FIX 4.2 — Le flotte proprie si aggiornano da sole (partenza, ritorno, rientro assedi)
    if (window.UniversumMP?.listenOwnFleets) {
      st.unsubOwnFleetsListener = window.UniversumMP.listenOwnFleets(universe, (ownList) => {
        if (!isCurrent()) return;
        universe.fleetsInFlight = ownList;
        if (['overview', 'movements'].includes(st.currentView)) UI.renderCurrentView();
      });
    }

    // FIX 2.9 — Pianeti propri: variazioni in arrivo, pianeti persi (conquista) o acquisiti
    if (window.UniversumMP?.listenOwnPlanets) {
      st.unsubOwnPlanetsListener = window.UniversumMP.listenOwnPlanets(universe, ({ gained, needSync }) => {
        if (!isCurrent()) return;
        if (gained.length > 0) {
          gained.forEach((p) => UI.toast(`Nuovo pianeta nel tuo impero: ${p.name}`, 'success'));
          UI.refreshPlanetSelector?.();
        }
        if (needSync) UI._requestReconcileSync();
        else if (gained.length > 0 && st.currentView === 'overview') UI.renderCurrentView();
      });
    }

    UI.configureGameShellUI();
    UI.refreshPlanetSelector();
    UI.updateTopBarNumbers();
    // Il reset del loop annulla anche il canvas precedente: va fatto prima di montare la Panoramica.
    UI.startGameLoop();
    UI.switchView('overview');
    const report=universe.onlineAbsenceReport;
    if (report) {
      delete universe.onlineAbsenceReport;
      UI.openModal('RAPPORTO DI ASSENZA ONLINE', `
        <p>Periodo dall'ultimo salvataggio registrato: <strong>${UI.formatDuration(report.seconds)}</strong></p>
        <p class="text-muted">Il periodo parte dal precedente salvataggio online. Il tempo tra due consultazioni della schermata può essere diverso.</p>
        ${report.covered ? `<p>Produzione netta maturata sui pianeti verificabili (${report.covered}/${report.total})</p>
        <div>Metallo <strong class="text-metal">${UI.formatNum(report.gained.metal)}</strong></div>
        <div>Cristallo <strong class="text-crystal">${UI.formatNum(report.gained.crystal)}</strong></div>
        <div>Deuterio <strong class="text-deuterium">${UI.formatNum(report.gained.deuterium)}</strong></div>`
          : '<p>Produzione non ricostruibile dai salvataggi disponibili.</p>'}
      `);
    }
  };


  UI.installRecoveredOnlineGame = function (universe) {
    try {
      UI.stopGameLoop();
      UI.startOnlineGame(universe);
      if (UI.state.currentUniverse!==universe || !UI.state.isMultiplayerMode) throw Error('Installazione non completata.');
    } catch (error) {
      UI._ordinaryEntryGeneration++;
      UI.state.currentUniverse=null;
      UI.state.isMultiplayerMode=false;
      for (const stop of [UI.stopGameLoop,UI.cleanupMultiplayerListeners,UI.closeResourceDeposit,UI.closeActionConfirmation,UI.closeModal,UI.updateOrdinaryDeparturePanel]) {
        try { stop?.(); } catch (e) { console.warn('[MP] Arresto dopo recupero:',e); }
      }
      document.getElementById('screen-game')?.classList.add('hidden');
      document.getElementById('screen-lobby')?.classList.remove('hidden');
      document.body.classList.add('lobby-black');
      throw error;
    }
  };

  UI.bindGlobalUIEvents = function () {
    const st = UI.state;
    // Il pannello resta utilizzabile anche se un rendering asincrono precedente
    // ha terminato sul viewport nascosto. Blocca i controlli esterni e i modali.
    const guard=event=>{
      if (!UI.pendingDeparture() && !st.economyMutation) return;
      const target=event.target;
      if (target?.closest?.('[data-at05-control],#btn-back-lobby,#action-confirm-cancel,#action-confirm-close')) return;
      if (target?.closest?.('#screen-game,#universal-modal,#mobile-menu-drawer')) {
        event.preventDefault();event.stopImmediatePropagation();UI.updateOrdinaryDeparturePanel();
      }
    };
    for (const event of ['click','submit','change']) document.addEventListener(event,guard,true);
    document.getElementById('active-planet-select')?.addEventListener('change', (e) => {
      if (!st.currentUniverse) return;
      st.currentUniverse.activePlanetId = e.target.value;
      UI.updateTopBarNumbers();
      UI.renderCurrentView();
      UI.playSound('click');
    });

    document.getElementById('btn-turbo-toggle')?.addEventListener('click', async () => {
      if (!st.currentUniverse || st.isMultiplayerMode || st.currentUniverse.turboEnabled === false) return;
      const res = window.UniversumEngine.activateTurbo(st.currentUniverse);
      await UI.persistUniverseState();
      UI.updateTopBarNumbers();
      UI.playSound('success');
      UI.toast(`TURBO 2x attivo (${UI.formatDuration(res.remainingSec)})!`, 'creative');
    });

    document.querySelectorAll('#creative-quick-bar [data-creative]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!st.currentUniverse || st.isMultiplayerMode) return;
        try {
          const msg = window.UniversumEngine.applyCreativeCheat(
            st.currentUniverse,
            UI.getActivePlanetIndex(),
            btn.dataset.creative
          );
          await UI.persistUniverseState();
          UI.updateTopBarNumbers();
          UI.renderCurrentView();
          UI.playSound('complete');
          UI.toast(msg, 'creative');
        } catch (err) {
          UI.toast(err.message, 'error');
        }
      });
    });

    document.querySelectorAll('.sidebar-btn[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => UI.switchView(btn.dataset.view));
    });

    document.querySelectorAll('.nav-tab-btn[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => UI.switchView(btn.dataset.view));
    });

    const drawer = document.getElementById('mobile-menu-drawer');
    document.getElementById('btn-mobile-menu')?.addEventListener('click', () => {
      UI.playSound('click');
      drawer?.classList.remove('hidden');
    });
    document.getElementById('btn-close-drawer')?.addEventListener('click', () => {
      drawer?.classList.add('hidden');
    });
    drawer?.addEventListener('click', (e) => {
      if (e.target === drawer) drawer.classList.add('hidden');
    });

    document.querySelectorAll('.drawer-item[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => UI.switchView(btn.dataset.view));
    });

    document.getElementById('drawer-btn-lobby')?.addEventListener('click', () => {
      drawer?.classList.add('hidden');
      UI.switchView('saves');
    });

    document.getElementById('btn-back-lobby')?.addEventListener('click', async () => {
      await UI.exitActiveGameToLobby();
    });

    if (window.UniversumEngine && typeof window.UniversumEngine.bindAutoSave === 'function') {
      window.UniversumEngine.bindAutoSave(() => (st.isMultiplayerMode ? null : st.currentUniverse));
    }
  };


  UI.init = function () {
    UI.generateDynamicPWAIcon();
    UI.setupLobbyTabs();
    UI.bindGlobalUIEvents();
  };


  document.addEventListener('DOMContentLoaded', UI.init);
})();
