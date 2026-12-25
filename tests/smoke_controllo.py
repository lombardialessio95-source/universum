#!/usr/bin/env python3
"""Isolated UI and IndexedDB through app.html; blocks all non-loopback requests."""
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
            ctx=browser.new_context(has_touch=width==360,viewport={'width':width,'height':820},service_workers='block')
            ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            page=ctx.new_page()
            errors=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            page.goto(origin+'/app.html?release=control-test')
            page.set_default_timeout(5500)
            ev=page.evaluate
            uid=ev("""async () => {
                const u=await __UniversumDBStore.create({name:'Test',speed:1});
                const p=u.planets[0];
                p.coords={g:1,s:1,p:5};
                p.fleet.smallCargo=1;
                p.buildings.solarPlant=12;
                p.buildings.crystalMine=1;
                const c=structuredClone(p);
                c.id='second'; c.coords.p=7; u.planets.push(c);
                u.messages=[{title:'Online',timestamp:1700000000000,body:'OK'},
                    {title:'Offline',time:1700000000000,body:'OK'}, {title:'Altro',body:'OK'}];
                await __UniversumDBStore.save(u);
                return u.id;
            }""")
            page.reload()
            page.locator(f'.universe-card[data-id="{uid}"] [data-action=play]').click()
            page.wait_for_selector('#work-orders')
            ev("""() => {
                window.ui=UniversumUI;window.st=ui.state;window.u=st.currentUniverse;window.p=ui.getActivePlanet();
                u.messages[0].timestamp=1700000000000;
                p.buildQueue=[{id:'crystalMine',targetLevel:2,endTime:Date.now()+500}];
                ui.renderCurrentView();
                window.canvas=document.querySelector('#overview-planet-canvas');
            }""")
            state="""() => [document.querySelector('.overview-production-value.text-crystal').textContent,
                  document.body.innerText.match(/Campi: [^\\n]+/)[0],p.buildings.crystalMine,
                  document.body.innerText.split(new Date(1700000000000).toLocaleString('it-IT')).length-1]"""
            before=ev(state)
            page.wait_for_function('p.buildings.crystalMine===2')
            after=ev(state)
            print(width,before,after,flush=True)
            assert ev("canvas===document.querySelector('#overview-planet-canvas')")
            ev("ui.switchView('fleet')")
            loc=page.locator
            loc('#flt-target-p').fill('7')
            btn=loc('#btn-fleet-all')
            if width==360: btn.tap()
            else: btn.click()
            print(ev("[st.fleetTarget,st.fleetMission,st.fleetSelection.smallCargo,document.querySelector('#flt-mission-select').value]"),errors,flush=True)
            assert before[0]!=after[0] and before[1]!=after[1] and after[3]==2
            assert ev("st.fleetSelection.smallCargo===1 && st.fleetTarget.p===7 && st.fleetMission===''")
            expect(loc('#btn-launch-fleet')).to_be_disabled()
            loc('#flt-mission-select + .uni-select-wrap .uni-select-trigger').evaluate('el => el.scrollIntoView({block:"center"})')
            page.wait_for_timeout(250)
            loc('#flt-mission-select + .uni-select-wrap .uni-select-trigger').click()
            loc('.uni-select-menu.open').get_by_text('Trasporta Risorse',exact=True).click()
            loc('#flt-cargo-m').fill('20')
            loc('#flt-target-s').fill('2')
            loc('#flt-target-s').press('Tab')
            assert ev("st.fleetMission==='transport' && st.fleetSelection.smallCargo===1 && st.fleetCargo.metal===20")
            expect(loc('#flt-mission-select')).to_have_value('transport')
            assert ' / 0 ' not in loc('#flt-cargo-status').inner_text()
            ev("""() => {
                u.planets[1].occupation={occupierUid:'other'};
                st.fleetTarget.s=1;st.fleetMission='attack';ui.renderCurrentView();
            }""")
            expect(loc('#flt-mission-select')).to_have_value('attack')
            ev("p.defenses.antiBallisticMissile=9;p.buildings.missileSilo=0;ui.switchView('defense')")
            expect(page.get_by_text('Le scorte oltre',exact=False)).to_be_visible()
            assert ev("p.defenses.antiBallisticMissile===9")
            ev("""() => {
                ui.stopGameLoop();
                window.fbAuth={currentUser:{uid:'test'}};
                window.steps=[];
                const query={
                    collection(x){steps.push(x);return this},doc(x){steps.push(x);return this},
                    where(...args){steps.push(args);return this},orderBy(...args){steps.push(args);return this},
                    limit(n){steps.push(n);return this},
                    onSnapshot(opts,cb){window.pushDiary=cb;return ()=>window.stopped=true}
                };
                __UniversumMPModules.getDB=()=>query;
                window.UniversumMP={listenDiary:UniversumMP.listenDiary};
                u.messages=[];
                u.researchQueue={id:'computerTech',endTime:Date.now()-1,targetLevel:1};
                u.onlineAbsenceReport={covered:0,total:2,seconds:1490};
                ui.startOnlineGame(u);
                ui.stopGameLoop();
                window.canvas=document.querySelector('#overview-planet-canvas');
                window.emit=(count,metadata={})=>pushDiary({metadata,docs:Array.from({length:Math.min(count,6)},(_,i)=>({
                    data:()=>({title:'Evento '+(count-i),body:'<test>',timestamp:1700000000000+count-i})
                }))});
            }""")
            assert ev("steps.slice(-3)") == [['recipientUid','==','test'],['timestamp','desc'],6]
            assert 'In aggiornamento' in loc('#work-orders').text_content()
            assert 'Produzione non ricostruibile' in loc('body').text_content()
            ev('emit(2);emit(8,{fromCache:true});emit(7,{hasPendingWrites:true})')
            assert ev("u.messages.length===2")
            ev('emit(8);emit(8)')
            assert ev("canvas===document.querySelector('#overview-planet-canvas')")
            assert ev("u.messages.map(m=>m.title)") == ['Evento '+str(i) for i in range(8,2,-1)]
            assert loc('#overview-diary > div').count()==6 and not loc('#overview-diary test').count()
            ev("u.activePlanetId='second';ui.renderCurrentView();emit(1)")
            assert loc('#overview-diary > div').count()==1
            ev("fbAuth.currentUser.uid='changed';emit(3);ui.cleanupMultiplayerListeners();fbAuth.currentUser.uid='test';emit(5)")
            assert ev("stopped && u.messages.length===1")
            assert not errors,errors
            print('PASS',width)
            ctx.close()
        browser.close()
