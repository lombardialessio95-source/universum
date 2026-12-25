/** Razziatori: ammissione e liquidazione condivise fra locale e multiplayer. */
(function () {
  'use strict';
  const G=window.__UniversumGalaxyModules;
  const ship='raider',mission='raid',cooldownMs=3*60*60*1000;
  const keys=['metal','crystal','deuterium'];
  const zero=()=>({metal:0,crystal:0,deuterium:0});
  function amount(n,label) {
    if (!Number.isSafeInteger(n) || n<0) throw Error('Razzia: '+label+' non rappresentabile.');
    return n;
  }
  function validateComposition(type,ships) {
    const n=Number(ships?.[ship] ?? 0);
    if(type!==mission) {
      if(n!==0) throw Error('I Razziatori possono partire soltanto in Razzia.');
      return false;
    }
    if(!Number.isSafeInteger(n) || n<=0 ||
       Object.entries(ships || {}).some(([id,q])=>id!==ship && Number(q)!==0))
      throw Error('La Razzia richiede esclusivamente Razziatori.');
    return true;
  }
  function canLaunch(universe,now=Date.now()) {
    const ready=universe?.raidReadyAt ?? 0;
    return Number.isSafeInteger(now) && Number.isSafeInteger(now+cooldownMs) && Number.isSafeInteger(ready) && now>=ready &&
      !(universe?.fleetsInFlight || []).some(f=>(f?.mission===mission || Boolean(f?.raidTargetId)) && !f.resolved && f.status!=='completed');
  }
  // Il BOT procedurale è stabile per seme e coordinate. L'identità restituita
  // comprende i marker d'incarnazione quando il salvataggio ne dispone.
  function offlineTarget(universe,coords,now=Date.now()) {
    if (!coords || !['g','s','p'].every(k=>Number.isSafeInteger(coords[k])&&coords[k]>0) ||
        coords.g>Number(universe.galaxies || 9) || coords.s>Number(universe.systemsPerGalaxy || 499) || coords.p>15) return null;
    const {g,s,p}=coords;
    const slot=G.generateProceduralSlot(universe,g,s,p);
    if (slot?.ownerType!=='bot' || slot.destroyed || typeof slot.name!=='string' || typeof slot.emperor!=='string' ||
        G.findEmbargoAt(universe,coords) || window.UniversumOccupation?.activeAt(universe,coords,now)) return null;
    const key=G.coordKey(g,s,p), delta=universe.galaxyDeltas?.[key];
    return {slot,key,id:JSON.stringify([universe.seed ?? null,key,slot.name,slot.emperor,
      slot.planetId ?? delta?.planetId ?? null,slot.createdAt ?? delta?.createdAt ?? null])};
  }
  function computeLoot(target,cargo,survivors,fuelReserve) {
    const bunker=Math.min(9,Math.max(0,Number(target.buildings?.hiddenBunker || 0)));
    if (!Number.isFinite(bunker)) throw Error('Razzia: bunker non rappresentabile.');
    // Stesso bunker, bonus massimo e floor del bottino ordinario; nessun
    // cambio di ordine o attribuzione dei resti tra i tre tipi di risorsa.
    const ratio=(100-2*bunker)/100;
    const demands=keys.map(k=>{
      const stock=Number(target.resources?.[k] ?? 0);
      if(!Number.isFinite(stock) || stock<0 || stock>Number.MAX_SAFE_INTEGER)
        throw Error('Razzia: saldo bersaglio non valido.');
      return BigInt(Math.floor(stock*(k==='deuterium'?ratio:1)*0.5));
    });
    const load=keys.reduce((sum,k)=>sum+BigInt(amount(cargo[k],k)),0n);
    const free=BigInt(amount(survivors,'superstiti'))*BigInt(window.UniversumData.SHIPS[ship].cargo)
      -load-BigInt(amount(fuelReserve,'riserva carburante'));
    const desired=demands.reduce((a,b)=>a+b,0n);
    if(free<=0n || desired===0n) return zero();
    return Object.fromEntries(keys.map((k,i)=>[k,Number(desired<=free ? demands[i] : demands[i]*free/desired)]));
  }
  function resolve({ships,attackerTech={},target,cargo={},fuelReserve,draw,random,defenderHangars=[]}) {
    validateComposition(mission,ships);
    const n=amount(Number(ships[ship]),'flotta');
    const original=Object.fromEntries(keys.map(k=>[k,amount(cargo?.[k] ?? 0,k)]));
    amount(fuelReserve,'riserva carburante');
    const chance=G.spyInterceptionChance(n,Number(attackerTech.espionageTech || 0),
      Number(target.tech?.espionageTech || 0),target.fleet);
    if(!Number.isFinite(draw) || draw<0 || draw>=1) throw Error('Razzia: estrazione non valida.');
    const intercepted=chance>0 && draw<chance;
    const battle=intercepted
      ? G.resolveSpyInterception({[ship]:n},attackerTech,target,[],defenderHangars,random,{raiderInterception:true})
      : null;
    const survivors=amount(battle ? battle.attackerSurvivors[ship] || 0 : n,'superstiti');
    if(survivors>n) throw Error('Razzia: superstiti incoerenti.');
    const loot=survivors ? computeLoot(target,original,survivors,fuelReserve) : zero();
    return {intercepted,battle,ships:survivors ? {[ship]:survivors} : {},loot,
      cargo:survivors ? Object.fromEntries(keys.map(k=>[k,amount(original[k]+loot[k],k)])):zero()};
  }
  window.UniversumRaiders=Object.freeze({ship,mission,cooldownMs,validateComposition,canLaunch,offlineTarget,resolve});
})();
