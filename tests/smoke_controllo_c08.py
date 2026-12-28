"""Local-only C08 UI/AudioContext smoke. CHROME_BIN optional, TEST_ROOT for baseline."""
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import os,time
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
root=Path(os.environ.get('TEST_ROOT',Path(__file__).resolve().parents[1]))
with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=root)) as srv,sync_playwright() as pw:
 Thread(target=srv.serve_forever,daemon=True).start()
 origin=f'http://127.0.0.1:{srv.server_port}'
 b=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--disable-gpu'],ignore_default_args=['--mute-audio'])
 bc=b.new_browser_cdp_session()
 for width in [1280,360]:
  ctx=b.new_context(viewport={'width':width,'height':820},service_workers='block',has_touch=width==360)
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
  page=ctx.new_page()
  page.set_default_timeout(5000)
  errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
  page.goto(origin+'/app.html?release=c08')
  ev=page.evaluate
  uid=ev("""async()=>{const u=await __UniversumDBStore.create({name:'Audio',speed:10,npcMode:'peaceful',botMode:'peaceful'});
  u.seed=42;const p=u.planets[0];p.buildings.shipyard=5;u.researches.combustionDrive=4;p.coords={g:1,s:1,p:5};
  for(let i=1;i<=3;i++){let c=structuredClone(p);c.id='test'+i;c.name='Test'+i;c.coords.p=5+i;u.planets.push(c)}
  await __UniversumDBStore.save(u);return u.id}""")
  page.reload()
  page.locator(f'.universe-card[data-id="{uid}"] [data-action=play]').click()
  page.wait_for_selector('#work-orders')
  ev('window.ui=UniversumUI;window.st=ui.state;st.soundMuted=false')
  if width==1280:
   page.click('.sidebar-btn[data-view=shipyard]')
   for n in [10,1]:page.click(f'button[data-uid=smallCargo][data-qty="{n}"]')
   page.click('.sidebar-btn[data-view=movements]')
   page.wait_for_timeout(2000)
   def cpu():return sum(x['cpuTime'] for x in bc.send('SystemInfo.getProcessInfo')['processInfo'] if 'audio' in x['type'])
   start=cpu();page.wait_for_timeout(10000)
   print('audio CPU s/10s',cpu()-start,ev('st.audioCtx?.state'),flush=True)
   if os.environ.get('BASELINE'):break
   assert ev('st.audioCtx.state')=='suspended'
   for tone in ['alarm','success','error','complete']:
    ev(f"ui.playSound('{tone}');ui.playSound('click')")
    page.wait_for_timeout(90)
    assert ev('st.audioCtx.state==="running" && st.audioVoices>0')
    page.wait_for_timeout(950)
    assert ev('st.audioCtx.state==="suspended" && st.audioVoices===0')
  ev("""()=>{const u=st.currentUniverse;ui.stopGameLoop();
    const r={id:'a',targetName:'Synthetic',key:'1:2:4',resources:{metal:12345,crystal:6789,deuterium:2468},fleet:{smallCargo:13},defenses:{rocketLauncher:17},buildings:{solarPlant:0},tech:{weaponsTech:7,shieldingTech:5,armourTech:3}};
    u.spyReports=[r,{...r,id:'b',fleet:null,tech:null,buildings:null,defenses:{}}];
    window.body=__UniversumGalaxyModules.spySummary(r);
    ui.switchView('espionage');}""")
  page.wait_for_selector('.btn-open-sim')
  assert '× 0' in ev('body') and '× 17' in ev('body')
  assert 'non rilevata' in page.inner_text('body')
  assert 'nessuna unità' in page.inner_text('body')
  page.locator('details:has(.copy-spy) summary').first.click()
  page.locator('.copy-spy').first.click()
  assert '× 13' in page.locator('textarea[readonly]').first.input_value()
  assert ev('document.querySelector(".copy-spy").nextElementSibling.textContent') in ['Copiato.','Testo selezionato. Usa Copia sul dispositivo.']
  ev("""async()=>{st.currentUniverse.spyReports=[];st.isMultiplayerMode=true;
    window.UniversumMP={getReports:async()=>[{type:'spy',timestamp:123,title:'Rapporto Spionaggio su X',body:body+' Intercettazione, round: 1.'},{type:'spy',timestamp:123,title:'Spionaggio [X]',body:'Rapporto storico'}]};
    await ui.renderEspionageAndSim(document.querySelector('#game-viewport'));}""")
  assert page.locator('.copy-spy').count()==1
  assert 'Rapporto storico' in page.text_content('body')
  assert 'Intercettazione' not in page.locator('textarea[readonly]').first.input_value()
  assert not errors,errors
  print(width,'C08 archive PASS')
  ctx.close()
 b.close()
