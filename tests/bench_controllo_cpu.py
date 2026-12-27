from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import os,sys,time,statistics
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
root=Path(__file__).parent.resolve()
with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=Path(sys.argv[1]).resolve())) as srv,sync_playwright() as pw:
 Thread(target=srv.serve_forever,daemon=True).start()
 origin=f'http://127.0.0.1:{srv.server_port}'
 b=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN', '/usr/bin/chromium'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 bc=b.new_browser_cdp_session()
 ctx=b.new_context(viewport={'width':1280,'height':820},service_workers='block')
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
 page=ctx.new_page()
 page.set_default_timeout(5000)
 errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
 page.on('response',lambda r:print('http error',r.url,r.status) if r.status>=400 else None)
 page.goto(origin+'/app.html?release=control-test')
 print('browser',b.version,errors)
 ev=page.evaluate
 uid=ev("""async()=>{const u=await __UniversumDBStore.create({name:'CPU',speed:10,npcMode:'peaceful',botMode:'peaceful'});
 u.seed=42;const p=u.planets[0];p.maxTemp=25;p.minTemp=-15;p.fieldsMax=220;p.coords={g:1,s:1,p:5};p.fleet.smallCargo=1;p.buildings.solarPlant=12;p.buildings.crystalMine=1;
 for(let i=1;i<=3;i++){let c=structuredClone(p);c.id='test'+i;c.name='Test'+i;c.coords.p=5+i;u.planets.push(c)}
 await __UniversumDBStore.save(u);return u.id}""")
 page.reload()
 page.locator(f'.universe-card[data-id="{uid}"] [data-action=play]').click()
 page.wait_for_selector('#work-orders')
 print(ev('()=> [UniversumUI.state.currentUniverse.planets.length,UniversumUI.state.currentUniverse.speed,UniversumUI.state.currentUniverse.botMode,document.visibilityState]'))
 def snap():
  x=bc.send('SystemInfo.getProcessInfo')['processInfo']
  return time.monotonic(),{(p['id'],p['type']):p['cpuTime'] for p in x}
 print(snap())
 for view in ['overview','galaxy','movements']:
  if view!='overview': page.locator(f'.sidebar-btn[data-view="{view}"]').click()
  page.wait_for_timeout(3000)
  print(view,ev('()=>document.querySelector(".sidebar-btn.active")?.dataset.view'),errors)
  assert ev('()=>document.querySelector(".sidebar-btn.active")?.dataset.view')==view
  values=[]
  t,a=snap(); phase=ev('UniversumUI.state.planetAnimAngle')
  for i in range(3):
   page.wait_for_timeout(10000)
   end,z=snap()
   diff={k:round((z[k]-a[k])*100/(end-t),3) for k in a.keys()&z.keys()}
   vals=[round(sum(diff.values()),2),round(sum(v for k,v in diff.items() if k[1]=='renderer'),2)]
   newphase=ev('UniversumUI.state.planetAnimAngle');print(view,i,vals,'phase_delta',newphase-phase,'churn',list(a.keys()^z.keys()),flush=True);phase=newphase
   values.append(vals)
   t,a=end,z
  print('median',view,list(map(statistics.median,zip(*values))))
 print('errors',errors)
 b.close()
