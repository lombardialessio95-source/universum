(function(){
  'use strict';
  const UI=window.UniversumUI, M=window.UniversumMissiles;
  let busy=false;
  UI.missileOrder=function(u,p,id,slot=null){
    if (busy || document.getElementById('missile-order')) return;
    const online=UI.state.isMultiplayerMode, to=slot ? {...slot.coords} : null;
    const available=Number(p.defenses?.[id] || 0);
    const dialog=document.createElement('dialog');
    dialog.id='missile-order';
    dialog.className='glass-panel';
    dialog.style.cssText='margin:auto;width:min(94vw,440px);max-height:90dvh;overflow:auto;background:#0a1626;color:#edf6ff;padding:20px;border:1px solid var(--res-crystal);border-radius:14px';
    const label=c=>[c.g,c.s,c.p].map(Number).join(':');
    const name=UI.escapeHTML(window.UniversumData.DEFENSES[id].name);
    dialog.innerHTML=`<form style="display:grid;gap:14px">
      <h2 style="font-size:1.1rem">${to?'Bombardamento planetario':'Smantella scorte'}</h2>
      <p>${name} · Disponibili ${available}</p>
      ${to ? `<strong>[${label(p.coords)}] → [${label(to)}]</strong>
      <p>Gittata di ${M.range(u.researches)} sistemi nella stessa galassia. Impatto immediato. Ogni antibalistico ferma una testata.</p>
      <label>Difesa prioritaria<select class="form-control" name="priority" style="width:100%;background:#102039;color:white">
        ${M.targets().map(k=>`<option value="${k}">${UI.escapeHTML(window.UniversumData.DEFENSES[k].name)}</option>`).join('')}
      </select></label>
      <p class="text-muted">Il danno residuo passa alle altre difese in ordine di elenco. Nessuna riparazione automatica. Flotta, edifici e risorse restano intatti.</p>` :
      '<p>Libera spazio nel silo. Le risorse non verranno rimborsate.</p>'}
      <label>Quantità<input class="form-control" type="number" inputmode="numeric" name="qty" value="1" min="1" max="${available}" required style="width:100%"></label>
      <p role="alert" style="color:#ffada5"></p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-ghost">Annulla</button>
      <button type="submit" class="btn btn-red">${to?'Lancia ora':'Smantella'}</button></div>
    </form>`;
    document.body.appendChild(dialog);
    dialog.onclose=()=>dialog.remove();
    dialog.oncancel=e=>{if(busy)e.preventDefault();};
    const form=dialog.querySelector('form');
    form.querySelector('button').onclick=()=>dialog.close();
    form.onsubmit=async e=>{
      e.preventDefault();
      if(busy) return;
      const order={id,to,qty:form.elements.qty.valueAsNumber,priority:form.elements.priority?.value,
        planetId:slot?.planetId,owner:slot?.ownerUid || null};
      busy=true;
      const buttons=form.querySelectorAll('button');
      buttons.forEach(b=>b.disabled=true);
      try {
        if (UI.state.currentUniverse!==u || UI.getActivePlanet()!==p || online!==UI.state.isMultiplayerMode)
          throw Error('Pianeta cambiato. Riapri il pannello.');
        M.check(p,u.researches,to,order.qty,id);
        if (online) await M.online(u,p,order);
        else {
          const key=to && window.__UniversumGalaxyModules.coordKey(to.g,to.s,to.p);
          const old=key && u.galaxyDeltas?.[key],messages=[...(u.messages || [])];
          M.offline(u,p,order);
          try { await window.UniversumDB.save(u); }
          catch(err){
            p.defenses[id]+=order.qty;
            if(key) {
              if(old) u.galaxyDeltas[key]=old; else delete u.galaxyDeltas[key];
              u.messages=messages;
            }
            throw err;
          }
        }
        dialog.close();
        UI.toast(to?'Bombardamento completato. Apri Rapporti per i dettagli.':'Scorte smantellate.','success');
        if (UI.state.currentUniverse===u) UI.renderCurrentView();
      } catch(err) {
        form.querySelector('[role=alert]').textContent=err.message;
      } finally {busy=false;buttons.forEach(b=>b.disabled=false);}
    };
    dialog.showModal();
  };
})();
