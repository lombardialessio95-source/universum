#!/usr/bin/env python3
"""Chromium + IndexedDB reali; consente solo loopback, nessun accesso Firebase."""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


with ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=root)) as srv:
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{srv.server_port}'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get('CHROME_BIN'),
                                     args=['--no-sandbox'])
        for width in (360, 1280):
            ctx = browser.new_context(viewport={'width': width, 'height': 820}, service_workers='block')
            ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin + '/') else route.abort())
            page = ctx.new_page()
            failures = []
            page.on('pageerror', lambda error: failures.append(str(error)))
            page.goto(origin + '/app.html?release=mbatch-options-test')
            form = page.locator('#form-create-universe')
            toolbar = page.locator('#btn-turbo-toggle')
            turbo = page.locator('#btn-overview-turbo')
            scan = page.locator('#btn-overview-event')
            for n in range(4):
                name = f'M06 {width}-{n}'
                page.locator('#btn-open-create').click()
                expect(page.locator('#cfg-turbo')).not_to_be_checked()
                expect(page.locator('#cfg-event-scan')).not_to_be_checked()
                page.locator('#cfg-name').fill(name)
                page.locator('#cfg-tutorial').uncheck()
                if n & 1:
                    page.locator('#cfg-turbo').check()
                if n & 2:
                    page.locator('#cfg-event-scan').check()
                form.locator('button[type=submit]').click()
                card = page.locator('.universe-card').filter(has_text=name)
                expect(page.locator('#overview-planet-canvas')).to_be_visible()
                expect(turbo).to_have_count(int(bool(n & 1)))
                expect(scan).to_have_count(int(bool(n & 2)))
                (expect(toolbar).to_be_visible if n & 1 else expect(toolbar).to_be_hidden)()
                state = page.evaluate('''() => {
                  const {currentUniverse:u}=UniversumUI.state;
                  return {id:u.id, flags:[u.turboEnabled,u.eventScanEnabled],metal:u.planets[0].resources.metal};
                }''')
                assert state['flags'] == [bool(n & 1), bool(n & 2)], (width,n,state)
                if n & 1:
                    toolbar.click()
                    page.wait_for_function('UniversumUI.state.currentUniverse.turboUntil > Date.now()')
                if n & 2:
                    scan.click()
                    page.wait_for_function('(old)=>UniversumUI.state.currentUniverse.planets[0].resources.metal >= old + 1500',
                                           arg=state['metal'])
                # The JS visible state can precede disk completion: verify the persisted effect.
                if n & 3:
                    page.wait_for_function('''async ({id,metal,n})=>{
                    const u=await __UniversumDBStore.load(id);
                    return (!(n&1)||u.turboUntil>Date.now())&&(!(n&2)||u.planets[0].resources.metal>=metal+1500);
                    }''',arg={**state,'n':n})
                page.reload()
                saved = page.evaluate('(id)=>__UniversumDBStore.load(id)',state['id'])
                assert [saved['turboEnabled'],saved['eventScanEnabled']] == state['flags']
                if n & 1:
                    assert saved['turboUntil'] > 0
                if n & 2:
                    assert saved['planets'][0]['resources']['metal'] >= state['metal'] + 1500
                card.locator('[data-action=play]').click()
                expect(turbo).to_have_count(int(bool(n & 1)))
                expect(scan).to_have_count(int(bool(n & 2)))
                page.locator('#btn-back-lobby').click()
            legacy_id = page.evaluate('''async () => {
                const clean = await __UniversumDBStore.create({name:'Stock vecchio',speed:1});
                delete clean.turboEnabled; delete clean.eventScanEnabled;
                return (await __UniversumDBStore.importJSON(JSON.stringify({...clean,name:'Import legacy'}))).id;
            }''')
            page.reload()
            page.locator(f'.universe-card[data-id="{legacy_id}"] [data-action=play]').click()
            expect(turbo).to_be_visible()
            expect(scan).to_be_visible()
            expect(toolbar).to_be_visible()
            page.evaluate('''() => {
              UniversumUI.state.isMultiplayerMode=true;
              UniversumUI.renderOverview(document.querySelector('#game-viewport'));
              UniversumUI.updateTopBarNumbers();
            }''')
            expect(turbo).to_have_count(0)
            expect(scan).to_have_count(0)
            expect(toolbar).to_be_hidden()
            assert not failures, (width,failures)
            print(f'PASS M06 Chromium {width}px: 4 configurazioni, riapertura IndexedDB, import legacy, maschera modalità online simulata')
            ctx.close()
        browser.close()
    srv.shutdown()
