/** Contabilità deterministica delle nuove Occupazioni.
 * Nessun timer, accesso DB o scrittura implicita. Il chiamante liquida in modo atomico.
 * Non attivare in multiplayer prima del gate autorizzazioni e protocollo.
 */
(function () {
  'use strict';
  const HOUR = 3600000, DAY = 24 * HOUR, MAX = 7 * DAY;
  const KEYS = ['metal','crystal','deuterium'];
  function integer(v, name) {
    if (!Number.isSafeInteger(v) || v < 0) throw Error(`Occupazione: ${name} non valido.`);
    return v;
  }
  function safe(n, name) { return integer(Number(n), name); }
  function key(coords) {
    if (!coords || !['g','s','p'].every(k => Number.isSafeInteger(Number(coords[k])) && Number(coords[k]) > 0))
      throw Error('Occupazione: coordinate non valide.');
    return ['g','s','p'].map(k => Number(coords[k])).join(':');
  }
  function fleetStats(ships, data = window.UniversumData) {
    let burn = 0n, capacity = 0n, units = 0n;
    for (const [id,n] of Object.entries(ships || {})) {
      const q = BigInt(integer(n, 'quantità nave'));
      if (!q) continue;
      if (!data.SHIPS[id]) throw Error('Occupazione: nave sconosciuta.');
      units += q;
      burn += BigInt(integer(data.getShipFuelConsumption(id),'consumo base')) * q;
      capacity += BigInt(integer(data.SHIPS[id].cargo,'stiva base')) * q;
    }
    if (units === 0n) throw Error('Occupazione: nessun superstite.');
    return {hourlyBurn:safe(burn < 40n ? 40n : burn,'consumo orario'),capacity:safe(capacity,'stiva')};
  }
  function normalizeCargo(cargo) {
    return Object.fromEntries(KEYS.map(k=>[k,integer(cargo?.[k] ?? 0,`carico ${k}`)]));
  }
  // In millisecondi interi: il primo istante in cui il carburante è esaurito.
  // Il calcolo economico sottostante conserva comunque il termine razionale esatto.
  function start(ships,cargo,now) {
    const c=normalizeCargo(cargo), {hourlyBurn}=fleetStats(ships);
    integer(now,'inizio');
    const n=BigInt(c.deuterium)*BigInt(HOUR), h=BigInt(hourlyBurn);
    const limit=BigInt(MAX)*h;
    const ms=(n>=limit ? BigInt(MAX) : (n+h-1n)/h);
    return {version:1,startedAt:now,reserveD:c.deuterium,hourlyBurn,endAt:safe(BigInt(now)+ms,'scadenza')};
  }
  function activation(flight, ships, targetKind, targetId, now) {
    if (flight.occupationVersion !== 1) return {};
    if (typeof flight.id !== 'string' || !flight.id) throw Error('Occupazione: ID flotta mancante.');
    if (targetKind !== 'bot' && (targetKind !== 'planet' || typeof targetId !== 'string' || !targetId))
      throw Error('Occupazione: identità bersaglio mancante.');
    return {occupationTerms:start(ships,flight.cargo,now),occupationFleetId:flight.id,
      occupationTarget:{kind:targetKind,id:targetKind==='planet'?targetId:null}};
  }
  function clock(terms, now) {
    if (!terms || terms.version!==1) throw Error('Occupazione: versione sconosciuta.');
    const startAt=integer(terms.startedAt,'inizio'), h=integer(terms.hourlyBurn,'consumo orario');
    if (h<40) throw Error('Occupazione: consumo non valido.');
    const d=integer(terms.reserveD,'riserva'), t=integer(now,'terminale');
    if (t<startAt) throw Error('Occupazione: terminale precedente all’inizio.');
    const hb=BigInt(h), reserve=BigInt(d)*BigInt(HOUR), cap=BigInt(MAX)*hb;
    const maxN=reserve<cap ? reserve : cap;
    const expectedEnd=safe(BigInt(startAt)+(maxN+hb-1n)/hb,'scadenza');
    if (terms.endAt!==expectedEnd) throw Error('Occupazione: scadenza incoerente.');
    const n=BigInt(t-startAt)*hb;
    const elapsedN=n<maxN ? n : maxN;
    // La precedente riconsegna del cargo usava floor sul D residuo.
    const spent=(elapsedN+BigInt(HOUR)-1n)/BigInt(HOUR);
    return {elapsedN,hb,elapsedMs:Number(elapsedN)/h,spentD:safe(spent,'D consumato'),remainingD:d-safe(spent,'D consumato'),due:t>=expectedEnd};
  }
  // Rappresentazione decimale del Number persistito, senza errori vicino alle soglie intere.
  function stockFraction(v) {
    if (!Number.isFinite(v) || v<0 || v>Number.MAX_SAFE_INTEGER) throw Error('Occupazione: saldo non rappresentabile.');
    const [mant,exp='0']=v.toString().toLowerCase().split('e');
    const [a,b='']=mant.split('.');
    const digits=BigInt(a+b), scale=b.length-Number(exp);
    return scale>=0 ? [digits,10n**BigInt(scale)] : [digits*10n**BigInt(-scale),1n];
  }
  // La proiezione economica online riutilizza il saldo del checkpoint per
  // alimentare la fusione prima di contabilizzare la produzione. Proteggi
  // al massimo il consumo nominale: l'energia disponibile e il sintetizzatore
  // possono ridurre il consumo netto, mai aumentarlo. Non è un addebito.
  function fusionReservedD({bookedD,fusionLevel,speed,elapsedMs,fixedNpc=false}) {
    stockFraction(bookedD);
    if (fixedNpc===true || bookedD===0 || fusionLevel===0 || elapsedMs===0) return 0;
    if (!Number.isSafeInteger(fusionLevel) || fusionLevel<0 || fusionLevel>60 ||
        !Number.isSafeInteger(elapsedMs) || elapsedMs<0 ||
        !Number.isFinite(speed) || speed<=0) return bookedD;
    const nominal=window.__UniversumEngineModules.nominalPlanetFusionFuelPerHour(fusionLevel,1);
    // L'arrotondamento per eccesso delle due componenti rende il limite
    // riproducibile con interi nelle Rules, senza cambiare la produzione.
    const hourly=nominal*Math.ceil(Math.max(1,speed));
    if (!Number.isSafeInteger(hourly)) return bookedD;
    const upper=(BigInt(hourly)*BigInt(elapsedMs)+BigInt(HOUR)-1n)/BigInt(HOUR);
    return upper>=BigInt(Math.ceil(bookedD)) ? bookedD : Number(upper);
  }
  function settle({terms,ships,cargo,resources,now}) {
    const c=normalizeCargo(cargo), {capacity,hourlyBurn}=fleetStats(ships);
    const time=clock(terms,now);
    if (terms.hourlyBurn!==hourlyBurn || c.deuterium!==terms.reserveD)
      throw Error('Occupazione: riserva o composizione non coerente.');
    c.deuterium=time.remainingD;
    const occupied=KEYS.reduce((a,k)=>a+BigInt(c[k]),0n);
    let free=BigInt(capacity)>occupied ? BigInt(capacity)-occupied : 0n;
    const before={}, after={}, loot={};
    // 5% per giorno reale, al massimo 50%; 7 giorni limitano il coefficiente a 35%.
    const denom=20n*BigInt(DAY)*time.hb;
    const rateN=time.elapsedN < denom/2n ? time.elapsedN : denom/2n;
    for (const k of KEYS) {
      const v=resources?.[k] ?? 0;
      const [a,b]=stockFraction(v);
      before[k]=v;
      const requested=a*rateN/(b*denom);
      const taken=requested<free?requested:free;
      loot[k]=safe(taken,`prelievo ${k}`);
      const credited=safe(BigInt(c[k])+taken,`carico ${k}`);
      after[k]=v-loot[k]; c[k]=credited; free-=taken;
    }
    return {cargo:c,resources:after,loot,spentD:time.spentD,elapsedMs:time.elapsedMs,
      due:time.due,remainingD:time.remainingD,capacity,preexistingOverCapacity:occupied>BigInt(capacity)};
  }
  // I09: the planet's logical end is independent of the physical return.
  // Only a new-format siege has a provable deadline. Unknown legacy stays active.
  function isActive(s, now) {
    if (!s || s.type !== 'occupy') return false;
    if (!s.occupationTerms) return true;
    try { return !clock(s.occupationTerms, Math.max(now,s.occupationTerms.startedAt)).due; }
    catch (_) { return true; }
  }
  function mayEngage(siege,now=Date.now()) {
    return siege?.type!=='occupy' || isActive(siege,now);
  }
  function atCoordinate(universe,coords) {
    const k=key(coords);
    return (universe.activeSieges || []).concat(universe.incomingSieges || []).filter(s=>s.type==='occupy' && s.targetCoords && key(s.targetCoords)===k);
  }
  function activeAt(universe,coords,now=Date.now()) {
    return atCoordinate(universe,coords).find(s=>isActive(s,now)) || null;
  }
  function logicalEnd(terms,now) {
    clock(terms,now); // validate terms, including the original deadline
    return Math.min(now,terms.endAt);
  }
  function mayStart(universe,coords,now) {
    if (activeAt(universe,coords,now)) return false;
    const record=universe.occupationCooldowns?.[key(coords)];
    // Pending, expired fleets from the I08 draft may not yet have a record.
    for (const s of atCoordinate(universe,coords)) {
      if (!s.occupationTerms || now-s.occupationTerms.endAt<DAY) return false;
    }
    if (record==null) return true;
    const ended=record.endedAt ?? record.settledAt; // retain explicit I08 records conservatively
    if (!Number.isSafeInteger(ended) || ended<0 || typeof record.fleetId!=='string') return false;
    return now-ended>=DAY;
  }
  function preflightActivation(universe,flight,combat,targetKind,targetId,now) {
    if (flight.mission!=='occupy' || flight.occupationVersion!==1 ||
        combat.result!=='attacker_win' || !Object.values(combat.attackerSurvivors || {}).some(n=>n>0)) return {};
    if (!mayStart(universe,flight.targetCoords,now)) throw Error('Occupazione: riposo o operazione attiva.');
    return activation(flight,combat.attackerSurvivors,targetKind,targetId,now);
  }
  function recordStart(universe,siege) {
    if (!siege.occupationTerms) return;
    const {startedAt,endAt}=siege.occupationTerms, k=key(siege.targetCoords);
    if (!mayStart(universe,siege.targetCoords,startedAt)) throw Error('Occupazione: riposo o operazione attiva.');
    if (!universe.occupationCooldowns) universe.occupationCooldowns={};
    // The latest generation is retained even if the earlier fleet is still pending.
    universe.occupationCooldowns[k]={fleetId:siege.occupationFleetId,startedAt,endedAt:endAt};
  }
  function recordEnd(universe,coords,fleetId,endedAt,startedAt) {
    integer(endedAt,'fine logica'); integer(startedAt,'inizio');
    if (typeof fleetId!=='string' || !fleetId || endedAt<startedAt) throw Error('Occupazione: identità terminale non valida.');
    const k=key(coords), prev=universe.occupationCooldowns?.[k];
    // A delayed older return must never roll back the latest occupation generation.
    if (prev && prev.fleetId!==fleetId && (!Number.isSafeInteger(prev.startedAt) || prev.startedAt>=startedAt)) return false;
    if (!universe.occupationCooldowns) universe.occupationCooldowns={};
    const priorEnd=prev?.fleetId===fleetId ? prev.endedAt : undefined;
    universe.occupationCooldowns[k]={fleetId,startedAt,endedAt:Number.isSafeInteger(priorEnd)?Math.min(priorEnd,endedAt):endedAt};
    return true;
  }
  function lootEligible(universe,siege) {
    if (siege.occupationTargetInvalidated) return false;
    const record=universe.occupationCooldowns?.[key(siege.targetCoords)];
    return !record || record.fleetId===siege.occupationFleetId ||
      (Number.isSafeInteger(record.startedAt) && record.startedAt<siege.occupationTerms.startedAt);
  }
  // Called only on identity-changing writers, not on resource updates or render.
  function invalidateTarget(universe,coords) {
    for (const s of atCoordinate(universe,coords)) if (s.occupationTerms) s.occupationTargetInvalidated=true;
  }
  window.UniversumOccupation = Object.freeze({HOUR,DAY,MAX,key,fleetStats,normalizeCargo,start,activation,clock,settle,fusionReservedD,isActive,mayEngage,activeAt,logicalEnd,mayStart,preflightActivation,recordStart,recordEnd,lootEligible,invalidateTarget});
})();
