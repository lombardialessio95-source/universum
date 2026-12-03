/** I08 — bozza isolata: contabilità deterministica delle nuove Occupazioni.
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
  function activeAt(universe,coords) {
    const k=key(coords);
    return (universe.activeSieges || []).concat(universe.incomingSieges || []).find(s=>s.type==='occupy' && s.targetCoords && key(s.targetCoords)===k) || null;
  }
  function mayStart(universe,coords,now) {
    if (activeAt(universe,coords)) return false;
    const record=universe.occupationCooldowns?.[key(coords)];
    if (record==null) return true;
    if (!Number.isSafeInteger(record.settledAt) || record.settledAt<0 || typeof record.fleetId!=='string') return false;
    return now>=record.settledAt+DAY;
  }
  function recordEnd(universe,coords,fleetId,now) {
    integer(now,'liquidazione');
    if (typeof fleetId!=='string' || !fleetId) throw Error('Occupazione: identità terminale mancante.');
    const k=key(coords), prev=universe.occupationCooldowns?.[k];
    if (prev && (prev.fleetId===fleetId || now<prev.settledAt)) throw Error('Occupazione: terminale ripetuto o obsoleto.');
    if (!universe.occupationCooldowns) universe.occupationCooldowns={};
    universe.occupationCooldowns[k]={fleetId,settledAt:now};
  }
  window.UniversumOccupation = Object.freeze({HOUR,DAY,MAX,key,fleetStats,normalizeCargo,start,activation,clock,settle,activeAt,mayStart,recordEnd});
})();
