from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import os
from threading import Thread
from playwright.sync_api import sync_playwright,expect
root=Path(os.environ.get('TEST_ROOT',Path(__file__).resolve().parents[1]))
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=root)) as srv:
    Thread(target=srv.serve_forever,daemon=True).start()
    origin=f'http://127.0.0.1:{srv.server_port}'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
        for width in (360,1280):
            ctx=browser.new_context(viewport={'width':width,'height':820},has_touch=width==360,service_workers='block')
            ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            page=ctx.new_page()
            page.set_default_timeout(6000)
            errors=[];dialogs=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            page.on('dialog',lambda d:(dialogs.append(d.message),d.dismiss()))
            page.goto(origin+'/app.html?release=verify-ransom')
            page.evaluate('''async () => {
                const u=await __UniversumDBStore.create({name:'Fixtures',speed:1});
                const p=u.planets[0]; p.coords={g:1,s:1,p:5};
                p.resources={metal:1000000,crystal:1000000,deuterium:1000000};
                p.fleet={smallCargo:20,lightFighter:100};
                Object.assign(u.researches,{combustionDrive:6,computerTech:10});
                const second=structuredClone(p);second.id='fixture-colony';second.name='Colonia di prova';second.coords.p=7;second.resources.metal=4321;u.planets.push(second);
                const ui=UniversumUI;
                window.fbAuth={currentUser:{uid:'fixture'}};
                ui.pendingDeparture=()=>null;
                window.captured=[];
                __UniversumMPModules.readOccupationV2LaunchMode=async()=>true;
                window.UniversumMP={launchOnlineFleet:async(u,i,coords,mission,ships,cargo,options)=>{
                    captured.push({coords:structuredClone(coords),mission,ships:structuredClone(ships),
                       ransom:structuredClone(options.ransom),cargo:structuredClone(cargo)});
                    throw Error('Intercettazione di prova: nessuna partenza reale.');
                }};
                ui.startOnlineGame(u);ui.stopGameLoop();
                window.ui=ui; window.u=u; window.prepare=(own=false)=>{
                    const st=ui.state;st.fleetTarget={g:1,s:1,p:own?7:9};
                    st.fleetMission=own?'attack':'occupy';
                    st.fleetSelection={smallCargo:2,lightFighter:5};
                    st.fleetCargo={metal:0,crystal:0,deuterium:100};
                    st.fleetRansom={metal:0,crystal:0,deuterium:0};
                    ui.switchView('fleet');
                };
                prepare();
            }''')
            loc=page.locator; ev=page.evaluate
            def enter():
                for res,value in [('m',12500),('c',6400),('d',1800)]:loc('#flt-ransom-'+res).fill(str(value))
            def read():return [loc('#flt-ransom-'+res).input_value() for res in ['m','c','d']]
            expected=['12500','6400','1800']
            enter()
            loc('.btn-fleet-plus10[data-sid="lightFighter"]').click()
            assert read()==expected,read()
            loc('.fleet-ship-input[data-sid="lightFighter"]').fill('7')
            loc('.fleet-ship-input[data-sid="lightFighter"]').press('Tab')
            assert read()==expected
            for btn in ['#btn-fleet-zero','#btn-fleet-all']:
                loc(btn).click()
                assert read()==expected
            loc('#flt-target-s').fill('2')
            loc('#flt-target-s').press('Tab')
            assert read()==expected
            loc('#flt-ransom-c').fill('0')
            ev("ui.renderCurrentView()")
            assert read()==['12500','0','1800']
            # No selected ships: no quote, no launch.
            loc('#btn-fleet-zero').click()
            expect(loc('#btn-launch-fleet')).to_be_disabled()
            expect(loc('#flt-cargo-status')).to_contain_text('seleziona le navi')
            assert loc('#game-viewport').get_by_text('Viaggio: —',exact=True).count()==1
            loc('#flt-ransom-c').fill('6400')
            ev("ui.state.fleetSelection={smallCargo:2,lightFighter:5};ui.renderCurrentView()")
            loc('#btn-launch-fleet').click()
            page.wait_for_function('captured.length===1')
            assert ev('captured[0].ransom')=={'metal':12500,'crystal':6400,'deuterium':1800}
            def attack():
                ev("prepare(true)")
                # Select explicit Attack before warning.
                loc('#flt-mission-select').evaluate("""s=>{s.value='attack';s.dispatchEvent(new Event('change',{bubbles:true}))}""")
                expect(loc('#flt-mission-select')).to_have_value('attack')
                loc('#btn-launch-fleet').click()
                expect(loc('#action-confirmation')).to_be_visible()
                expect(loc('#action-confirm-message')).to_contain_text('Colonia di prova [1:1:7]')
                if os.environ.get('SCREEN_DIR'):
                    page.screenshot(path=str(Path(os.environ['SCREEN_DIR'])/f'alert-{width}.png'))
            before=ev("JSON.stringify([u.planets.map(p=>[p.resources,p.fleet]),u.fleetsInFlight])")
            attack()
            loc('#action-confirm-cancel').click()
            assert ev('captured.length')==1
            assert ev("JSON.stringify([u.planets.map(p=>[p.resources,p.fleet]),u.fleetsInFlight])")==before
            attack()
            page.keyboard.press('Escape')
            assert ev('captured.length')==1
            attack()
            ev("fbAuth.currentUser.uid='changed'")
            loc('#action-confirm-accept').click()
            assert ev('captured.length')==1
            ev("fbAuth.currentUser.uid='fixture'")
            attack()
            ev("ui.state.fleetTarget.p=9")
            loc('#action-confirm-accept').click()
            assert ev('captured.length')==1
            attack()
            loc('#action-confirm-accept').click()
            page.wait_for_function('captured.length===2')
            assert ev('captured[1].mission')=='attack'
            # Liberation bypasses self-attack warning; friendly transport too.
            ev("u.planets[1].occupation={occupierUid:'enemy'};prepare(true)")
            loc('#btn-launch-fleet').click()
            page.wait_for_function('captured.length===3')
            assert not loc('#action-confirmation').is_visible()
            ev("delete u.planets[1].occupation;prepare(true);ui.state.fleetMission='transport';ui.renderCurrentView()")
            loc('#btn-launch-fleet').click()
            page.wait_for_function('captured.length===4')
            # Galattica origin, actual UI path with mock dispatch.
            ev("""() => {
                u.galattiche=[{id:'fixture-gal',name:'Gal di prova',coords:{g:1,s:1,p:3},orbitingFleet:{smallCargo:20},resources:{metal:100000,crystal:100000,deuterium:100000}}];
                __UniversumMPModules.launchGalattica=async(...args)=>{captured.push({mission:args[3]});throw Error('intercettato');};
                const st=ui.state;st.currentGalatticaFleetId='fixture-gal';st.fleetTarget={g:1,s:1,p:7};st.fleetMission='attack';st.fleetSelection={smallCargo:2};st.fleetCargo={metal:0,crystal:0,deuterium:0};
                ui.switchView('galattica-fleet');
            }""")
            loc('#btn-gal-fleet-send').click()
            expect(loc('#action-confirmation')).to_be_visible()
            loc('#action-confirm-cancel').click()
            assert ev('captured.length')==4
            loc('#btn-gal-fleet-send').click()
            loc('#action-confirm-accept').click()
            page.wait_for_function('captured.length===5')
            # Identical ETA, first render, ticks, hidden/resumed, and no ETA.
            ev("""() => {
                window.realNow=Date.now.bind(Date);window.clock=realNow();Date.now=()=>clock;
                u.fleetsInFlight=[{id:'test',mission:'transport',status:'outbound',originCoords:u.planets[0].coords,targetCoords:u.planets[1].coords,departureTime:clock-10000,arrivalTime:clock+1304000,returnTime:clock+2608000,ships:{smallCargo:1},cargo:{metal:0,crystal:0,deuterium:0}}];
                ui.switchView('overview');
            }""")
            expect(loc('.live-timer[data-end]').first).to_have_text('00:21:44')
            ev("ui.switchView('movements')")
            expect(loc('.live-timer[data-end]').first).to_have_text('00:21:44')
            ev("ui.switchView('overview');ui.startGameLoop();clock+=1000")
            expect(loc('.live-timer[data-end]').first).to_have_text('00:21:43')
            ev("clock+=1000")
            expect(loc('.live-timer[data-end]').first).to_have_text('00:21:42')
            # Real custom select option and resource labels update together.
            trigger=loc('#active-planet-select + .uni-select-wrap .uni-select-trigger')
            trigger.evaluate('el=>el.scrollIntoView({block:"center"})')
            page.wait_for_timeout(250)
            trigger.click()
            loc('.uni-select-menu.open').get_by_text('Colonia di prova [1:1:7]',exact=True).click()
            expect(trigger).to_contain_text('Colonia di prova')
            expect(loc('#game-viewport h2').first).to_contain_text('Colonia di prova')
            assert ev("ui.getActivePlanet().id==='fixture-colony'")
            assert ev("document.querySelector('#res-metal-val').textContent===ui.formatNum(ui.getActivePlanet().resources.metal)")
            assert not ev("document.querySelector('#active-planet-select + .uni-select-wrap button').getAttribute('aria-label')")
            expect(loc('.live-timer[data-end]').first).to_have_text('00:21:42')
            ev("""() => {Object.defineProperty(document,'hidden',{configurable:true,value:true});clock+=15000;}""")
            page.wait_for_timeout(1200)
            expect(loc('.live-timer[data-end]').first).to_have_text('00:21:42')
            ev("""() => {Object.defineProperty(document,'hidden',{configurable:true,value:false});}""")
            expect(loc('.live-timer[data-end]').first).to_have_text('00:21:27')
            ev("delete u.fleetsInFlight[0].arrivalTime;ui.renderCurrentView()")
            expect(loc('.live-timer[data-end]').first).to_have_text('--:--')
            page.wait_for_timeout(1200)
            expect(loc('.live-timer[data-end]').first).to_have_text('--:--')
            ev("ui.switchView('movements')")
            expect(loc('.live-timer[data-end]').first).to_have_text('--:--')
            # Returning and exploration phase use the same ETA in both views.
            ev("""() => {
                const f=u.fleetsInFlight[0];f.status='returning';f.returnTime=clock+84000;
                ui.switchView('overview');
            }""")
            expect(loc('.live-timer[data-end]').first).to_have_text('00:01:24')
            ev("ui.switchView('movements')")
            expect(loc('.live-timer[data-end]').first).to_have_text('00:01:24')
            ev("""() => {
                Object.assign(u.fleetsInFlight[0],{mission:'expedition',status:'outbound',
                  zoneArrivalTime:clock-10000,explorationEndTime:clock+184000,
                  arrivalTime:clock+184000,returnTime:clock+244000,travelDurationMs:60000});
                ui.switchView('overview');
            }""")
            expect(loc('.live-timer[data-end]').first).to_have_text('00:03:04')
            expect(loc('#game-viewport')).to_contain_text('IN ESPLORAZIONE')
            ev("ui.switchView('movements')")
            expect(loc('.live-timer[data-end]').first).to_have_text('00:03:04')
            ev("ui.stopGameLoop();Date.now=realNow;u.fleetsInFlight=[];u.onlineAbsenceReport={seconds:484,covered:2,total:2,gained:{metal:10,crystal:20,deuterium:30}};ui.startOnlineGame(u);ui.stopGameLoop()")
            expect(loc('#modal-body')).to_contain_text('00:08:04')
            expect(loc('#modal-body')).to_contain_text('ultimo salvataggio registrato')
            assert not ev("Array.from(document.querySelectorAll('.toast')).some(t=>t.textContent==='undefined')")
            loc('#modal-close-btn').click()
            ev("""() => {
                ui.state.isMultiplayerMode=false;u.activePlanetId=u.planets[0].id;
                window.UniversumSiege.launchEnhancedFleet=(...args)=>{captured.push({mission:args[3],ransom:args[6].ransom});throw Error('intercettazione offline');};
                prepare();ui.renderCurrentView();
            }""")
            enter()
            loc('.btn-fleet-plus10[data-sid="lightFighter"]').click()
            assert read()==expected
            loc('#flt-ransom-c').fill('0')
            loc('#btn-launch-fleet').click()
            page.wait_for_function('captured.length===6')
            assert ev('captured[5].ransom')=={'metal':12500,'crystal':0,'deuterium':1800}
            attack()
            loc('#action-confirm-cancel').click()
            assert ev('captured.length')==6
            attack()
            loc('#action-confirm-accept').click()
            page.wait_for_function('captured.length===7')
            assert not errors,errors
            print(width,'R01, F03, F04, F05, A04, A03 (selector consistent) PASS',flush=True)
            ctx.close()
        browser.close()
    srv.shutdown()
