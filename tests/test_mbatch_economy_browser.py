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
            page.goto(origin+'/app.html?release=mbatch-economy-test')
            id=page.evaluate('''async () => {
                const u=await __UniversumDBStore.create({name:'Economy M-BATCH',speed:1});
                Object.assign(u.planets[0].buildings,{metalMine:12,solarPlant:12});
                await __UniversumDBStore.save(u);
                return u.id;
            }''')
            page.reload()
            page.locator(f'.universe-card[data-id="{id}"] [data-action=play]').click()
            def buildings():
                page.locator('[data-view="buildings"]:visible').first.click()
                return page.locator('[data-mine-rate="metalMine"]')
            slider=buildings()
            expect(slider).to_have_value('100')
            read_prod='''() => {
                const u=UniversumUI.state.currentUniverse;
                const p=u.planets[0], e=UniversumEngine.getPlanetProduction(p,u);
                return {metal:e.metalPerHour, energy:e.energyConsumed};
            }'''
            before=page.evaluate(read_prod)
            slider.focus()
            slider.press('Home')
            page.wait_for_function('''async (id)=>(await __UniversumDBStore.load(id)).planets[0].mineProduction?.metalMine===0''',arg=id)
            exped=page.evaluate(read_prod)
            assert exped['metal']==30 and exped['energy']<before['energy'],(before,exped)
            # Failure injected at the persistence boundary; a temporary RAM edit must roll back.
            page.evaluate('''() => {
                const save=UniversumDB.save;
                UniversumDB.save=async()=>{
                    UniversumDB.save=save;
                    throw Error('Errore sintetico di salvataggio');
                };
            }''')
            slider.focus()
            slider.press('End')
            page.get_by_text('Errore sintetico di salvataggio',exact=False).first.wait_for()
            expect(slider).to_have_value('0')
            down=page.locator('[data-down="metalMine"]')
            expect(down).to_have_attribute('data-down-level','12')
            page.once('dialog',lambda dialog:dialog.dismiss())
            down.click()
            expect(down).to_have_attribute('data-down-level','12')
            page.once('dialog',lambda dialog:dialog.accept())
            down.click()
            page.wait_for_function('''async (id)=>(await __UniversumDBStore.load(id)).planets[0].buildings.metalMine===11''',arg=id)
            page.reload()
            page.locator(f'.universe-card[data-id="{id}"] [data-action=play]').click()
            expect(buildings()).to_have_value('0')
            expect(down).to_have_attribute('data-down-level','11')
            assert not errors,errors
            print(f'PASS M01/M03 Chromium {width}: energia, rollback salvataggio, conferma, reload IndexedDB')
            ctx.close()
        browser.close()
    srv.shutdown()
