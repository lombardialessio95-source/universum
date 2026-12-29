/** UNIVERSUM — silos and immediate planetary strikes. */
(function(){
  'use strict';
  const AB='antiBallisticMissile', IP='interplanetaryMissile';
  const specs=()=>window.UniversumData.DEFENSES;
  const targets=()=>Object.keys(specs()).filter(id=>!specs()[id].siloSlots && specs()[id].hull>0);
  function count(v) {
    const n=Number(v ?? 0);
    if (!Number.isSafeInteger(n) || n<0) throw Error('Quantità non valida.');
    return n;
  }
  function storage(p) {
    const capacity=count(p.buildings?.missileSilo)*10;
    const queued=(p.defenseQueue || []).reduce((n,q)=>n+(specs()[q.id]?.siloSlots || 0)*count(q.remaining),0);
    const used=queued+count(p.defenses?.[AB])+2*count(p.defenses?.[IP]);
    return {capacity,used,queued,free:Math.max(0,capacity-used)};
  }
  const range=tech=>Math.max(0,5*count(tech?.impulseDrive)-1);
  function check(p,tech,to,qty,id=IP) {
    if (![AB,IP].includes(id) || !count(qty) || qty>count(p.defenses?.[id])) throw Error('Scorte insufficienti.');
    if (!to) return;
    if (id!==IP || count(p.buildings?.missileSilo)<4 || !range(tech)) throw Error('Servono Silo 4 e Propulsore a Impulso 1.');
    if (p.occupation || p.embargo) throw Error('Lancio bloccato durante un assedio.');
    if (![to.g,to.s,to.p].every(x=>Number.isSafeInteger(x)&&x>0) || to.p>15 ||
        p.coords.g!==to.g || Math.abs(p.coords.s-to.s)>range(tech) ||
        (p.coords.s===to.s && p.coords.p===to.p)) throw Error('Destinazione non valida o fuori gittata.');
  }
  function resolve(stock,qty,priority,weapons=0,armour=0) {
    const ids=targets();
    if (!ids.includes(priority) || !count(qty)) throw Error('Bersaglio o quantità non validi.');
    const defenses={...stock}, intercepted=Math.min(qty,count(defenses[AB])), losses={};
    if (intercepted) defenses[AB]-=intercepted;
    // Decimi di punto per evitare arrotondamenti e nessun ciclo per singola testata.
    let damage=count((qty-intercepted)*12000*(10+count(weapons)));
    for (const id of [priority,...ids.filter(k=>k!==priority)]) {
      if (!damage) break;
      const hp=count(specs()[id].hull*(10+count(armour)));
      const n=Math.min(count(defenses[id]),Math.floor(damage/hp));
      if (n) {
        losses[id]=n;
        defenses[id]-=n;
        damage-=n*hp;
      }
    }
    return {defenses,intercepted,losses};
  }
  const label=c=>`[${c.g}:${c.s}:${c.p}]`;
  function report(from,to,qty,priority,battle) {
    const losses=Object.entries(battle.losses).map(([k,n])=>specs()[k].name+' × '+n).join(', ');
    return {type:'missile',title:`Bombardamento ${label(from)} → ${label(to)}`,
      body:`Lanciati ${qty} · Intercettati ${battle.intercepted} · A segno ${qty-battle.intercepted}. Priorità: ${specs()[priority].name}. Difese distrutte: ${losses || 'nessuna'}.`,timestamp:Date.now()};
  }
  function offline(u,p,order) {
    const {to,id,qty,priority}=order;
    check(p,u.researches,to,qty,id);
    if (to) {
      const G=window.__UniversumGalaxyModules;
      const slot=G.generateProceduralSlot(u,to.g,to.s,to.p);
      if (slot.ownerType!=='bot' || slot.occupation || slot.embargo) throw Error('Pianeta non attaccabile.');
      const result=resolve(slot.defenses,qty,priority,u.researches?.weaponsTech,slot.tech?.armourTech);
      const key=G.coordKey(to.g,to.s,to.p);
      (u.galaxyDeltas ||= {})[key]={...u.galaxyDeltas[key],botRolls:G.botRolls(u.galaxyDeltas[key]),defensesOverride:result.defenses};
      const msg=report(p.coords,to,qty,priority,result);
      (u.messages ||= []).unshift({...msg,id:'missile_'+msg.timestamp,time:msg.timestamp});
      if (u.messages.length>80) u.messages.length=80;
    }
    p.defenses[id]-=qty;
  }
  // Checkpoint + revisione del profilo come per la gestione degli hangar.
  const pending=new WeakSet();
  async function online(u,p,order) {
    if (pending.has(u)) throw Error('Operazione missilistica già in corso.');
    pending.add(u);
    try {return await commitOrder(u,p,order);}
    finally {pending.delete(u);}
  }
  async function commitOrder(u,p,order) {
    const G=window.__UniversumMPModules, db=G.getDB(), uid=G.getAuth().currentUser?.uid;
    if (!uid || !u.id) throw Error('Sessione non disponibile.');
    const release=G.beginOrdinaryMutation(u,uid);
    try {
      if (await G.syncPlayerState(u,{force:true})!==true) throw Error('Sincronizzazione non confermata.');
      const {to,id,qty,priority}=order, expected=Number(u.serviceRevision || 0);
      const room=db.collection('online_universes').doc(u.id);
      const planet=c=>room.collection('planets').doc(G.coordsToKey(c));
      const from=planet(p.coords), player=room.collection('players').doc(uid);
      const dest=to && planet(to), reports=room.collection('messages');
      const sent=reports.doc(), received=reports.doc();
      await db.runTransaction(async tx=>{
        const a=(await tx.get(from)).data(), profile=(await tx.get(player)).data();
        if (!a || !profile || a.ownerUid!==uid || a.id!==p.id || Number(profile.serviceRevision||0)!==expected ||
            a.inbox?.defenses?.[id] || count(a.defenses?.[id])!==count(p.defenses?.[id]))
          throw Error('Scorte cambiate. Sincronizza il pianeta.');
        check(a,profile.researches,to,qty,id);
        if (to) {
          const b=(await tx.get(dest)).data();
          if (!b || b.ownerUid===uid || (!b.ownerUid && !b.isNpc) || b.id!==order.planetId ||
              (b.ownerUid || null)!==order.owner || b.occupation || b.embargo)
            throw Error('Bersaglio cambiato o non attaccabile.');
          const enemy=b.ownerUid && !b.isNpc ? (await tx.get(room.collection('players').doc(b.ownerUid))).data() : null;
          if (!b.isNpc && !enemy) throw Error('Difensore non disponibile.');
          const stock=G._applyUnitDelta(b.defenses,b.inbox?.defenses);
          const hit=resolve(stock,qty,priority,profile.researches?.weaponsTech,(enemy?.researches || b.tech)?.armourTech);
          const delta={};
          for (const k of [...Object.keys(hit.losses),AB]) {
            if (hit.defenses[k]!==stock[k]) delta[k]=hit.defenses[k]-stock[k];
          }
          if (Object.keys(delta).length) G._inboxCredit(tx,dest,{defenses:delta},b.inbox?.serviceEvents || {});
          const msg=report(a.coords,to,qty,priority,hit);
          tx.set(sent,{...msg,recipientUid:uid});
          if (enemy) tx.set(received,{...msg,recipientUid:b.ownerUid});
        }
        G.assertOrdinaryMutationAllowed(u,uid);
        if (G.getAuth().currentUser?.uid!==uid) throw Error('Account cambiato.');
        tx.update(from,{['defenses.'+id]:a.defenses[id]-qty,serviceRevision:expected+1,lastUpdated:Date.now()});
        tx.update(player,{serviceRevision:expected+1,serviceCheckpoint:Date.now()});
      });
      if (G.getAuth().currentUser?.uid===uid && Number(u.serviceRevision || 0)===expected) {
        p.defenses[id]-=qty;
        u.serviceRevision=expected+1;
      }
    } finally {release();}
  }
  window.UniversumMissiles={AB,IP,storage,range,check,targets,resolve,offline,online};
})();
