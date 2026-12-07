#!/usr/bin/env python3
"""Actual Chromium, app layout and application renderer; all traffic is loopback."""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
screenshots = os.environ.get("MBATCH_SCREENSHOTS")


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def render(page, satellite, angle):
    return page.evaluate("""({satellite,angle}) => {
      const UI=UniversumUI, p=UI.getActivePlanet();
      UI.stopPlanetCanvas();
      p.moon = satellite==='moon' ? {name:'Luna'} : null;
      p.bacinoSpaziale = satellite==='dock' ? {status:'active'} : null;
      // The first synchronous draw advances the existing clock by 0.02.
      UI.state.planetAnimAngle = angle - 0.02;
      UI.startPlanetCanvas(p);
      const c=document.querySelector('#overview-planet-canvas'), ctx=c.getContext('2d');
      const pixels=ctx.getImageData(0,0,c.width,c.height).data;
      const extent={minX:c.width,maxX:-1,minY:c.height,maxY:-1};
      for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
        if(pixels[(y*c.width+x)*4+3]<2)continue;
        extent.minX=Math.min(extent.minX,x);extent.maxX=Math.max(extent.maxX,x);
        extent.minY=Math.min(extent.minY,y);extent.maxY=Math.max(extent.maxY,y);
      }
      const y=c.height/2 + Math.sign(angle)*(satellite==='dock'?20:18), x=c.width/2;
      return {extent,w:c.width,h:c.height,px:Array.from(ctx.getImageData(x-4,y-4,9,9).data),pending:__pending()};
    }""", {"satellite":satellite,"angle":angle})


