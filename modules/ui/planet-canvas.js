/** UNIVERSUM / modules/ui/planet-canvas.js — modulo estratto conservando la logica originale. */
(function () {
  'use strict';

  const UI = window.UniversumUI;
  const fuelFormat=new Intl.NumberFormat('it-IT',{maximumFractionDigits:2});


  // =========================================================
  // CANVAS PANORAMICA — Luna + Bacino Spaziale orbitante
  // =========================================================
  UI.stopPlanetCanvas = function () {
    const st = UI.state;
    if (st.planetAnimId !== null && st.planetAnimId !== undefined) {
      cancelAnimationFrame(st.planetAnimId);
      st.planetAnimId = null;
    }
    if (st.planetAnimObserver) {
      st.planetAnimObserver.disconnect();
      st.planetAnimObserver = null;
    }
    if (st.planetAnimVisibilityHandler) {
      document.removeEventListener('visibilitychange', st.planetAnimVisibilityHandler);
      st.planetAnimVisibilityHandler = null;
    }
  };

  UI.startPlanetCanvas = function (planet) {
    const st = UI.state;
    UI.stopPlanetCanvas();
    const canvas = document.getElementById('overview-planet-canvas');
    if (!canvas || !planet) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const radius = 56;

    const temp = Number(planet.maxTemp ?? 25);
    let palette = { core: '#00c853', mid: '#0277bd', dark: '#011627', atmo: 'rgba(0, 210, 255, 0.35)', rings: false };
    if (temp < -20) {
      palette = { core: '#e0f7fa', mid: '#00b0ff', dark: '#051937', atmo: 'rgba(128, 216, 255, 0.45)', rings: true };
    } else if (temp > 50) {
      palette = { core: '#ffab00', mid: '#dd2c00', dark: '#1a0500', atmo: 'rgba(255, 110, 64, 0.4)', rings: false };
    }

    // Gradienti indipendenti da angolo e fase: istanziati una volta per pianeta.
    const halo = ctx.createRadialGradient(cx, cy, radius * 0.85, cx, cy, radius * 1.45);
    halo.addColorStop(0, palette.atmo);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    const grad = ctx.createRadialGradient(cx - radius * 0.38, cy - radius * 0.35, radius * 0.1, cx, cy, radius);
    grad.addColorStop(0, palette.core);
    grad.addColorStop(0.55, palette.mid);
    grad.addColorStop(1, palette.dark);
    const shadowGrad = ctx.createLinearGradient(cx - radius, cy, cx + radius, cy + radius * 0.4);
    shadowGrad.addColorStop(0, 'rgba(0,0,0,0)');
    shadowGrad.addColorStop(0.65, 'rgba(2,2,10,0.35)');
    shadowGrad.addColorStop(1, 'rgba(2,2,10,0.88)');
    // Bacino: il suo gradiente e' relativo alla trasformazione locale, non all'orbita.
    const hubGrad = ctx.createRadialGradient(-1, -1, 0.5, 0, 0, 5);
    hubGrad.addColorStop(0, '#b9f6ca');
    hubGrad.addColorStop(0.6, '#00e676');
    hubGrad.addColorStop(1, '#004d40');

    const moonGrad = ctx.createRadialGradient(-3,-3,2,0,0,11);
    moonGrad.addColorStop(0,'#eceff1');
    moonGrad.addColorStop(1,'#37474f');
    function drawSatellite(front) {
      const moon = Boolean(planet.moon);
      const angle = st.planetAnimAngle * (moon ? 1.8 : 1.2);
      if ((Math.sin(angle) >= 0) !== front) return;
      if (moon) {
        const mx = cx + Math.cos(angle) * (radius + 26);
        const my = cy + Math.sin(angle) * 18;
        ctx.save();
        ctx.translate(mx,my);
        ctx.fillStyle = moonGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (planet.bacinoSpaziale && planet.bacinoSpaziale.status === 'active') {
        // Bacino Spaziale orbitante: orbita più lenta e più ampia della luna
        const bx = cx + Math.cos(angle) * (radius + 32);
        const by = cy + Math.sin(angle) * 20;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(-0.32);

        // Anello orbitale del bacino
        ctx.strokeStyle = 'rgba(0, 230, 118, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 13, 4.8, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Bracci di attracco
        ctx.strokeStyle = '#90a4ae';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-10, 0); ctx.lineTo(-3, 0);
        ctx.moveTo(3, 0); ctx.lineTo(10, 0);
        ctx.stroke();

        // Hub centrale
        ctx.fillStyle = hubGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();

        // Alone verde del bacino attivo
        ctx.shadowColor = '#00e676';
        ctx.shadowBlur = 9;
        ctx.strokeStyle = 'rgba(0, 230, 118, 0.75)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    let lastPlanetFrame;
    let inViewport = true; // Conserva l'immagine al primo ingresso, prima della notifica asincrona.
    const gameVisible = () => st.currentView === 'overview' &&
      canvas.isConnected !== false && !document.getElementById('screen-game')?.classList.contains('hidden');
    function drawFrame(timestamp = 0) {
      // Un callback scaduto non deve cancellare il rendering del pianeta successivo.
      if (st.planetAnimVisibilityHandler !== onVisibility) return;
      st.planetAnimId = null;
      if (!gameVisible()) { UI.stopPlanetCanvas(); return; }
      if (document.hidden || !inViewport) return; // Visibility/intersection riattivano il solo ciclo richiesto.
      st.planetAnimId = requestAnimationFrame(drawFrame);
      if (lastPlanetFrame !== undefined && timestamp - lastPlanetFrame < 1000 / 24) return;
      lastPlanetFrame = timestamp;
      st.planetAnimAngle += 0.02;
      ctx.clearRect(0, 0, w, h);

      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.45, 0, Math.PI * 2);
      ctx.fill();

      if (palette.rings || planet.fieldsMax >= 250) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-0.32);
        ctx.strokeStyle = 'rgba(0, 210, 255, 0.35)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * 1.65, radius * 0.42, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }


      drawSatellite(false);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = grad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      const drift = Math.sin(st.planetAnimAngle) * 18;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.ellipse(cx + drift, cy - 18, 44, 8, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - drift * 0.8, cy + 16, 38, 6, -0.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = shadowGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.restore();

      if (palette.rings || planet.fieldsMax >= 250) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-0.32);
        ctx.strokeStyle = 'rgba(0, 210, 255, 0.55)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * 1.65, radius * 0.42, 0, 0, Math.PI);
        ctx.stroke();
        ctx.restore();
      }

      drawSatellite(true);
    }

    function onVisibility() {
      if (document.hidden || !inViewport || !gameVisible()) {
        if (st.planetAnimId != null) cancelAnimationFrame(st.planetAnimId);
        st.planetAnimId = null;
      } else if (st.planetAnimId == null) {
        drawFrame(performance.now());
      }
    }
    st.planetAnimVisibilityHandler = onVisibility;
    document.addEventListener('visibilitychange', onVisibility);
    if (typeof IntersectionObserver === 'function') {
      st.planetAnimObserver = new IntersectionObserver(entries => {
        if (st.planetAnimVisibilityHandler !== onVisibility || !entries.length) return;
        inViewport = entries[entries.length-1].isIntersecting;
        onVisibility();
      });
      st.planetAnimObserver.observe(canvas);
    }
    onVisibility();
  };


  UI.refreshPlanetSelector = function () {
    const select = document.getElementById('active-planet-select');
    const uni = UI.state.currentUniverse;
    if (!select || !uni) return;
    const activeIdx = UI.getActivePlanetIndex();
    select.innerHTML = uni.planets.map((p, idx) =>
      `<option value="${p.id}" ${idx === activeIdx ? 'selected' : ''}>${UI.escapeHTML(p.name)} [${p.coords.g}:${p.coords.s}:${p.coords.p}]${p.moon ? ' [LUNA]' : ''}</option>`
    ).join('');
  };


  UI.updateTopBarNumbers = function () {
    const st = UI.state;
    const uni = st.currentUniverse;
    if (!uni) return;
    const planet = UI.getActivePlanet();
    if (!planet) return;

    const prod = window.UniversumEngine.getPlanetProduction(planet, uni);
    const mEl = document.getElementById('res-metal-val');
    const cEl = document.getElementById('res-crystal-val');
    const dEl = document.getElementById('res-deuterium-val');
    const eEl = document.getElementById('res-energy-val');
    // Evita scritture DOM ogni secondo quando il deposito e' fermo o pieno.
    const setValue = (el, value) => {
      if (el && el.textContent !== value) el.textContent = value;
    };

    if (uni.creativeMode && !st.isMultiplayerMode) {
      setValue(mEl, '∞');
      setValue(cEl, '∞');
      setValue(dEl, '∞');
      setValue(eEl, '∞');
    } else {
      setValue(mEl, UI.formatNum(planet.resources.metal));
      setValue(cEl, UI.formatNum(planet.resources.crystal));
      setValue(dEl, UI.formatNum(planet.resources.deuterium));
      if (eEl) {
        setValue(eEl, `${UI.formatNum(prod.energyBalance)} / ${UI.formatNum(prod.energyProduced)}`);
        const color = prod.energyBalance < 0 ? 'var(--btn-red)' : 'var(--res-energy)';
        if (eEl.style.color !== color) eEl.style.color = color;
      }
    }

    // Utilizza la produzione gia' calcolata: nessuna nuova chiamata al motore o a Firestore.
    UI.updateResourceDeposits?.(planet, prod, uni);
    const fusionFuel=document.getElementById('fusion-current-fuel');
    if (fusionFuel) setValue(fusionFuel,fuelFormat.format(prod.fusionFuelPerHour ?? 0));
    const fusionNominal=document.getElementById('fusion-current-nominal');
    if (fusionNominal) setValue(fusionNominal,fuelFormat.format(prod.fusionNominalFuelPerHour ?? 0));

    const turboBtn = document.getElementById('btn-turbo-toggle');
    if (turboBtn) {
      turboBtn.classList.toggle('hidden', st.isMultiplayerMode || uni.turboEnabled === false);
      if (st.isMultiplayerMode || uni.turboEnabled === false) return;
      const remTurbo = Math.max(0, Math.ceil(((uni.turboUntil || 0) - Date.now()) / 1000));
      if (remTurbo > 0) {
        turboBtn.classList.add('active');
        const label = `${UI.svgIcon('bolt')} ${UI.formatDuration(remTurbo)}`;
        if (turboBtn.innerHTML !== label) turboBtn.innerHTML = label;
      } else {
        turboBtn.classList.remove('active');
        const label = `${UI.svgIcon('bolt')} TURBO`;
        if (turboBtn.innerHTML !== label) turboBtn.innerHTML = label;
      }
    }
  };
})();
