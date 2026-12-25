#!/usr/bin/env python3
"""Offline UI and IndexedDB through app.html; blocks all non-loopback requests."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

root=Path(__file__).resolve().parents[1]
with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet,directory=root)) as srv:
    Thread(target=srv.serve_forever,daemon=True).start()
    origin=f'http://127.0.0.1:{srv.server_port}'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
        for width in (360,1280):
            ctx=browser.new_context(viewport={'width':width,'height':820},service_workers='block')
            ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            page=ctx.new_page()
            errors=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            page.goto(origin+'/app.html?release=missile-test')
            page.set_default_timeout(5500)
            id=page.evaluate('''async () => {
                const u=await __UniversumDBStore.create({name:'Silo',speed:1});
                u.creativeMode=true;
                const p=u.planets[0];
                Object.assign(p.buildings,{shipyard:4,missileSilo:4});
                Object.assign(u.researches,{impulseDrive:4});
                p.coords={g:1,s:1,p:5};const g=1,s=2;
                for(let seed=1;seed<100;seed++){
                    u.seed=seed;
                    const bot=UniversumGalaxy.getSystemData(u,g,s).slots.find(x=>x.ownerType==='bot');
                    if(!bot) continue;
                    u.galaxyDeltas[bot.key]={defensesOverride:{antiBallisticMissile:1,rocketLauncher:30}};
                    await __UniversumDBStore.save(u);
                    return u.id;
                }
            }''')
            page.reload()
            def load():
                page.locator(f'.universe-card[data-id="{id}"] [data-action=play]').click()
            def view(name):
                if width==360 and name in ('defense','reports'): page.locator('#btn-mobile-menu').click()
                page.locator(f'[data-view="{name}"]:visible').first.click()
            load()
            view('buildings')
            expect(page.get_by_text('Silo missilistico',exact=True).first).to_be_visible()
            view('defense')
            ip='[data-uid="interplanetaryMissile"]'
            page.locator('.unit-qty-input'+ip).fill('5')
            page.locator('.btn-produce-unit'+ip).click()
            expect(page.get_by_text('Silo missilistico · 10/40',exact=False)).to_be_visible()
            page.locator('[data-scrap=interplanetaryMissile]').click()
            page.locator('#missile-order button[type=submit]').click()
            expect(page.get_by_text('Silo missilistico · 8/40',exact=False)).to_be_visible()
            view('galaxy')
            page.locator('#gal-next-s').click()
            page.locator('[data-act=missiles]').first.click()
            dialog=page.locator('#missile-order')
            expect(dialog).to_be_visible()
            assert dialog.evaluate('d=>d.scrollWidth<=d.clientWidth+1')
            dialog.locator('input').fill('2')
            dialog.locator('button[type=submit]').click()
            expect(dialog).to_have_count(0)
            page.reload()
            load()
            view('reports')
            expect(page.get_by_text('Bombardamento [',exact=False)).to_be_visible()
            expect(page.get_by_text('Intercettati 1',exact=False)).to_be_visible()
            assert page.evaluate('UniversumUI.state.currentUniverse.planets[0].defenses.interplanetaryMissile')==2
            assert not errors,errors
            print('PASS',width)
            ctx.close()
        browser.close()