def main():
    make_handler = functools.partial(QuietHandler, directory=root)
    with ThreadingHTTPServer(("127.0.0.1",0), make_handler) as server:
        server.daemon_threads = True
        threading.Thread(target=server.serve_forever,daemon=True).start()
        address = f"http://127.0.0.1:{server.server_port}"
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, executable_path=os.environ.get("CHROME_BIN","/usr/bin/chromium"),
                args=["--no-sandbox","--disable-dev-shm-usage"])
            for width in (320,375,430,1440):
                page=browser.new_page(viewport={"width":width,"height":920},service_workers="block")
                page.route("**/*",lambda req: req.continue_() if req.request.url.startswith(address+"/") else req.abort())
                page.goto(address+"/app.html?release=mbatch-local",wait_until="domcontentloaded")
                page.evaluate("""async () => {
                  const ui=UniversumUI;
                  const uni=await UniversumDB.create({name:'Collaudo visuale',speed:1,galaxies:1,
                    systemsPerGalaxy:100,botMode:'peaceful',turboEnabled:true});
                  Object.assign(uni.planets[0],{maxTemp:-35,minTemp:-75,fieldsMax:300,name:'Pianeta degli anelli'});
                  ui.startGame(uni);
                  clearInterval(ui.state.gameLoopTimer);
                  ui.stopPlanetCanvas();
                  let next=1;const jobs=new Map();
                  window.requestAnimationFrame=cb=>{const id=next++;jobs.set(id,cb);return id;};
                  window.cancelAnimationFrame=id=>jobs.delete(id);
                  window.__pending=()=>jobs.size;
                  Object.defineProperty(window,'IntersectionObserver',{value:undefined});
                }""")
                canvas = page.locator("#overview-planet-canvas")
                dimensions=page.evaluate("""() => {
                  const c=document.querySelector('#overview-planet-canvas'), r=c.getBoundingClientRect();
                  const content=c.nextElementSibling.getBoundingClientRect();
                  return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,
                    bodyWidth:document.documentElement.scrollWidth,
                    overlap:r.left<content.right&&r.right>content.left&&r.top<content.bottom&&r.bottom>content.top};
                }""")
                assert not dimensions["overlap"] and dimensions["x"]>=0 and dimensions["right"]<=width+0.5, (width, dimensions)
                assert dimensions["bodyWidth"]==width,(width,dimensions)
                ring=render(page,"none",0.0)
                assert ring["extent"]["minX"]>=3 and ring["extent"]["maxX"]<=ring["w"]-4,ring
                assert ring["extent"]["maxX"]-ring["extent"]["minX"]>162, ring
                assert abs(dimensions["w"]/dimensions["h"]-ring["w"]/ring["h"])<0.015,dimensions
                for sat, ratio, y in (("moon",1.8,18),("dock",1.2,20)):
                    for sign in (-1,1):
                        angle=sign*3.141592653589793/(2*ratio)
                        # Samples for no-satellite comparison must use identical coordinates.
                        blank=page.evaluate("""({angle,y}) => {
                          const ui=UniversumUI, p=ui.getActivePlanet();
                          p.moon=null;p.bacinoSpaziale=null;ui.state.planetAnimAngle=angle-0.02;
                          ui.startPlanetCanvas(p);
                          const c=document.querySelector('#overview-planet-canvas');
                          return Array.from(c.getContext('2d').getImageData(c.width/2-4,c.height/2+y-4,9,9).data);
                        }""",{"angle":angle,"y":sign*y})
                        result=render(page,sat,angle)
                        assert result["pending"]==1,result
                        assert (result["px"]!=blank)==(sign==1),(width,sat,sign)
                        if screenshots and width in (375,1440):
                            Path(screenshots).mkdir(parents=True,exist_ok=True)
                            canvas.screenshot(path=str(Path(screenshots)/f"{width}-{sat}-{'davanti' if sign==1 else 'dietro'}.png"),
                                timeout=3000)
                page.evaluate("""()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
                  document.dispatchEvent(new Event('visibilitychange'));}""")
                assert page.evaluate("__pending()")==0
                page.evaluate("""()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});
                  document.dispatchEvent(new Event('visibilitychange')); document.dispatchEvent(new Event('visibilitychange'));}""")
                assert page.evaluate("__pending()")==1
                page.evaluate("UniversumUI.switchView('buildings')")
                assert page.evaluate("__pending()")==0
                print(f"M04/M05 {width}px: anelli interi {ring['extent']}, proporzioni, Luna/Bacino fronte-retro, RAF 1/0/1/0")
                if width in (375,1440):
                    result=page.evaluate("""() => {
                      const ui=UniversumUI, u=ui.state.currentUniverse,p=ui.getActivePlanet();
                      p.buildings.fusionReactor=12;p.buildings.deuteriumSynth=0;p.resources.deuterium=10000;
                      u.turboUntil=Date.now()+60000;ui.renderCurrentView();
                      const format=new Intl.NumberFormat('it-IT',{maximumFractionDigits:2});
                      const measure=()=>{
                        const prod=UniversumEngine.getPlanetProduction(p,u);
                        return [document.querySelector('#fusion-current-fuel')?.textContent,
                          document.querySelector('#fusion-current-nominal')?.textContent ?? document.querySelector('#fusion-current-fuel')?.parentElement.textContent.match(/[(]([0-9.,]+) D.h nominali[)]/ )?.[1],
                          format.format(prod.fusionFuelPerHour),format.format(prod.fusionNominalFuelPerHour)];
                      };
                      const turbo=measure();
                      p.resources.deuterium=0;u.turboUntil=0;ui.updateTopBarNumbers();
                      return {turbo,withoutFuel:measure()};
                    }""")
                    for label,values in result.items():
                        assert values[:2]==values[2:],(width,label,values)
                    assert result["withoutFuel"][0]=="0" and result["withoutFuel"][1]!="0",result
                    assert result["turbo"][1]!=result["withoutFuel"][1],result
                    print(f"M02 {width}px: turbo e serbatoio vuoto, nominale/effettivo = motore {result}")
                page.close()
            browser.close()
        server.shutdown()


if __name__=="__main__":
    main()
