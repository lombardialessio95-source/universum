'use strict';

const assert = require('node:assert/strict');
const {E, win, doc, sb, uni, fs, path, root, now, setTime} = require('./helpers/game');

// Minimal deterministic IndexedDB adapter: data always gets copied across the
// storage boundary. Integration with actual IndexedDB belongs to the browser pass.
const rows = new Map();
const request = fn => {
  const req = {};
  queueMicrotask(() => { req.result = fn(); req.onsuccess?.({target:req}); });
  return req;
};
const store = {
  getAll(){ return request(()=>structuredClone([...rows.values()])); },
  get(id){ return request(()=>structuredClone(rows.get(id))); },
  put(u){ return request(()=>rows.set(u.id,structuredClone(u))); }
};
sb.indexedDB = {open(){return request(()=>({transaction(){return {objectStore(){return store;}};}}));}};
const db = win.__UniversumDBStore;
const UI = win.UniversumUI;
const elements = new Map();
doc.getElementById = id => elements.get(id) ?? null;
let active;
UI.getActivePlanet = () => active;
UI.getActivePlanetIndex = () => UI.state.currentUniverse.planets.indexOf(active);
UI.bindWorkOrders = UI.startPlanetCanvas = UI.updateTopBarNumbers = UI.renderCurrentView =
  UI.playSound = UI.toast = () => {};
UI.blockPendingMutation = () => false;
let writes=0;
UI.persistUniverseState=async()=>{writes++;};
const viewport = {
  set innerHTML(html) {
    elements.clear();
    for (const [,id] of html.matchAll(/<button[^>]*\sid="([^"]+)"/g))
      elements.set(id,{addEventListener(type,fn){this[type]=fn;}});
  },
  querySelector(){return null;}
};
function render(u,online=false){
  active=u.planets[0];
  Object.assign(UI.state,{currentUniverse:u,isMultiplayerMode:online});
  UI.renderOverview(viewport);
  return ['turbo','event'].map(key=>elements.get('btn-overview-'+key) ?? null);
}
function permissions([turbo,event]){return [!!turbo,!!event];}

(async()=>{
  setTime(1_800_000_000_000);
  const combinations=[{}, {turboEnabled:true}, {eventScanEnabled:true}, {turboEnabled:true,eventScanEnabled:true}];
  for(const [i,config] of combinations.entries()){
    const created=await db.create({name:'M06 '+i,emperor:'Tester',...config});
    const want=[Boolean(i&1),Boolean(i&2)];
    const loaded=await db.load(created.id);
    assert.deepEqual([loaded.turboEnabled,loaded.eventScanEnabled],want);
    const copy=await db.importJSON(await db.exportJSON(created.id));
    assert.notEqual(copy.id,loaded.id);
    assert.deepEqual([copy.turboEnabled,copy.eventScanEnabled],want);
    assert.deepEqual(permissions(render(copy)),want);
    assert.deepEqual(permissions(render(copy,true)),[false,false]);
    assert.ok(elements.has('btn-overview-open-chat'));
    const res=structuredClone(copy.planets[0].resources);
    copy.turboUntil=now()+60000;
    if(!want[0]){
      assert.throws(()=>E.activateTurbo(copy),/disattivato/);
      assert.equal(E.getEffectiveSpeed(copy),copy.speed);
    }else{
      assert.ok(E.activateTurbo(copy).active);
      assert.equal(E.getEffectiveSpeed(copy),copy.speed*2);
    }
    if(!want[1]){
      assert.throws(()=>E.scanEvent(copy,0),/disattivata/);
      assert.deepEqual(copy.planets[0].resources,res);
    }else{
      const gain=E.scanEvent(copy,0);
      assert.deepEqual(copy.planets[0].resources,{...res,metal:res.metal+gain.metal,crystal:res.crystal+gain.crystal});
    }
  }
  console.log('PASS M06: quattro combinazioni, creazione, IDB simulato, export/import, logica/UI offline e maschera online');

  const legacy=await db.importJSON(JSON.stringify({...uni(),name:'Legacy M06'}));
  assert.equal(Object.hasOwn(legacy,'turboEnabled'),false);
  assert.equal(Object.hasOwn(legacy,'eventScanEnabled'),false);
  assert.deepEqual(permissions(render(legacy)),[true,true]);
  assert.ok(E.activateTurbo(legacy).active);
  assert.ok(E.scanEvent(legacy,0).metal>0);
  assert.deepEqual(permissions(render({...legacy,serviceRevision:0},true)),[false,false]);
  assert.throws(()=>E.activateTurbo({...legacy,serviceRevision:0}),/disattivato/);
  assert.throws(()=>E.scanEvent({...legacy,serviceRevision:0},0),/disattivata/);
  console.log('PASS M06: backup preesistente, entrambe disponibili, nessuna attivazione online');

  const old=uni();
  const [turbo,event]=render(old);
  const initial=structuredClone(old.planets[0].resources);
  UI.state.isMultiplayerMode=true;
  await turbo.click(); await event.click();
  UI.state.isMultiplayerMode=false;
  old.turboEnabled=old.eventScanEnabled=false;
  await turbo.click(); await event.click();
  assert.equal(old.turboUntil,undefined);
  assert.deepEqual(old.planets[0].resources,initial);
  assert.equal(writes,0);
  assert.match(fs.readFileSync(path.join(root,'db.js'),'utf8'),/id="cfg-turbo" type="checkbox"/);
  assert.match(fs.readFileSync(path.join(root,'db.js'),'utf8'),/id="cfg-event-scan" type="checkbox"/);
  console.log('PASS M06: click obsoleti respinti dopo cambio modalità o disponibilità');
})().catch(err=>{console.error(err);process.exitCode=1;});
