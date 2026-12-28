/**
 * UNIVERSUM — Pagina Guida / Aiuto
 * Genera dinamicamente le sezioni a partire da window.UniversumData.
 * Accessibile da sidebar (desktop) e drawer (mobile) via data-view="guide".
 */
(function () {
  'use strict';

  const UI = window.UniversumUI;
  if (!UI) return;

  // Stato locale della guida (non persistito)
  const guideState = {
    openSections: new Set(['intro']),
    searchQuery: ''
  };

  // =========================================================
  // HELPERS DI RENDER
  // =========================================================
  function _esc(str) { return UI.escapeHTML(String(str ?? '')); }
  function _num(n) { return UI.formatNum(Number(n) || 0); }

  // L'indice cerca il testo delle schede, non genera le immagini.
  let buildingSearchIndex = false;
  function _artTag(...args) { return buildingSearchIndex ? ' ' : UI.artTag(...args); }

  function _linkTo(view, label) {
    if (!view) return '';
    return `<button type="button" class="btn btn-blue btn-sm guide-go" data-view="${_esc(view)}" style="margin-top:6px;">→ ${_esc(label || 'VAI ALLA SEZIONE')}</button>`;
  }

  function _sectionHeader(title, subtitle) {
    return `<div style="margin-bottom:10px;">
      <h3 style="font-size:1rem; color:var(--res-crystal); margin-bottom:4px;">${_esc(title)}</h3>
      ${subtitle ? `<p class="text-muted" style="font-size:0.9rem;">${_esc(subtitle)}</p>` : ''}
    </div>`;
  }

  function _dataCard(item, kind, opts = {}) {
    const art = opts.artId ? _artTag(opts.artId, 'unit-art-sm', item.name) : '';
    const cost = item.cost || item.baseCost || {};
    const hasCost = (cost.metal > 0 || cost.crystal > 0 || cost.deuterium > 0);
    const req = item.requirements || {};
    const reqParts = [];
    if (req.buildings) for (const [k, v] of Object.entries(req.buildings)) reqParts.push(`${(window.UniversumData.BUILDINGS[k]?.name || k)} Lv.${v}`);
    if (req.moonBuildings) for (const [k, v] of Object.entries(req.moonBuildings)) reqParts.push(`${(window.UniversumData.MOON_BUILDINGS[k]?.name || k)} Lv.${v}`);
    if (req.researches) for (const [k, v] of Object.entries(req.researches)) reqParts.push(`${(window.UniversumData.RESEARCHES[k]?.name || k)} Lv.${v}`);

    const stats = [];
    if (typeof item.attack === 'number') stats.push(`${UI.svgIcon('sword')} ${_num(item.attack)}`);
    if (typeof item.shield === 'number') stats.push(`${UI.svgIcon('shield')} ${_num(item.shield)}`);
    if (typeof item.hull === 'number') stats.push(`${UI.svgIcon('hull')} ${_num(item.hull)}`);
    if (typeof item.cargo === 'number' && item.cargo > 0) stats.push(`${UI.svgIcon('cargo')} ${_num(item.cargo)}`);
    if (typeof item.fuelConsumption === 'number' && item.speed > 0) stats.push(`Consumo base: ${_num(item.fuelConsumption)} D`);
    if (typeof item.speed === 'number' && item.speed > 0) stats.push(`${UI.svgIcon('bolt')} ${_num(item.speed)}`);

    return `<div class="glass-panel" style="padding:12px; margin-bottom:8px; display:flex; flex-direction:column; gap:6px;">
      <div style="display:flex; gap:10px; align-items:flex-start;">
        ${art}
        <div style="flex:1; min-width:0;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
            <strong style="font-size:0.98rem;">${_esc(item.name || item.id)}</strong>
            ${opts.badge ? `<span class="badge badge-blue">${_esc(opts.badge)}</span>` : ''}
          </div>
          <p class="text-muted" style="font-size:0.86rem; margin-top:2px;">${_esc(item.description || '')}</p>
        </div>
      </div>
      ${stats.length ? `<div style="display:flex; flex-wrap:wrap; gap:8px; font-size:0.82rem; color:var(--res-crystal);">${stats.map((s) => `<span>${s}</span>`).join('')}</div>` : ''}
      ${hasCost ? `<div style="display:flex; flex-wrap:wrap; gap:8px; font-size:0.82rem; font-weight:700;">
        ${cost.metal > 0 ? `<span class="cost-item text-metal">M ${_num(cost.metal)}</span>` : ''}
        ${cost.crystal > 0 ? `<span class="cost-item text-crystal">C ${_num(cost.crystal)}</span>` : ''}
        ${cost.deuterium > 0 ? `<span class="cost-item text-deuterium">D ${_num(cost.deuterium)}</span>` : ''}
      </div>` : ''}
            ${reqParts.length ? `<p class="text-muted" style="font-size:0.82rem;">${UI.svgIcon('lock')} Richiede: ${_esc(reqParts.join(', '))}</p>` : ''}
        ${opts.hint ? `<p class="text-muted" style="font-size:0.82rem; font-style:italic;">Suggerimento: ${_esc(opts.hint)}</p>` : ''}
    </div>`;
  }

  function _missionCard(missionId, label, what, when, risk) {
    return `<div class="glass-panel" style="padding:12px; margin-bottom:8px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
        <strong style="font-size:0.98rem;">${_esc(label)}</strong>
        <span class="badge badge-neutral">${_esc(missionId)}</span>
      </div>
      <p style="font-size:0.9rem; margin-bottom:4px;"><strong>Cosa fa:</strong> ${_esc(what)}</p>
      <p class="text-muted" style="font-size:0.86rem; margin-bottom:4px;"><strong>Quando usarla:</strong> ${_esc(when)}</p>
      <p class="text-muted" style="font-size:0.86rem;"><strong>Rischi / note:</strong> ${_esc(risk)}</p>
    </div>`;
  }

  function _imageHeader(artId, title, subtitle) {
    return `<div style="display:flex; gap:12px; align-items:center; margin-bottom:10px;">
      ${_artTag(artId, 'unit-art', title)}
      <div>
        <h3 style="font-size:1.05rem; color:var(--res-crystal); margin-bottom:4px;">${_esc(title)}</h3>
        ${subtitle ? `<p class="text-muted" style="font-size:0.88rem;">${_esc(subtitle)}</p>` : ''}
      </div>
    </div>`;
  }

  // =========================================================
  // SEZIONI DELLA GUIDA
  // =========================================================
  function renderIntro() {
    return `${_sectionHeader('Come si gioca', 'Espandi il tuo impero in tempo reale, in un universo offline o online.')}
    <div class="glass-panel" style="padding:14px;">
      <ol style="padding-left:18px; font-size:0.9rem; line-height:1.7;">
        <li><strong>Panoramica:</strong> scegli il pianeta e controlla risorse, produzione oraria e lavori in corso.</li>
        <li><strong>Edifici e Ricerche:</strong> costruisci le miniere e alimentale; sviluppa il Cantiere e le tecnologie richieste per la flotta.</li>
        <li><strong>Galassia e Flotta:</strong> trova un bersaglio o uno slot libero, verifica rotta, tempo, carburante e stiva, poi lancia la missione.</li>
        <li><strong>Movimenti e Rapporti:</strong> segui partenze, arrivi, orbite e rientri; consulta gli esiti prima della prossima partenza.</li>
        <li><strong>Espandi:</strong> colonizza altri pianeti e scopri la Luna o il Bacino Spaziale, le unità speciali e la Galattica.</li>
      </ol>
    </div>
    ${_linkTo('overview', 'VAI A PANORAMICA')}`;
  }

  function renderResources() {
    return `${_sectionHeader('Risorse, energia e formule', 'M = metallo, C = cristallo, D = deuterio.')}
    <div class="glass-panel" style="padding:12px; margin-bottom:8px; overflow-wrap:anywhere;">
      <p><strong>Produzione:</strong> le miniere e il sintetizzatore producono M/C/D. Il deuterio alimenta anche i viaggi e la fusione; i pianeti freddi danno più produzione base di deuterio.</p>
      <p><strong>Energia:</strong> Centrale Solare, Satelliti Solari e Reattore a Fusione alimentano le miniere. Un deficit riduce la produzione delle miniere. La fusione consuma deuterio. Controlla il saldo e la produzione netta in Panoramica.</p>
      <p><strong>Depositi:</strong> ogni risorsa ha una propria capacità. Formula: 5.000 × ⌊2,5 × e<sup>20L/33</sup>⌋, dove L è il livello del deposito. A livello 0 il limite è 10.000 per risorsa. Una volta pieno, la produzione non aggiunge altro a quel deposito.</p>
      <p><strong>Costi di livello:</strong> per ogni risorsa, arrotonda per difetto il costo base per il fattore del catalogo elevato a (livello di arrivo − 1). Per i lotti controlla quantità, disponibilità e preventivo prima di confermare.</p>
      <p><strong>Velocità:</strong> il moltiplicatore economico non è il moltiplicatore di viaggio. Il preventivo in Flotta usa distanza, nave più lenta, propulsori, velocità militare e spinta selezionata. Una spinta più bassa riduce il carburante e allunga il viaggio.</p>
    </div>
    ${_linkTo('overview', 'CONTROLLA LA PRODUZIONE')}`;
  }

  function renderBuildings() {
    const Data = window.UniversumData;
    return `${_sectionHeader('Edifici Planetari', 'Edifici planetari, costi base e requisiti; il costo del prossimo livello è in Edifici.')}
    ${Object.values(Data.BUILDINGS).map((b) => _dataCard(b, 'building', { artId: b.id, hint: b.id === 'hiddenBunker' ? 'Protegge solo il deuterio, 2% per livello fino al 18%.' : b.id === 'terraformer' ? 'Aggiunge +5 campi per livello.' : '' })).join('')}
    ${_linkTo('buildings', 'VAI A EDIFICI')}`;
  }

  function renderResearch() {
    const Data = window.UniversumData;
    const groups = {
      'Economia & Produzione': ['energyTech', 'plasmaTech', 'intergalacticNetwork'],
      'Propulsione & Velocità': ['combustionDrive', 'impulseDrive', 'hyperspaceDrive', 'hyperspaceTech'],
      'Militare & Difesa': ['weaponsTech', 'shieldingTech', 'armourTech'],
      'Spionaggio, comando ed esplorazione': ['espionageTech', 'computerTech', 'astrophysics', 'expeditionTech'],
      'Lune & Portali': ['lunarTech', 'jumpGateTech'],
      'Armi Speciali': ['laserTech', 'ionTech', 'deathStarTech'],
      'Galattica (Ricerche Planetarie)': ['quantumPhysics', 'jumpPropulsion', 'mobilePlanetaryStructure', 'stellarReactor', 'spatialTerraforming'],
      'Cantieri Orbitali (Ricerca Planetaria)': ['megastructureEngineering']
    };
    const grouped = new Set(Object.values(groups).flat());
    const ungrouped = Object.keys(Data.RESEARCHES).filter(id => !grouped.has(id));
    if (ungrouped.length) groups['Altre ricerche'] = ungrouped;
    return `${_sectionHeader('Ricerche', 'Ricerche imperiali condivise; tecnologie Galattica e Ingegneria Megastrutturale locali al pianeta. Il catalogo mostra costi base.')}
    <div class="glass-panel" style="padding:12px; margin-bottom:10px;">
      <p style="font-size:0.9rem;">Le ricerche <strong>imperiali</strong> condividono una sola coda nell'Impero. Ogni pianeta può condurre contemporaneamente una <strong>ricerca locale</strong>, usando esclusivamente il proprio laboratorio. I laboratori impegnati nelle locali non contribuiscono alla Rete Intergalattica finché sono occupati. Ogni livello costa e richiede tempo secondo il proprio catalogo.</p>
      <p class="text-muted" style="font-size:0.86rem; margin-top:6px;">Le ricerche Galattica devono essere sviluppate SUL PIANETA del Bacino che la costruirà: ${_esc(Object.entries(Data.GALATTICA.requirements.researches).map(([id, level]) => `${Data.RESEARCHES[id]?.name || id} ${level}`).join(', '))}.</p>
    </div>
    ${Object.entries(groups).map(([group, ids]) => `
      <h4 style="font-size:0.9rem; color:var(--res-crystal); margin:10px 0 8px;">${_esc(group)}</h4>
      ${ids.map((id) => Data.RESEARCHES[id] ? _dataCard(Data.RESEARCHES[id], 'research', { artId: id }) : '').join('')}
    `).join('')}
    ${_linkTo('research', 'VAI A RICERCHE')}`;
  }

  function renderShips() {
    const Data = window.UniversumData;
    const order = Object.keys(Data.SHIPS);
    return `${_sectionHeader('Navi', 'Catalogo delle navi, statistiche base, costi e requisiti.')}
    ${order.map((id) => {
      const s = Data.SHIPS[id];
      if (!s) return '';
      const hints = {
        raider: 'Costruibile nel Bacino Spaziale, parte soltanto per Razzia.',
        invictus: 'Costruibile solo nel Bacino Spaziale (max 4 per Bacino).',
        crepuscolo: 'Costruibile solo in un Bacino attualmente libero, max 1 per Impero.',
        deathStar: 'Richiede Tecnologia Gravitonica Suprema. Può distruggere Lune/Bacini.',
        colonyShip: 'Necessaria per fondare nuove colonie (missione Colonizzazione).',
        recycler: 'Necessaria per raccogliere detriti dopo una battaglia (missione Riciclaggio).',
        espionageProbe: 'Necessaria per le missioni Spionaggio (almeno 1 nella flotta).',
        mothership: 'Trasporta fino a 50 navi leggere nell\'hangar.',
        solarSatellite: 'Non si può usare in missione, resta in orbita al pianeta.'
      };
      return _dataCard(s, 'ship', { artId: id, hint: hints[id] || '' });
    }).join('')}
    ${_linkTo('shipyard', 'VAI A CANTIERE')}`;
  }

  function renderDefenses() {
    const Data = window.UniversumData;
    return `${_sectionHeader('Difese Planetarie', 'Catalogo delle difese installabili e relativi limiti.')}
    <div class="glass-panel" style="padding:12px; margin-bottom:10px;">
      <p style="font-size:0.9rem;">Le difese <strong>non si spostano</strong> e non si possono inviare in missione. Dopo una battaglia, una parte delle difese distrutte può essere riparata automaticamente. I missili nel silo restano fuori dalle battaglie ordinarie.</p>
      <h3 style="margin:12px 0">Bombardamento planetario</h3>
      <p>Costruisci il Silo missilistico negli Edifici. Ogni livello aggiunge 10 posti, inclusi quelli prenotati in coda. Dal livello 2 puoi produrre antibalistici da un posto. Dal livello 4, con Propulsore a Impulso 1, puoi costruire missili interplanetari da due posti. In Difesa Planetaria puoi smantellare le scorte senza rimborso.</p>
      <p>In Galassia scegli Bombarda, indica la difesa prioritaria e conferma la quantità. La gittata è di 5 sistemi per livello di Impulso meno 1, nella stessa galassia. A livello 1 raggiungi 4 sistemi in entrambe le direzioni. Durante un embargo o un’occupazione il lancio da o verso il pianeta coinvolto è bloccato.</p>
      <p>L’impatto è immediato. Ogni antibalistico distrugge una testata e si consuma. Ogni missile superstite infligge 12.000 danni, più il 10% per livello di Armi. Conta lo scafo delle difese, aumentato del 10% per livello di Corazze. Gli scudi non assorbono danni. Il danno residuo passa alle altre difese nell’ordine del menu. Le strutture distrutte non vengono riparate. Controlla l’esito in Rapporti.</p>
    </div>
    ${Object.values(Data.DEFENSES).map((d) => _dataCard(d, 'defense', { artId: d.id, badge: d.maxCount ? `Max ${d.maxCount}` : '' })).join('')}
    ${_linkTo('defense', 'VAI A DIFESA')}`;
  }

  function renderMoon() {
    const Data = window.UniversumData;
    return `${_imageHeader('lunarBase', 'Luna', 'Slot orbitale: si può formare dai detriti di una battaglia. Vedi anche il Mercante di Lune; la creazione manuale è per la Creativa.')}
    <div class="glass-panel" style="padding:12px; margin-bottom:10px;">
      <p style="font-size:0.9rem; margin-bottom:6px;">Una Luna occupa lo slot orbitale del pianeta. Fornisce campi extra e permette di costruire:</p>
      <ul style="padding-left:18px; font-size:0.9rem; line-height:1.6;">
        <li>Cantiere Segreto (navi a -20% tempo, +20% costo)</li>
        <li>Falange di Sensori (vede flotte nemiche in arrivo nei sistemi vicini)</li>
        <li>Portale Iperspaziale (teletrasporta flotte tra Lune)</li>
      </ul>
      <p class="text-muted" style="font-size:0.86rem; margin-top:6px;">Luna e Bacino Spaziale sono <strong>mutuamente esclusivi</strong>: su un pianeta hai l'uno o l'altro, mai entrambi.</p>
    </div>
    <h4 style="font-size:0.9rem; color:var(--res-crystal); margin:10px 0 8px;">Edifici Lunari</h4>
    ${Object.values(Data.MOON_BUILDINGS).map((mb) => _dataCard(mb, 'moonBuilding', { artId: mb.id })).join('')}
    ${_linkTo('moon', 'VAI A LUNA')}`;
  }

  function renderBacino() {
    const Data = window.UniversumData;
    const B = Data.BACINO_SPAZIALE;
    return `${_imageHeader('bacinoSpaziale', 'Bacino Spaziale', 'Alternativa alla Luna: cantiere orbitale pagato a rate giornaliere.')}
      <p class="text-muted">Nuovo Bacino: su QUESTO pianeta Ingegneria Megastrutturale Lv.5, Laboratorio Lv.10, Fabbrica Robot Lv.10 e Cantiere Navale Lv.12; nell'Impero Tecnologia Iperspaziale Lv.6. Una ricerca planetaria usa solo il proprio laboratorio; le ricerche imperiali usano i laboratori liberi della Rete Intergalattica. Le due tipologie procedono in parallelo.</p>
    <div class="glass-panel" style="padding:12px; margin-bottom:10px;">
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Costo totale:</strong> ${_num(B.totalCost.metal)} M · ${_num(B.totalCost.crystal)} C · ${_num(B.totalCost.deuterium)} D</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Rata giornaliera:</strong> ${_num(B.dailyCost.metal)} M · ${_num(B.dailyCost.crystal)} C · ${_num(B.dailyCost.deuterium)} D</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Durata:</strong> ${B.totalDays} giorni reali (non scalati dalla velocità dell'universo).</p>
      <p class="text-muted" style="font-size:0.86rem;">Se non paghi una rata, il cantiere si ferma e riprende quando torni a pagarla. Al termine occupa lo slot orbitale al posto della Luna.</p>
    </div>
    <div class="glass-panel" style="padding:12px;">
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Cosa sblocca:</strong></p>
      <ul style="padding-left:18px; font-size:0.9rem; line-height:1.6;">
        <li><strong>Invictus</strong> — ammiraglia da battaglia (max 4 per Bacino).</li>
        <li><strong>Crepuscolo degli Dei</strong> — nave unica d'Impero, solo in un Bacino attualmente libero.</li>
        <li><strong>Razziatori</strong> — lotti costruiti nel Bacino attivo; una commessa alla volta, senza togliere dal Bacino le unità speciali già costruite.</li>
        <li><strong>Galattica</strong> — nave-pianeta che prende il posto del Bacino stesso.</li>
      </ul>
      <p class="text-muted" style="font-size:0.86rem; margin-top:6px;">Distruggibile con Morte Nera (missione Distruzione Luna/Bacino). Se distrutto, si forma una Luna dai detriti.</p>
    </div>
    ${_linkTo('moon', 'VAI A BACINO (vista Luna)')}`;
  }

  function renderInvictus() {
    const Data = window.UniversumData;
    const I = Data.INVICTUS;
    const ship = Data.SHIPS.invictus;
    return `${_imageHeader('invictus', 'Invictus', 'Ammiraglia legata a un Bacino Spaziale.')}
    <div class="glass-panel" style="padding:12px; margin-bottom:10px;">
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Costo per unità:</strong> ${_num(ship.cost.metal)} M · ${_num(ship.cost.crystal)} C · ${_num(ship.cost.deuterium)} D</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Rate:</strong> ${_num(I.dailyCost.metal)} M · ${_num(I.dailyCost.crystal)} C · ${_num(I.dailyCost.deuterium)} D al giorno per ${I.totalDays} giorni.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Limite:</strong> max ${I.maxPerBacino} per Bacino (attive + in costruzione).</p>
      <p style="font-size:0.9rem;"><strong>Salto Invictus:</strong> ${_num(I.jumpDeuteriumPerShip)} D per nave ogni ${I.jumpSystemsStep} sistemi (non salta tra galassie).</p>
    </div>
    <div class="glass-panel" style="padding:12px;">
      <p style="font-size:0.9rem;">Per un viaggio di flotta, controlla il consumo totale, incluso l’eventuale supplemento Invictus; è distinto dal salto. L'Invictus è vincolata al <strong>Bacino di nascita</strong>: se il Bacino viene distrutto durante la missione, l'Invictus diventa detriti al rientro. Se perde (o vince) e torna danneggiata, resta al Bacino per ripararsi.</p>
    </div>
    ${_linkTo('moon', 'VAI AL BACINO')}`;
  }

  function renderCrepuscolo() {
    const Data = window.UniversumData;
    const C = Data.CREPUSCOLO;
    const ship = Data.SHIPS.crepuscolo;
    return `${_imageHeader('crepuscolo', 'Crepuscolo degli Dei', 'La nave più potente dell\'Impero. Unica.')}
    <div class="glass-panel" style="padding:12px; margin-bottom:10px;">
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Come si ottiene:</strong></p>
      <ol style="padding-left:18px; font-size:0.9rem; line-height:1.6;">
        <li><strong>Costruzione diretta</strong> — in un Bacino <em>attualmente libero da navi</em> (Bacino Vuoto). Costo: ${_num(ship.cost.metal)} M · ${_num(ship.cost.crystal)} C · ${_num(ship.cost.deuterium)} D. Rate: ${_num(C.dailyCost.metal)} M · ${_num(C.dailyCost.crystal)} C · ${_num(C.dailyCost.deuterium)} D al giorno per ${C.buildDays} giorni reali.</li>
        <li><strong>Relitto da esplorazione</strong> — missione Esplorazione di almeno ${C.wreckExploreHours}h con almeno ${C.wreckMinDeathStars} Morti Nere nella flotta. Probabilità: ${(C.wreckChance * 100).toFixed(1)}%. Riparazione: ${C.wreckRepairDays} giorni reali.</li>
      </ol>
      <p style="font-size:0.9rem; margin-top:6px;"><strong>Limite:</strong> max ${C.maxPerEmpire} per Impero.</p>
    </div>
    <div class="glass-panel" style="padding:12px;">
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Stati della Crepuscolo:</strong></p>
      <ul style="padding-left:18px; font-size:0.9rem; line-height:1.6;">
        <li><strong>active</strong> — operativa, può essere inviata in missione.</li>
        <li><strong>inMission</strong> — in volo con una flotta.</li>
        <li><strong>repairing</strong> — in riparazione al Bacino (${C.battleRepairDays} giorni dopo una battaglia).</li>
        <li><strong>limbo</strong> — il Bacino è stato distrutto: la Crepuscolo vaga all'1% della velocità verso il pianeta madre e resta in attesa.</li>
      </ul>
      <p class="text-muted" style="font-size:0.86rem; margin-top:6px;">Se il Bacino viene distrutto durante il volo e non c'è un altro Bacino disponibile, la Crepuscolo diventa relitto perduto.</p>
    </div>
    ${_linkTo('moon', 'VAI AL BACINO')}`;
  }

  function renderGalattica() {
    const Data = window.UniversumData;
    const G = Data.GALATTICA;
    const reqParts = Object.entries(G.requirements.researches).map(([k, v]) => `${Data.RESEARCHES[k]?.name || k} Lv.${v}`);
    return `${_imageHeader('galattica', 'Galattica', 'Nave-pianeta. Massima espansione dell\'Impero.')}
    <div class="glass-panel" style="padding:12px; margin-bottom:10px;">
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Requisiti:</strong> ${_esc(reqParts.join(', '))}</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Costo:</strong> ${_num(G.totalCost.metal)} M · ${_num(G.totalCost.crystal)} C · ${_num(G.totalCost.deuterium)} D (rate ${_num(G.dailyCost.metal)} M · ${_num(G.dailyCost.crystal)} C · ${_num(G.dailyCost.deuterium)} D al giorno per ${G.buildDays} giorni reali).</p>
      <p style="font-size:0.9rem;"><strong>Limite:</strong> max ${G.maxPerEmpire} per Impero. Prende il posto del Bacino che la costruisce.</p>
    </div>
    <div class="glass-panel" style="padding:12px;">
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Cosa può fare:</strong></p>
      <ul style="padding-left:18px; font-size:0.9rem; line-height:1.6;">
        <li>Produrre risorse (come un pianeta) con strutture interne potenziabili.</li>
        <li>Costruire difese (a prezzo <strong>doppio</strong>) e navi (cantiere interno).</li>
        <li>Lanciare le missioni ammesse dal pannello della Galattica; non può lanciare Razzia.</li>
        <li>Saltare tra sistemi e galassie con il Salto Quantico (${_num(G.jumpDeuteriumPerSystemStep)} D ogni ${G.jumpSystemsStep} sistemi + ${_num(G.jumpGalaxyExtraDeuterium)} D per galassia).</li>
        <li>Al salto, metà delle navi in orbita per tipo (arrotondata per difetto) viene distrutta. Le navi in missione non subiscono questa perdita. Controlla nel pannello il rientro e la destinazione dei superstiti.</li>
      </ul>
      <p class="text-muted" style="font-size:0.86rem; margin-top:6px;">Per colpire una Galattica online, selezionala per nome e proprietario. Se il bersaglio non è più presente all’arrivo la missione non passa a un’altra Galattica: la flotta rientra e il carburante resta speso.</p>
    </div>
    ${_linkTo('moon', 'GESTISCI GALATTICA')}`;
  }

  function renderMissions() {
    return `${_sectionHeader('Missioni Flotta', 'Seleziona origine, destinazione, composizione, spinta e carico. Il carburante va riservato nella stiva secondo le regole della missione.')}
    ${_missionCard('attack', 'Attacco', 'Combatti contro flotte e difese del bersaglio. Un esito vincente può consentire bottino; la conquista richiede condizioni aggiuntive.', 'Dopo avere consultato lo spionaggio.', 'Non confondere vittoria e conquista.')}
    ${_missionCard('spy', 'Spionaggio', 'Invii almeno una Sonda Spia. Il rapporto mostra le informazioni ottenute.', 'Prima di scegliere un attacco.', 'Le sonde possono essere intercettate.')}
    ${_missionCard('transport', 'Trasporto', 'Consegni il carico a una destinazione ammessa; i vettori rientrano.', 'Rifornire una colonia.', 'Il carico deve rispettare la capienza disponibile.')}
    ${_missionCard('deploy', 'Schieramento', 'Sposti navi ordinarie e carico su un tuo pianeta.', 'Spostare flotta e risorse.', 'Invictus e Crepuscolo superstiti rientrano ai rispettivi Bacini di nascita.')}
    ${_missionCard('colonize', 'Colonizzazione', 'Invii una Colonizzatrice verso uno slot libero.', 'Espandere l’Impero.', 'Ogni livello dispari di Astrofisica consente una colonia oltre al pianeta madre; le lune non contano. Le colonie già fondate restano operative.')}
    ${_missionCard('recycle', 'Riciclaggio', 'Invii Riciclatrici per raccogliere metallo e cristallo da un campo detriti.', 'Dopo una battaglia.', 'I detriti disponibili possono cambiare prima dell’arrivo.')}
    ${_missionCard('incursion', 'Incursione Planetaria', 'Invii soltanto Navi Madre con Caccia Leggeri imbarcati; vettori e caccia affrontano rispettivamente flotta e difese in battaglie separate.', 'Colpire il bersaglio senza conquistarlo.', 'Bottino fino a 1.000 risorse per caccia recuperato da un vettore superstite, entro protezione del bersaglio e capienza. Non è Razzia.')}
    ${_missionCard('raid', 'Razzia', 'Invii soltanto Razziatori contro un pianeta nemico valido.', 'Tentare un prelievo rapido di risorse.', 'Controspionaggio, stiva dei superstiti e ricarica imperiale; vedi la sezione dedicata.')}
    ${_missionCard('explore', 'Esplorazione', 'Raggiungi la posizione 16, resti in zona per la durata scelta e poi torni.', 'Esplorare lo Spazio Profondo.', 'Esiti casuali, anche perdite; vedi la sezione dedicata.')}
    ${_missionCard('destroyMoon', 'Distruzione Luna/Bacino', 'Invii Morti Nere contro una Luna o un Bacino.', 'Tentare di rimuovere la base orbitale.', 'L’esito non è garantito; le Morti Nere possono andare perse.')}
    ${_missionCard('destroyGalattica', 'Distruzione Galattica', 'Online selezioni la Galattica bersaglio per nome e proprietario.', 'Tentare un attacco alla nave-pianeta selezionata.', 'Non si insegue né si sostituisce un bersaglio che si è spostato.')}
    ${_missionCard('embargo / occupy', 'Embargo e Occupazione', 'Blocchi le rotte oppure tenti di instaurare un’Occupazione.', 'Missioni di durata con flotta in orbita.', 'Vedi la sezione dedicata: il comportamento cambia con la versione attiva.')}
    ${_linkTo('fleet', 'VAI A FLOTTA')}`;
  }

  function renderSlots() {
    return `${_sectionHeader('Slot Flotta', 'Quante missioni puoi avere in corso contemporaneamente.')}
    <div class="glass-panel" style="padding:14px;">
      <p><strong>Totale:</strong> 5 + livello di Tecnologia Informatica. Esempio: Informatica 3 dà 8 slot.</p>
      <p><strong>Occupati:</strong> viaggi, embarghi e occupazioni attivi, più uno per ciascuna Galattica completata. Nell’esempio una Galattica e nessuna flotta lasciano 7 slot liberi.</p>
    </div>
    ${_linkTo('movements', 'VEDI I TUOI SLOT')}`;
  }

  function renderSpy() {
    return `${_sectionHeader('Spionaggio & Simulatore', 'Come leggere i report e prevedere una battaglia.')}
    <div class="glass-panel" style="padding:14px;">
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Report di spionaggio:</strong> a parità di tecnologia servono 1 sonda per le risorse, 2 per la flotta, 3 per le difese, 5 per gli edifici e 7 per le ricerche. Se sei indietro di due livelli aggiungi 4 sonde per i dettagli. Se sei avanti di due, sottrai 4 (minimo una). La scansione rapida invia 2 sonde.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Incertezza:</strong> leggi la qualità e le stime del rapporto prima di trattare i valori come certi.</p>
      <p style="font-size:0.9rem;"><strong>Simulatore:</strong> nella scheda Spionaggio puoi simulare una battaglia usando la composizione disponibile per vedere probabilità di vittoria, perdite attese e detriti stimati.</p>
    </div>
    ${_linkTo('espionage', 'VAI A SPIONAGGIO')}`;
  }

  function renderTrade() {
    return `${_sectionHeader('Commercio & Mercato Nero', 'Scambiare risorse con BOT.')}
    <div class="glass-panel" style="padding:14px;">
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Commercio BOT:</strong> scambi risorse con un pianeta BOT. Verifica tasso, quantità disponibili e ricavo prima di confermare.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Mercante di Lune (universi Normali offline e online):</strong> costo 1.000.000 Deuterio, flotta di stanza sul pianeta distrutta, difese intatte. I detriti teorici valgono il 30% di Metallo e Cristallo delle navi perse; ogni 100.000 unità di detriti concede 1% di possibilità di Luna, massimo 20%. Per ingaggiarlo servono almeno 100.000 detriti teorici; i detriti sono sempre ritirati dal mercante, anche in caso di fallimento. In Creativa rimane il pulsante Crea Luna nella sezione Luna.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>Mercato Nero:</strong> scambio con tasso più sfavorevole (-15%) ma senza BOT.</p>
      <p style="font-size:0.9rem;"><strong>Contratti BOT:</strong> consulta le offerte, costi e condizioni del contratto nella schermata Commercio.</p>
    </div>
    ${_linkTo('diplomacy', 'VAI A COMMERCIO')}`;
  }

  function renderSieges() {
    return `${_sectionHeader('Embargo e Occupazione', 'Controlla la modalità in anteprima prima di impegnare la flotta.')}
    <div class="glass-panel" style="padding:14px;">
      <p><strong>Embargo:</strong> blocca le rotte del pianeta bersaglio secondo le regole della missione; la flotta occupa uno slot e usa il deuterio caricato per mantenere l’orbita. Flotta d’assedio e pianeta sono bersagli distinti dove previsto.</p>
      <p><strong>Occupazione V2:</strong> il dispiegamento richiede un esito valido contro il bersaglio. L’autonomia dipende dalla riserva D caricata (distinta dal carburante di viaggio) e dal consumo base dei superstiti, almeno 40 D/ora, fino a 168 ore reali.</p>
      <p><strong>Liquidazione:</strong> un solo prelievo del 5% per giorno reale, proporzionale alla durata, con massimo effettivo del 35% in 168 ore. Contano soltanto le risorse già contabilizzate quando si liquida, nell’ordine M, C, D e nei limiti della stiva rimasta. La produzione non contabilizzata non viene sottratta. Il deuterio impegnato dalla fusione è protetto senza dedurlo due volte.</p>
      <p><strong>Conclusione:</strong> il riscatto indicato alla partenza è separato dal bottino; il comandante può ritirarsi. Il deuterio residuo della riserva torna nella stiva al rientro nei casi previsti. Se perdi il diritto al bottino, per esempio per cambio di identità del bersaglio, non si preleva dal nuovo pianeta. Il pianeta ha 24 ore di riposo dalla fine logica della V2.</p>
      <p><strong>Disponibilità:</strong> le nuove Occupazioni offline usano V2. Online V2 richiede l’attivazione per universo e la verifica server; senza attivazione le nuove partenze restano legacy (prelievo periodico). Le Occupazioni preesistenti non vengono trasformate automaticamente. Se non leggi «prelievo unico» in anteprima, non fare affidamento sulle regole V2.</p>
    </div>
    ${_linkTo('fleet', 'APRI L’ANTEPRIMA IN FLOTTA')}`;
  }

  function renderCreative() {
    return `${_sectionHeader('Modalità Creativa', 'Come funziona l\'offline creativo (solo partite offline).')}
    <div class="glass-panel" style="padding:14px;">
      <p style="font-size:0.9rem; margin-bottom:6px;">In modalità creativa:</p>
      <ul style="padding-left:18px; font-size:0.9rem; line-height:1.6;">
        <li>Risorse infinite (∞ nella barra in alto).</li>
        <li>Costruzioni, ricerche e produzione navi istantanee (0s).</li>
        <li>Bacino, Invictus, Crepuscolo, Galattica si completano istantaneamente.</li>
        <li>Barra rapida in alto con comandi creativi (+10M risorse, completa code, sblocca tecnologie, +10 Morti Nere).</li>
        <li>Nessun BOT ostile, nessun attacco in arrivo.</li>
      </ul>
      <p class="text-muted" style="font-size:0.86rem; margin-top:8px;">La modalità creativa NON è disponibile nei server online PvP.</p>
    </div>`;
  }

  function renderTips() {
    return `${_sectionHeader('Consigli & Errori Comuni', 'Le domande più frequenti.')}
    <div class="glass-panel" style="padding:14px; margin-bottom:8px;">
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>«Perché non posso costruire il Bacino?»</strong><br>Serve uno slot orbitale libero: niente Luna, niente Bacino già esistente, niente Galattica sopra il pianeta.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>«Perché le miniere producono poco?»</strong><br>Probabilmente hai energia in negativo. Controlla il saldo energia nella Panoramica: se è sotto zero, le miniere si fermano o producono meno.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>«Perché non posso costruire la Crepuscolo?»</strong><br>Serve un Bacino <em>attualmente libero da navi</em> (deve essere "vuoto"). Se hai già Invictus o un'altra Crepuscolo nel Bacino, non puoi.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>«Perché non posso costruire la Galattica?»</strong><br>Servono le cinque ricerche planetarie elencate nella sezione Galattica e un Bacino attivo senza navi legate.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>«Ho perso la flotta in Esplorazione, perché?»</strong><br>L'Esplorazione ha eventi casuali: pirati, buchi neri, relitti. Puoi perdere navi. La perdita può essere un esito previsto della missione.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>«Come faccio a conquistare un pianeta BOT?»</strong><br>Vinci un Attacco, non un’Incursione o una Razzia. Non devono restare flotte o difese nemiche (incluse quelle riparate) e serve una Colonizzatrice o una Nave Madre superstite. L’Occupazione può impedire il cambio di proprietario; online l’ultimo pianeta di un giocatore non si conquista.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>«Come funzionano gli hangar delle Navi Madre?»</strong><br>Nella schermata Flotta apri il menu delle singole Navi Madre, scegli il vettore e usa CARICA/SCARICA per trasferire manualmente fino a 50 Caccia Leggeri. I caccia imbarcati non sono nella flotta libera, ma rimangono associati a quel vettore.</p>
      <p style="font-size:0.9rem; margin-bottom:6px;"><strong>«Che cos'è l'Incursione Planetaria?»</strong><br>Spedisci esclusivamente Navi Madre normali con almeno un Caccia ciascuna contro un pianeta nemico. Al loro arrivo le Navi Madre combattono contro le flotte orbitali e i caccia contro le difese, in due battaglie separate di massimo tre round. Ogni caccia recuperato da una Nave Madre superstite permette fino a 1.000 risorse di bottino (entro protezioni e capienza). La missione non conquista pianeti.</p>
      <p style="font-size:0.9rem;"><strong>«Perché la Galattica ha mangiato il mio Bacino?»</strong><br>La Galattica nasce <em>dentro</em> il Bacino e ne prende il posto. Non è un bug: è la meccanica prevista. Se vuoi un Bacino, devi costruirne un altro su un pianeta diverso.</p>
    </div>`;
  }

  function renderRaiders() {
    const unit = window.UniversumData.SHIPS.raider;
    const raidHours = (window.UniversumRaiders?.cooldownMs || 10800000) / 3600000;
    return `${_imageHeader('raider', 'Razziatori e Razzia', 'Unità veloci del Bacino Spaziale, senza attacco né scudo.')}
    ${_dataCard(unit, 'ship', { badge: 'Bacino Spaziale' })}
    <div class="glass-panel" style="padding:14px;">
      <ol style="padding-left:18px; line-height:1.6;">
        <li><strong>Costruisci</strong> un lotto nel Bacino attivo, non nel Cantiere ordinario. Occorrono Propulsore a Combustione 3 e Tecnologia dello Spionaggio 2. Ogni unità costa 50 M e 2.000 C, senza costo in D; stiva base 100 e consumo base 2 D, il doppio della Sonda Spia.</li>
        <li><strong>Lancia</strong> da un pianeta, scegliendo Razzia e solo Razziatori. Offline il bersaglio è un BOT; online può essere anche un altro giocatore. Non si può razziare una propria colonia, una destinazione vuota, una Luna o una Galattica. Non si usano portali. Embargo e Occupazione possono impedire la Razzia.</li>
        <li><strong>All’arrivo</strong> si applica il controspionaggio. Se vengono intercettati, i Razziatori possono riportare perdite. Senza superstiti non c’è bottino né rientro. Se l’identità del bersaglio non è più valida, non si razzia il sostituto.</li>
        <li><strong>Bottino:</strong> fino al 50% delle risorse disponibili dopo la protezione del bunker. Se la stiva dei superstiti non basta, il prelievo viene ripartito in proporzione tra M/C/D; sottrai lo spazio per il carico già a bordo e la riserva di viaggio. Il bottino viene riportato al rientro.</li>
        <li><strong>Ricarica imperiale:</strong> ${_num(raidHours)} ore reali dalla partenza, anche se richiami la flotta o se viene distrutta. Una sola Razzia in corso per impero: se la flotta sta ancora rientrando, aspetta anche il rientro.</li>
      </ol>
    </div>
    ${_linkTo('moon', 'VAI AL BACINO')} ${_linkTo('fleet', 'VAI A FLOTTA')}`;
  }

  function renderExploration() {
    return `${_sectionHeader('Esplorazioni e Buco Nero', 'Una missione, tre tempi separati.')}
    <div class="glass-panel" style="padding:14px;">
      <p><strong>Permanenza:</strong> lo Spazio Profondo è alla posizione 16. Puoi scegliere da 1 ora base a 1 ora più il livello di Esplorazione Spaziale Profonda. La permanenza reale è il tempo nominale diviso per la radice della velocità economica effettiva, con minimo 15 secondi; le tratte seguono invece il viaggio militare.</p>
      <p><strong>Deuterio:</strong> nelle esplorazioni planetarie ordinarie la prima ora non aggiunge supplemento. Per ogni ora selezionata oltre la prima, aggiungi il 25% del carburante base di viaggio; si arrotonda per eccesso la somma del supplemento. L’opzione Buco Nero mostra un costo separato di 50.000 D.</p>
      <p><strong>Tempi:</strong> andata + permanenza + ritorno. Se richiami dopo l’arrivo nella zona, non devi ripercorrere le ore di stazionamento. Se richiami prima, il rientro dipende dalla parte di tragitto già percorsa.</p>
      <p><strong>Esiti:</strong> risorse, unità ed eventi ostili dipendono dall’esito della spedizione. Una perdita può essere prevista; verifica il rapporto e il rientro effettivo.</p>
    </div>
    ${_linkTo('fleet', 'PREPARA LA SPEDIZIONE')}`;
  }

  function renderServices() {
    return `${_sectionHeader('Forgia di Efesto e Oracolo di Prometeo', 'Programma strutture e ricerche dai lavori in Panoramica.')}
    <div class="glass-panel" style="padding:14px;">
      <p>Costruisci le navi nel Cantiere e schierale sul pianeta scelto. La Forgia programma edifici; l’Oracolo programma ricerche. Se parte o si perde l’ultima nave del servizio, la relativa programmazione viene rimossa. Quando manca la manutenzione, gli ordini non ancora iniziati attendono; un lavoro già avviato continua.</p>
      <p>Limite imperiale: 5 Forge e 3 Oracoli, compresi orbita, viaggio e cantiere. Dalla sesta costruzione della stessa classe il costo è doppio; i posti a costo base sono prenotati tra i cantieri. Annullare un lotto può liberare un posto base ma non rimborsa il lotto cancellato.</p>
      <p>Manutenzione giornaliera per nave: Forgia 4.000/2.000/800 M/C/D; Oracolo 3.000/4.000/1.000 M/C/D. Il servizio automatico in corso applica alla quota base il moltiplicatore 1 + 12 × costo del lavoro / (costo del lavoro + 1.500.000). Il carburante di viaggio è separato.</p>
      <p>Posti per pianeta: Forgia 1/2/3/4/5 a Informatica 0/4/7/10/13; Oracolo 1/2/3/4/5 a Informatica 5/6/7/9/10. Più navi sullo stesso pianeta condividono i posti.</p>
    </div>
    ${_linkTo('overview', 'VAI AI LAVORI IN PANORAMICA')}`;
  }

  function renderSaves() {
    return `${_sectionHeader('Salvataggi e modalità', 'Le partite offline e gli universi multiplayer restano distinti.')}
    <div class="glass-panel" style="padding:14px;">
      <p><strong>Offline:</strong> il salvataggio è locale al browser. In Gestione partita usa Scarica backup JSON o Copia JSON; dalla lobby puoi importare un JSON valido come nuova partita, senza sovrascrivere l’originale. Prima di cambiare dispositivo o cancellare i dati del browser conserva il backup. Alla riapertura il gioco recupera produzione e lavori dal punto di ripresa salvato.</p>
      <p><strong>Online:</strong> usa l’account e rientra nello stesso universo per ritrovare lo stato sincronizzato. I backup JSON offline non si importano in un universo multiplayer. Se una partenza resta in verifica, attendi il controllo prima di ripeterla: una risposta persa non equivale a una partenza fallita.</p>
      <p><strong>Differenze:</strong> solo l’offline offre la Creativa. Online il bersaglio può essere un giocatore oltre ai BOT e l’Occupazione V2 dipende dall’attivazione per universo. L’economia offline e quella online possono contabilizzare la produzione in momenti diversi. Le missioni calcolate su risorse contabilizzate usano il saldo effettivo del bersaglio, non una proiezione teorica.</p>
    </div>
    ${_linkTo('saves', 'VAI A GESTIONE PARTITA')}`;
  }

  // =========================================================
  // LISTA SEZIONI
  // =========================================================
  const GUIDE_SECTIONS = [
    { id: 'intro', title: 'Come si gioca', icon: '🎮', render: renderIntro },
    { id: 'resources', title: 'Risorse & Energia', icon: '💎', render: renderResources },
    { id: 'buildings', title: 'Edifici Planetari', icon: '🏗️', render: renderBuildings },
    { id: 'research', title: 'Ricerche', icon: '🔬', render: renderResearch },
    { id: 'ships', title: 'Navi', icon: '🚀', render: renderShips },
    { id: 'defenses', title: 'Difese', icon: '🛡️', render: renderDefenses },
    { id: 'moon', title: 'Luna', icon: '🌒', render: renderMoon },
    { id: 'bacino', title: 'Bacino Spaziale', icon: '🛠️', render: renderBacino },
    { id: 'invictus', title: 'Invictus', icon: '⚔️', render: renderInvictus },
    { id: 'crepuscolo', title: 'Crepuscolo degli Dei', icon: '🌌', render: renderCrepuscolo },
    { id: 'raiders', title: 'Razziatori e Razzia', render: renderRaiders },
    { id: 'services', title: 'Forgia e Oracolo', render: renderServices },
    { id: 'galattica', title: 'Galattica', icon: '🪐', render: renderGalattica },
    { id: 'missions', title: 'Missioni Flotta', icon: '🎯', render: renderMissions },
    { id: 'slots', title: 'Slot Flotta', icon: '📊', render: renderSlots },
    { id: 'spy', title: 'Spionaggio & Simulatore', icon: '👁️', render: renderSpy },
    { id: 'trade', title: 'Commercio & Mercato Nero', icon: '💱', render: renderTrade },
    { id: 'sieges', title: 'Embargo & Occupazione', icon: '🚫', render: renderSieges },
    { id: 'exploration', title: 'Esplorazioni e Buco Nero', render: renderExploration },
    { id: 'saves', title: 'Salvataggi e modalità', render: renderSaves },
    { id: 'creative', title: 'Modalità Creativa', icon: '✨', render: renderCreative },
    { id: 'tips', title: 'Consigli & Errori Comuni', icon: '💡', render: renderTips }
  ];

  // =========================================================
  // VISTA
  // =========================================================
  UI.renderGuide = function (viewport) {
    if (!viewport) return;
    const normalizeText = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const sectionById = new Map(GUIDE_SECTIONS.map(s => [s.id, s]));
    let searchIndex;
    function sectionsFor(q) {
      if (!q) return GUIDE_SECTIONS;
      if (!searchIndex) {
        buildingSearchIndex = true;
        try {
          searchIndex = GUIDE_SECTIONS.map(s => ({
            section: s,
            title: normalizeText(s.title),
            body: normalizeText(s.render().replace(/<[^>]*>/g, ' '))
          }));
        } finally { buildingSearchIndex = false; }
      }
      return searchIndex.filter(({title, body}) => title.includes(q) || body.includes(q)).map(({section}) => section);
    }

    const sectionBody = s => `<div style="padding:0 16px 16px;">${s.render()}</div>`;

    viewport.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="glass-panel" style="padding:14px;">
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; justify-content:space-between;">
                       <h2 style="font-size:1.1rem; color:var(--res-crystal);">${UI.svgIcon('radar')} GUIDA GALATTICA</h2>
            <span class="badge badge-blue">${GUIDE_SECTIONS.length} sezioni</span>
          </div>
          <p class="text-muted" style="font-size:0.9rem; margin-top:4px;">Tutto quello che serve sapere: edifici, ricerche, navi, difese, missioni e meccaniche speciali.</p>
          <div style="margin-top:10px;">
                        <input type="text" id="guide-search" aria-label="Cerca nella guida" class="form-control" placeholder="Cerca nella guida (es. Galattica, Invictus, Morte Nera)..." value="${_esc(guideState.searchQuery)}">
          </div>
        </div>

        <div id="guide-accordion" style="display:flex; flex-direction:column; gap:8px;"></div>
      </div>
    `;

    const list = viewport.querySelector('#guide-accordion');
    function updateResults() {
      const q = normalizeText(guideState.searchQuery);
      const filtered = sectionsFor(q);
      list.innerHTML = filtered.length === 0
        ? `<div class="glass-panel" style="padding:20px; text-align:center;"><p class="text-muted">Nessun risultato per "${_esc(guideState.searchQuery)}".</p></div>`
        : filtered.map(s => {
            const isOpen = Boolean(q) || guideState.openSections.has(s.id);
            return `
              <div class="glass-panel" style="padding:0; overflow:hidden;">
                <button type="button" class="guide-toggle" data-section="${_esc(s.id)}" aria-expanded="${isOpen}" ${q ? 'disabled' : ''} style="width:100%; padding:14px 16px; display:flex; justify-content:space-between; align-items:center; gap:8px; background:none; border:none; color:inherit; cursor:pointer; text-align:left;">
                                  <span style="display:inline-flex; align-items:center; gap:8px;">
                    <strong style="font-size:0.98rem;">${_esc(s.title)}</strong>
                  </span>
                  <span style="color:var(--res-crystal); font-size:0.9rem;">${isOpen ? '▼' : '▶'}</span>
                </button>
                ${isOpen ? sectionBody(s) : ''}
              </div>
            `;
          }).join('');
    }

    list.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button.classList.contains('guide-go')) {
        const view = button.dataset.view;
        if (view && typeof UI.switchView === 'function') UI.switchView(view);
        return;
      }
      if (!button.classList.contains('guide-toggle')) return;
      const section = sectionById.get(button.dataset.section);
      if (!section) return;
      const expanded = !guideState.openSections.has(section.id);
      if (expanded) {
        guideState.openSections.add(section.id);
        button.insertAdjacentHTML('afterend', sectionBody(section));
      } else {
        guideState.openSections.delete(section.id);
        button.nextElementSibling?.remove();
      }
      button.setAttribute('aria-expanded', expanded);
      button.lastElementChild.textContent = expanded ? '▼' : '▶';
      // Il bottone rimane nel DOM: tastiera e touch non perdono la posizione.
      UI.playSound('click');
    });

    viewport.querySelector('#guide-search').addEventListener('input', ({target}) => {
      guideState.searchQuery = target.value || '';
      updateResults();
    });
    updateResults();
  };

  UI.renderGuideView = function (viewport) {
    UI.renderGuide(viewport);
  };
})();