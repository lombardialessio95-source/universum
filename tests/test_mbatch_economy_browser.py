#!/usr/bin/env python3
"""Real browser with isolated IndexedDB and simulated online persistence; loopback only."""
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
        for width in (320,360,1280):
            ctx=browser.new_context(viewport={'width':width,'height':820},has_touch=width<=360,service_workers='block')
            ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            page=ctx.new_page()
            errors=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            page.goto(origin+'/app.html?release=mbatch-economy-test')
            id=page.evaluate('''async () => {
                const u=await __UniversumDBStore.create({name:'Economy M-BATCH',speed:1});
                Object.assign(u.planets[0].buildings,{metalMine:12,crystalMine:8,deuteriumSynth:7,solarPlant:12});
                const other=structuredClone(u.planets[0]);
                other.id='other'; other.name='Altra colonia';other.coords.p=7;u.planets.push(other);
                await __UniversumDBStore.save(u);
                return u.id;
            }''')
            page.reload()
            page.locator(f'.universe-card[data-id="{id}"] [data-action=play]').click()
            def buildings():
                page.locator('[data-view="buildings"]:visible').first.click()
                assert page.locator('[data-mine-rate]:visible').count()==0
            panel=page.locator('#resource-deposit-panel')
            def resource(kind):
                trigger=page.locator(f'[data-deposit="{kind}"]')
                if trigger.get_attribute('aria-expanded')!='true': trigger.click()
                expect(panel).to_be_visible()
                return panel.locator('#deposit-mine-rate')
            def close_panel():
                if panel.is_visible(): panel.locator('#deposit-panel-close').click()
            buildings()
            slider=resource('metal')
            expect(slider).to_have_value('100')
            bounds=panel.bounding_box()
            assert bounds['x']>=0 and bounds['x']+bounds['width']<=width+0.5
            if os.environ.get('UNIVERSUM_UI_SCREENSHOTS'):
                panel.screenshot(path=str(Path(os.environ['UNIVERSUM_UI_SCREENSHOTS'])/f'resources-{width}.png'))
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
            # The other two resources expose independent controls and do not modify metal.
            for resource_type,mine in [('crystal','crystalMine'),('deuterium','deuteriumSynth')]:
                slider=resource(resource_type)
                expect(slider).to_have_attribute('data-mine-rate',mine)
                expect(slider).to_have_value('100')
                # Simulate a long drag across a tick; preserve pending slider value.
                slider.evaluate("(el)=>{el.value='60';el.dispatchEvent(new Event('input',{bubbles:true}));UniversumUI.updateTopBarNumbers();}")
                expect(slider).to_have_value('60')
                expect(panel.locator('#deposit-mine-value')).to_have_text('60%')
                slider.evaluate("(el)=>el.dispatchEvent(new Event('change',{bubbles:true}))")
                page.wait_for_function('''async ([id,mine])=>(await __UniversumDBStore.load(id)).planets[0].mineProduction?.[mine]===60''',arg=[id,mine])
            slider=resource('crystal')
            box=slider.bounding_box()
            if width<=360:
                slider.tap(position={'x':box['width']*.25,'y':box['height']*.5})
            else:
                slider.click(position={'x':box['width']*.25,'y':box['height']*.5})
            page.wait_for_function('''async id=>{const rate=(await __UniversumDBStore.load(id)).planets[0].mineProduction?.crystalMine;return rate>=0 && rate<60 && rate%10===0;}''',arg=id)
            # Changing planet during a drag closes the panel and cannot apply to the other colony.
            page.evaluate('''() => {
                const input=document.getElementById('deposit-mine-rate'),ui=UniversumUI,u=ui.state.currentUniverse;
                input.value='90'; input.dispatchEvent(new Event('input',{bubbles:true}));
                u.activePlanetId='other'; ui.updateTopBarNumbers();
                input.dispatchEvent(new Event('change',{bubbles:true}));
            }''')
            expect(panel).not_to_be_visible()
            assert page.evaluate("UniversumUI.getActivePlanet().mineProduction?.crystalMine===undefined")
            page.evaluate("UniversumUI.state.currentUniverse.activePlanetId=UniversumUI.state.currentUniverse.planets[0].id;UniversumUI.updateTopBarNumbers();UniversumUI.renderCurrentView()")
            close_panel()
            down=page.locator('[data-down="metalMine"]')
            expect(down).to_have_attribute('data-down-level','12')
            dialog=page.locator('#action-confirmation')
            down.click()
            expect(dialog).to_be_visible()
            expect(dialog).to_contain_text('Nessun rimborso')
            expect(dialog).to_contain_text('livello 12 al livello 11')
            bounds=dialog.bounding_box()
            assert bounds['x']>=0 and bounds['x']+bounds['width']<=width+0.5
            if os.environ.get('UNIVERSUM_UI_SCREENSHOTS'):
                dialog.screenshot(path=str(Path(os.environ['UNIVERSUM_UI_SCREENSHOTS'])/f'confirm-{width}.png'))
            dialog.locator('#action-confirm-cancel').click()
            expect(dialog).not_to_be_visible()
            expect(down).to_have_attribute('data-down-level','12')
            down.click()
            page.keyboard.press('Escape')
            expect(dialog).not_to_be_visible()
            expect(down).to_have_attribute('data-down-level','12')
            down.click()
            dialog.locator('#action-confirm-accept').click()
            page.wait_for_function('''async (id)=>(await __UniversumDBStore.load(id)).planets[0].buildings.metalMine===11''',arg=id)
            page.reload()
            page.locator(f'.universe-card[data-id="{id}"] [data-action=play]').click()
            buildings()
            expect(resource('metal')).to_have_value('0')
            expect(resource('deuterium')).to_have_value('60')
            close_panel()
            expect(down).to_have_attribute('data-down-level','11')
            # Real production queue. Cancel and confirm using the same game dialog.
            page.locator('[data-view="overview"]:visible').first.click()
            page.evaluate('''() => {
                const ui=UniversumUI,p=ui.getActivePlanet();
                p.shipyardQueue=[{id:'smallCargo',total:3,remaining:2,unitDurationSec:600,nextUnitEndTime:Date.now()+600000,endTime:Date.now()+1200000,workId:'lotTest'}];
                p.fleet.smallCargo=1;
                ui.renderCurrentView();
            }''')
            cancel=page.locator('[data-job="lotTest"][data-action="cancel"]')
            cancel.click()
            expect(dialog).to_be_visible()
            expect(dialog).to_contain_text('Nessun rimborso')
            dialog.locator('#action-confirm-close').click()
            expect(cancel).to_be_visible()
            cancel.click()
            dialog.locator('#action-confirm-accept').click()
            expect(cancel).not_to_be_visible()
            assert page.evaluate('UniversumUI.getActivePlanet().fleet.smallCargo')==1
            page.wait_for_function('''async id=>(await __UniversumDBStore.load(id)).planets[0].shipyardQueue.length===0''',arg=id)
            # Resource controls aren't exposed in creative mode.
            page.evaluate('UniversumUI.state.currentUniverse.creativeMode=true;UniversumUI.updateTopBarNumbers()')
            resource('metal')
            expect(panel.locator('#deposit-mine-control')).not_to_be_visible()
            close_panel()
            # Real UI/runtime path, with the network boundary replaced by a simulated server.
            page.evaluate('''() => {
                const ui=UniversumUI,g=__UniversumMPModules,u=ui.state.currentUniverse;
                ui.stopGameLoop();
                u.creativeMode=false;
                window.fbAuth={currentUser:{uid:'fixture'}};
                ui.pendingDeparture=()=>null;
                window.onlineActions=[];
                g.ordinaryMutationGuard=()=>({check(){},release(){}});
                g.syncPlayerState=async (world,opts)=>{
                    const action=opts.economy;
                    if (action) {
                        onlineActions.push(action);
                        const p=world.planets.find(p=>p.id===action.planetId);
                        Object.assign(p,UniversumEngine.planEconomyChange(world,p,action));
                    }
                    return true;
                };
                window.UniversumMP={syncPlayerState:g.syncPlayerState};
                ui.startOnlineGame(u);
                ui.stopGameLoop();
            }''')
            slider=resource('metal')
            expect(slider).to_have_value('0')
            slider.focus()
            slider.press('End')
            page.wait_for_function("onlineActions.length===1 && !UniversumUI.state.economyMutation")
            assert page.evaluate("onlineActions[0].kind==='mineRate' && onlineActions[0].id==='metalMine' && onlineActions[0].value===100")
            expect(slider).to_have_value('100')
            close_panel()
            buildings()
            down.click()
            expect(dialog).to_be_visible()
            # Changing account before the destructive confirmation must block it.
            page.evaluate("fbAuth.currentUser.uid='changed'")
            dialog.locator('#action-confirm-accept').click()
            expect(dialog).not_to_be_visible()
            assert page.evaluate("onlineActions.length===1")
            expect(down).to_have_attribute('data-down-level','11')
            page.evaluate("fbAuth.currentUser.uid='fixture'")
            down.click()
            dialog.locator('#action-confirm-accept').click()
            page.wait_for_function("onlineActions.length===2 && !UniversumUI.state.economyMutation")
            expect(down).to_have_attribute('data-down-level','10')
            assert page.evaluate("onlineActions[1].kind==='downgrade' && onlineActions[1].level===11")
            assert not errors,errors
            print(f'PASS Chromium {width}: tre risorse, conferme grafiche, rollback, code, reload IndexedDB, online simulato')
            ctx.close()
        browser.close()
    srv.shutdown()
