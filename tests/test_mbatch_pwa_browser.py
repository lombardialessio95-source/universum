#!/usr/bin/env python3
"""Real local Chromium SW migration, no deployment/network outside loopback."""
import json
import os
from pathlib import Path
import sys
from threading import Thread
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright

base=Path(sys.argv[1]).resolve()
candidate=Path(__file__).resolve().parents[1]
active=base

class Quiet(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=active,**kwargs)
    def log_message(self,*_):
        pass
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()

def version(tree):
    return json.loads((tree/'release-manifest.json').read_text())['version']

with ThreadingHTTPServer(('127.0.0.1',0),Quiet) as srv:
    Thread(target=srv.serve_forever,daemon=True).start()
    origin=f'http://127.0.0.1:{srv.server_port}'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        ctx=browser.new_context()
        page=ctx.new_page()
        page.goto(origin+'/index.html')
        page.wait_for_url('**/app.html?release='+version(base),timeout=28000)
        game_id=page.evaluate('''async () => {
          const u=await __UniversumDBStore.create({name:'PWA backup fixture',speed:1});
          u.planets[0].buildings.metalMine=7;
          await __UniversumDBStore.save(u);
          return u.id;
        }''')
        page.close()
        active=candidate
        page=ctx.new_page()
        page.goto(origin+'/index.html')
        page.wait_for_url('**/app.html?release='+version(candidate),timeout=34000)
        assert page.evaluate('''async id=>{
          const u=await __UniversumDBStore.load(id);
          return u.planets[0].buildings.metalMine===7 && u.planets[0].mineProduction===undefined;
        }''',game_id)
        ctx.set_offline(True)
        page.goto(origin+'/index.html')
        page.wait_for_url('**/app.html?release='+version(candidate),timeout=16000)
        assert page.evaluate('''async id=>(await __UniversumDBStore.load(id)).planets[0].buildings.metalMine===7''',game_id)
        print(f'PASS PWA Chromium: {version(base)} → {version(candidate)}, cache offline e salvataggio IDB preservato')
        ctx.close()
        browser.close()
    srv.shutdown()
