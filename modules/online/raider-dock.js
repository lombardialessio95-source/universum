/** Ordini Razziatori nel checkpoint proprietario esistente (nessun writer parallelo). */
(function () {
  'use strict';
  const G=window.__UniversumMPModules;
  const dockApi=()=>window.__UniversumGalaxyModules;
  const clone=o=>JSON.parse(JSON.stringify(o));

  // Usato all'interno di saveCheckpoint dopo la verifica della revisione.
  // Non modifica il modello utente durante un callback che può essere ritentato.
  function stageRaiderDockOrder(universe,planet,canonical,order,now) {
    if (!Number.isSafeInteger(universe.serviceRevision) || !canonical || canonical.id!==planet.id ||
        canonical.bacinoSpaziale?.status!=='active' ||
        canonical.bacinoSpaziale.startedAt!==planet.bacinoSpaziale?.startedAt ||
        canonical.bacinoSpaziale.supremaConstruction)
      throw Error('Bacino non più disponibile. Rientra nella partita.');
    const api=dockApi();
    const before={fleet:clone(canonical.fleet || {}),bacinoSpaziale:clone(canonical.bacinoSpaziale)};
    api.settleRaiderConstruction(before,now);
    if (api.isRaiderDockBusy(before) || before.bacinoSpaziale.raiderConstruction)
      throw Error('Il Bacino è già impegnato.');
    const model=clone(planet);
    const start=model.fleet?.raider ?? 0;
    const resources={...model.resources};
    const result=api.startRaiderConstruction({...universe,planets:[model],creativeMode:false},0,order.quantity,now);
    return {model,result,planetId:planet.id,raised:(model.fleet.raider || 0)-start,
      spend:Object.fromEntries(Object.keys(resources).map(k=>[k,resources[k]-model.resources[k]]))};
  }

  function commitRaiderDockOrder(universe,staged) {
    const planet=universe.planets.find(p=>p.id===staged.planetId);
    if (!planet) return;
    const dock=planet.bacinoSpaziale;
    const prev=dock?.raiderConstruction;
    // Un tick locale durante l'attesa può avere già maturato il lotto vecchio.
    if (staged.raised && prev) {
      planet.fleet={...planet.fleet,raider:Number(planet.fleet?.raider || 0)+staged.raised};
    }
    for (const [k,v] of Object.entries(staged.spend)) planet.resources[k]-=v;
    planet.bacinoSpaziale={...dock,everUsed:true,raiderConstruction:staged.result.construction};
  }

  async function orderRaiderConstruction(u,planetIndex,quantity) {
    const p=u?.planets?.[planetIndex], uid=G.getAuth().currentUser?.uid;
    if (!p || !uid || !Number.isSafeInteger(u.serviceRevision) || p.ownerUid!==uid) throw Error('Bacino non disponibile.');
    const release=G.beginOrdinaryMutation(u,uid);
    try {
      const order={planetId:p.id,quantity};
      if (await G.syncPlayerState(u,{force:true,raiderOrder:order})!==true || !order.result)
        throw Error('Ordine non confermato. Rientra nella partita prima di riprovare.');
      return order.result;
    } catch (e) {
      if (['unavailable','deadline-exceeded','aborted','internal','unknown'].includes(e?.code))
        throw Error('Esito ordine da verificare. Rientra nella partita prima di riprovare.');
      throw e;
    } finally {release();}
  }

  Object.assign(G,{stageRaiderDockOrder,commitRaiderDockOrder,buildOnlineRaiders:orderRaiderConstruction});
})();
