"""Isolated browser reproduction of NAV01/E01/COL01/CPU01. No external traffic."""
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright,expect
from PIL import Image,ImageChops,ImageStat
import os,io
root=Path(os.environ.get('TEST_ROOT',Path(__file__).resolve().parents[1]))
candidate=os.environ.get('EXPECT_FIXED','1')=='1'
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=root)) as srv:
    Thread(target=srv.serve_forever,daemon=True).start()
    origin=f'http://127.0.0.1:{srv.server_port}'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN','/usr/bin/chromium'),args=['--no-sandbox','--disable-gpu'])
        for width in (360,1280):
            ctx=browser.new_context(viewport={'width':width,'height':820},service_workers='block',has_touch=width==360)
            ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            page=ctx.new_page();page.set_default_timeout(6000)
            errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
            page.goto(origin+'/app.html?release=control-c07')
            page.evaluate("""async () => {
                const u=await __UniversumDBStore.create({name:'Fixtures',speed:10,botMode:'peaceful'});
                u.seed=42;const p=u.planets[0];Object.assign(p,{coords:{g:1,s:1,p:5},fieldsMax:220,maxTemp:28,minTemp:-12});
                p.resources={metal:1e9,crystal:1e9,deuterium:1e9};
                p.fleet={smallCargo:20,colonyShip:2,solarSatellite:0};
                Object.assign(u.researches,{combustionDrive:6,computerTech:10,astrophysics:1});
                for(let i=1;i<=4;i++){const c=structuredClone(p);c.id='test'+i;c.name='Colonia '+i;c.coords.p=5+i;c.maxTemp=-30;c.moon={name:'Luna'};u.planets.push(c);}
                const ui=UniversumUI;
                window.fbAuth={currentUser:{uid:'fixture'}};
                ui.pendingDeparture=()=>null;ui.persistUniverseState=async()=>{};
                window.requests=[];
                window.UniversumMP={getLeaderboard:()=>new Promise((resolve,reject)=>requests.push({resolve,reject}))};
                ui.startOnlineGame(u);ui.stopGameLoop();
                window.ui=ui;window.u=u;window.p=p;
            }""")
            loc=page.locator;ev=page.evaluate
            # NAV01 success and rejection race; new request wins even after returning to ranking.
            ev("ui.switchView('highscore')");expect(loc('#game-viewport')).to_contain_text('Calcolo classifica')
            ev("ui.switchView('overview');requests[0].resolve([{uid:'fixture',nickname:'OLD'}])")
            page.wait_for_timeout(300)
            if not candidate:
                expect(loc('#game-viewport')).to_contain_text('OLD')
                ev("ui.switchView('overview')")
            else:
                expect(loc('#overview-planet-canvas')).to_be_visible()
                assert loc('#game-viewport').get_by_text('OLD',exact=True).count()==0
                ev("ui.switchView('highscore');ui.switchView('overview');requests[1].reject(Error('Late error'))")
                page.wait_for_timeout(200);expect(loc('#overview-planet-canvas')).to_be_visible()
                ev("ui.switchView('highscore');ui.switchView('overview');ui.switchView('highscore');requests[3].resolve([{uid:'fixture',nickname:'NEW'}]);requests[2].resolve([{uid:'fixture',nickname:'STALE'}])")
                expect(loc('#game-viewport')).to_contain_text('NEW')
                assert not loc('#game-viewport').get_by_text('STALE',exact=True).count()
                ev("ui.switchView('highscore');requests[4].reject(Error('Current error'))")
                expect(loc('#game-viewport')).to_contain_text('Current error')
            print(width,'NAV01', 'PASS' if candidate else 'REPRODUCED',flush=True)
            # E01. Start a mine level whose next increase costs > one satellite's production.
            ev("""() => {
                p.buildings={metalMine:17,solarPlant:1};
                p.mineProduction={metalMine:100,crystalMine:100,deuteriumSynth:100};
                const prod=()=>UniversumEngine.getPlanetProduction(p,u).energyBalance;
                const d=UniversumData.getBuildingEnergyDelta;
                window.need=-(d('metalMine',18,p.maxTemp)-d('metalMine',17,p.maxTemp));
                while(prod()<need)p.fleet.solarSatellite++;
                p.fleet.solarSatellite--;ui.switchView('buildings');
            }""")
            button=loc('[data-bid="metalMine"]')
            expect(button).to_be_disabled()
            card=button.locator("xpath=ancestor::div[contains(@class,'glass-panel')][1]")
            expect(card.get_by_text('Energia insufficiente')).to_be_visible()
            ev("p.fleet.solarSatellite++;ui.refreshAffordabilityButtons()")
            expect(button).to_be_enabled()
            if candidate:
                expect(loc('[data-energy-warning="metalMine"]')).to_be_hidden()
                balance=ev("UniversumEngine.getPlanetProduction(p,u).energyBalance")
                expect(loc('#building-energy-balance')).to_have_text('+'+ev(f'ui.formatNum({balance})'))
                # At 50% consumption, test between half and nominal requirement.
                ev("""() => {p.mineProduction.metalMine=50;const prod=()=>UniversumEngine.getPlanetProduction(p,u).energyBalance;
                    p.fleet.solarSatellite=0;while(prod()<need/2)p.fleet.solarSatellite++;
                    ui.renderCurrentView();ui.refreshAffordabilityButtons();}""")
                assert ev("UniversumEngine.getPlanetProduction(p,u).energyBalance<need")
                expect(button).to_be_enabled();expect(loc('[data-energy-warning="metalMine"]')).to_be_hidden()
                # Actually queue via the real motor, never a real game.
                button.click();expect(loc('#game-viewport')).to_contain_text('EDIFICI PLANETARI')
                assert ev("p.buildQueue.length===1 && p.buildQueue[0].id==='metalMine'"),ev('p.buildQueue')
            else:expect(card.get_by_text('Energia insufficiente')).to_be_visible()
            print(width,'E01','PASS' if candidate else 'REPRODUCED',flush=True)
            if candidate:
                # UI COL01: existing four colony records, moons nested, no departure at A1/A7, allowed at A9.
                ev("""() => {const st=ui.state;st.fleetTarget={g:1,s:1,p:12};st.fleetMission='colonize';st.fleetSelection={colonyShip:1};st.fleetCargo={metal:0,crystal:0,deuterium:0};
                    // Limit UI should not need a real target query or online account.
                    ui.switchView('fleet');}""")
                for level in (1,7):
                    ev(f'u.researches.astrophysics={level};ui.renderCurrentView()')
                    expect(loc('#btn-launch-fleet')).to_be_disabled()
                    expect(loc('#game-viewport')).to_contain_text('Astrofisica Lv.9')
                ev('u.researches.astrophysics=9;ui.renderCurrentView()')
                assert not loc('#game-viewport').get_by_text('Limite colonie:',exact=False).count()
                expect(loc('#btn-launch-fleet')).to_be_enabled()
                print(width,'COL01 UI PASS',flush=True)
                # Same canvas drawing and phase; compare whole visual with original
                # filter applied/removed using exact same frozen content.
                for multiplayer in (True,False):
                    ev(f"ui.state.isMultiplayerMode={str(multiplayer).lower()};u.activePlanetId=p.id;ui.switchView('overview')")
                    page.wait_for_timeout(400)
                    ev("ui.stopPlanetCanvas()")
                    a=Image.open(io.BytesIO(page.screenshot())).convert('RGB')
                    ev("document.querySelector('.overview-panel-group').classList.remove('overview-panel-group')")
                    b=Image.open(io.BytesIO(page.screenshot())).convert('RGB')
                    delta=ImageChops.difference(a,b)
                    mean=sum(ImageStat.Stat(delta).mean)/3
                    diff_pixels=sum(px!=(0,0,0) for px in delta.getdata())
                    print(width,'CPU01 screenshot',multiplayer,'mean channel difference',round(mean,4),'changed',diff_pixels, '/',a.width*a.height,flush=True)
                    assert mean<1.0,mean
                    ev("ui.switchView('overview')")
                    page.wait_for_timeout(500)
                    # Sample and hide in the same browser task. A visible frame can run between two CDP calls.
                    start=ev("""() => {
                        const angle=ui.state.planetAnimAngle;
                        Object.defineProperty(document,'hidden',{configurable:true,value:true});
                        document.dispatchEvent(new Event('visibilitychange'));
                        return angle;
                    }""")
                    page.wait_for_timeout(1100)
                    assert ev('ui.state.planetAnimAngle')==start
                    assert ev('ui.state.planetAnimId===null')
                    ev("Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));document.dispatchEvent(new Event('visibilitychange'))")
                    page.wait_for_timeout(1100)
                    assert .25<ev('ui.state.planetAnimAngle')-start<.75
                    ev("u.activePlanetId=u.planets[1].id;ui.refreshPlanetSelector();ui.renderCurrentView()")
                    expect(loc('#game-viewport h2').first).to_contain_text('Colonia 1')
                    start=ev('ui.state.planetAnimAngle');page.wait_for_timeout(1100)
                    assert .25<ev('ui.state.planetAnimAngle')-start<.75
                    ev("ui.switchView('movements');ui.switchView('overview')")
                    start=ev('ui.state.planetAnimAngle');page.wait_for_timeout(1100)
                    assert .25<ev('ui.state.planetAnimAngle')-start<.75
                print(width,'CPU01 lifecycle and image PASS',flush=True)
            assert not errors,errors
            ctx.close()
        browser.close()
    srv.shutdown()
