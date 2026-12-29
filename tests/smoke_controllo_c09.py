"""Local-only C09 spy launch smoke. CHROME_BIN optional, TEST_ROOT for baseline."""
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
  page.goto(origin+'/app.html?release=c09')
  ev=page.evaluate
  uid=ev("""async()=>{const u=await __UniversumDBStore.create({name:'Spy',speed:10,npcMode:'peaceful',botMode:'peaceful'});
  u.seed=42;const p=u.planets[0];p.buildings.shipyard=5;u.researches.combustionDrive=4;p.coords={g:1,s:1,p:5};
  for(let i=1;i<=3;i++){let c=structuredClone(p);c.id='test'+i;c.name='Test'+i;c.coords.p=5+i;u.planets.push(c)}
  await __UniversumDBStore.save(u);return u.id}""")
  page.reload()
  page.locator(f'.universe-card[data-id="{uid}"] [data-action=play]').click()
  page.wait_for_selector('#work-orders')
  ev('window.ui=UniversumUI;window.st=ui.state;st.soundMuted=false')
  ev("""()=>{ui.stopGameLoop();const u=st.currentUniverse,p=u.planets[0];
    p.fleet={smallCargo:2,espionageProbe:3};p.resources={metal:1e6,crystal:1e6,deuterium:1e6};
    st.fleetTarget={g:1,s:2,p:1};st.fleetMission='spy';st.fleetSelection={smallCargo:1};
    st.fleetCargo={metal:0,crystal:0,deuterium:0};ui.switchView('fleet');}""")
  btn=page.locator('#btn-launch-fleet')
  assert btn.is_disabled() and 'Sonda Spia' in page.inner_text('body'),page.inner_text('body')[-900:]
  ev('st.fleetSelection.espionageProbe=1;ui.renderCurrentView()')
  assert btn.is_enabled(),page.inner_text('body')[-900:]
  ev("""()=>{const u=st.currentUniverse;u.galattiche=[{id:'fg',name:'Gal test',coords:{g:1,s:1,p:3},
    orbitingFleet:{smallCargo:20,espionageProbe:3},resources:{metal:1e6,crystal:1e6,deuterium:1e6}}];
    st.currentGalatticaFleetId='fg';st.fleetSelection={smallCargo:1};
    st.fleetMission='spy';ui.switchView('galattica-fleet')}""")
  btn=page.locator('#btn-gal-fleet-send')
  assert btn.is_disabled() and 'Sonda Spia' in page.inner_text('#gal-fleet-quote')
  page.fill('.gal-fleet-qty[data-sid=espionageProbe]','1')
  assert btn.is_enabled(),page.inner_text('#gal-fleet-quote')
  page.fill('.gal-fleet-qty[data-sid=espionageProbe]','0')
  assert btn.is_disabled() and not ev('st.currentUniverse.fleetsInFlight.length')
  assert not errors,errors
  print(width,'C09 spy launch OK')
  ctx.close()
 b.close()
