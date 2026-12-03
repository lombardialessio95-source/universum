/** F-ECON: oracle matematico e integrazione locale, senza Firebase/Emulator. */
'use strict';
const path=require('node:path');
const {E,D,win,sb,uni,plain,assert,now,setTime}=require(path.join(process.env.UNIVERSUM_ROOT||path.resolve(__dirname,'..'),'tests/helpers/game'));
const {webcrypto}=require('node:crypto'); sb.crypto=webcrypto;
const I=win.__UniversumEngineModules, MP=win.UniversumMP, UI=win.UniversumUI;
const T=1800000000000; setTime(T);
const counts={};let group='';
function eq(a,b,label){assert.equal(a,b,label);counts[group]=(counts[group]||0)+1;}
function deep(a,b,label){assert.deepEqual(plain(a),plain(b),label);counts[group]=(counts[group]||0)+1;}
function near(a,b,label){assert(Math.abs(a-b)<1e-6,`${label}: ${a} != ${b}`);counts[group]=(counts[group]||0)+1;}
const floor=Math.floor,clamp=x=>Math.max(0,Math.min(1,x)),pow=l=>1.1**l;
const deut=(l,t)=>floor(10*l*pow(l)*Math.max(0,1.44-.004*t));
const solar=l=>floor(20*l*pow(l));
const sat=t=>Math.max(0,floor((t+140)/6));
const baseProd=(l,k)=>floor(k*l*pow(l));
const demand=(m,c,d)=>Math.ceil(10*m*pow(m))+Math.ceil(10*c*pow(c))+Math.ceil(20*d*pow(d));
const secs=(m,c,lv,na,speed,early=1)=>Math.max(1,floor((m+c)/(2500*early*(1+lv)*2**na*speed)*3600));
const fixture=(speed=1)=>{const u=uni(1);u.speed=speed;u.researches={computerTech:12,combustionDrive:6,impulseDrive:6,energyTech:10,plasmaTech:3,hyperspaceTech:8,hyperspaceDrive:8};const p=u.planets[0];p.maxTemp=30;p.buildings={roboticsFactory:12,shipyard:12,researchLab:15,naniteFactory:0,metalStorage:10,crystalStorage:10,deuteriumTank:10,metalMine:0,crystalMine:0,deuteriumSynth:0,solarPlant:0};p.resources={metal:1e6,crystal:1e6,deuterium:1e6};return {u,p};};
if(process.argv.includes('--red-probe')){
 const {u,p}=fixture();p.buildings.roboticsFactory=0;p.buildings.shipyard=0;
 const probes=[['deuterio',D.getBaseHourlyProduction('deuteriumSynth',10,30),deut(10,30)],['efficienza',I.getMineEfficiency(1,100),.01],['solare',D.getBuildingEnergyDelta('solarPlant',10,100),solar(10)],['satelliti',E.getPlanetProduction({...p,maxTemp:-95,fleet:{solarSatellite:1}},u).energyProduced,sat(-95)],['edifici',E.getBuildingBuildTime(u,p,'metalMine',1),secs(60,15,0,0,1,3.5)],['unita',E.getSingleUnitTime(u,p,'lightFighter'),secs(D.SHIPS.lightFighter.cost.metal,D.SHIPS.lightFighter.cost.crystal,0,0,1)]];
 for(const [name,actual,expected] of probes)console.log(JSON.stringify({name,actual,expected,match:actual===expected}));
 process.exit(probes.every(([,a,b])=>a===b)?0:1);
}
group='base-formule';
for(let l=0;l<=50;l++)for(const t of [-160,-140,-95,-90,-81,-80,-79,-60,-5,0,30,55,99,100,310,360,400]){
 eq(D.getBaseHourlyProduction('deuteriumSynth',l,t),deut(l,t),`D L${l}, T${t}`);
 eq(D.getBuildingEnergyDelta('solarPlant',l,t),solar(l),`solare L${l}, T${t}`);
 eq(D.getBuildingEnergyDelta('deuteriumSynth',l,t),-Math.ceil(20*l*pow(l))||0,'fabbisogno D invariato');
}
for(const need of [0,1,10,100,10000])for(const made of [-1,0,1,2,10,30,100,10000,20000])eq(I.getMineEfficiency(made,need),need===0?1:clamp(made/need),'fattore energetico');
for(const t of [-200,-140,-139,-135,-134,-95,-81,-80,-79,-60,0,30,100])for(const n of [0,1,3,1000]){
 const {u,p}=fixture();p.maxTemp=t;p.fleet.solarSatellite=n;
 eq(E.getPlanetProduction(p,u).energyProduced,n*sat(t),'satellite per unità, floor prima di moltiplicare');
}
group='produzione-parita';
for(const speed of [1,5,10])for(const t of [-95,-80,0,30,99])for(const l of [0,1,10,30])for(const supply of [0,1,10,50])for(const plasma of [0,7]){
 const {u,p}=fixture(speed);u.researches.plasmaTech=plasma;p.maxTemp=t;
 Object.assign(p.buildings,{metalMine:l,crystalMine:l,deuteriumSynth:l,solarPlant:supply,metalStorage:25,crystalStorage:25,deuteriumTank:25});
 p.fleet.solarSatellite=supply===1?2:0;
 p.resources={metal:0,crystal:0,deuterium:0};
 const energy=solar(supply)+(supply===1?2*sat(t):0), need=demand(l,l,l), eff=need?clamp(energy/need):1;
 const expected={metalPerHour:floor(30*speed+baseProd(l,30)*(1+plasma*.01)*eff*speed),crystalPerHour:floor(15*speed+baseProd(l,20)*(1+plasma*.0066)*eff*speed),deuteriumPerHour:floor(deut(l,t)*(1+plasma*.0033)*speed*eff+1e-7)};
 const rate=E.getPlanetProduction(p,u);eq(rate.energyProduced,energy,'energia');eq(rate.energyConsumed,need,'consumo');near(rate.efficiency,eff,'efficienza');
 for(const [k,v] of Object.entries(expected))eq(rate[k],v,k);
 const source=plain(u), closed=plain(u);closed.lastSeen=T-3600000;
 E.tick(u,3600);E.processOfflineProgress(closed,T);
 const doc={...source.planets[0],lastUpdated:T-3600000};
 const live=MP.calculateLiveResources(doc,speed,{now:T,researches:source.researches});
 for(const k of ['metal','crystal','deuterium']){near(u.planets[0].resources[k],expected[k+'PerHour'],`tick ${k}`);near(closed.planets[0].resources[k],u.planets[0].resources[k],`assenza ${k}`);eq(live.resources[k],floor(u.planets[0].resources[k]),`online ${k}`);eq(doc.resources[k],0,'documento origine non addebitato');}
}
group='tempi-edifici';
for(const speed of [1,5,10])for(const turbo of [false,true])for(const r of [0,4,12])for(const n of [0,3]){
 const {u,p}=fixture(speed);u.turboUntil=turbo?T+1000:0;p.buildings.roboticsFactory=r;p.buildings.naniteFactory=n;
 p.moon={buildings:{lunarBase:4}};
 for(const id of Object.keys(D.BUILDINGS))for(let l=1;l<=12;l++){
  const c=D.getBuildingCost(id,l);const early=id==='naniteFactory'?1:Math.max(1,4-l/2);
  eq(E.getBuildingBuildTime(u,p,id,l,false,T),secs(c.metal,c.crystal,r,n,speed*(turbo?2:1),early),`tempo ${id} L${l}`);
 }
 for(const id of Object.keys(D.MOON_BUILDINGS))for(let l=1;l<=7;l++){
  const c=D.getBuildingCost(id,l,true);eq(E.getBuildingBuildTime(u,p,id,l,true,T),secs(c.metal,c.crystal,4,0,speed*(turbo?2:1)),`luna ${id} L${l}`);
 }
}
group='tempi-unita';
for(const speed of [1,5,10])for(const turbo of [false,true])for(const y of [0,6,12])for(const n of [0,3,20])for(const secret of [0,1,3,5]){
 const {u,p}=fixture(speed);p.buildings.shipyard=y;p.buildings.naniteFactory=n;p.moon={buildings:{secretShipyard:secret}};u.turboUntil=turbo?T+1000:0;
 for(const [def,dict] of [[false,D.SHIPS],[true,D.DEFENSES]])for(const [id,item] of Object.entries(dict)){
  const extra=id!=='raider'&&item.specialConstruction==='bacino'?(item.attack+item.shield)*.5+(item.complexity||1)*500:0;
  const raw=(item.cost.metal+item.cost.crystal+extra)/(2500*(1+y)*2**n*speed*(turbo?2:1))*3600;
  eq(E.getSingleUnitTime(u,p,id,def),Math.max(1,floor(raw*(def?1:1-Math.min(.6,secret*.2)))),id+' tempo unitario');
  const c=E.getUnitCostAdjusted(p,id,def),mult=!def&&secret>0?1.2:1;
  for(const k of ['metal','crystal','deuterium'])eq(c[k],floor(item.cost[k]*mult),'costo invariato '+id);
 }
}
group='code-e-salvataggi';
for(const speed of [1,5,10])for(const online of [false,true]){
 const {u,p}=fixture(speed);if(online)u.serviceRevision=0;p.buildings.solarPlant=50;
 const start=plain(p.resources), cost=D.getBuildingCost('metalMine',1), quote=E.getBuildingBuildTime(u,p,'metalMine',1,false,T);
 const b=E.startBuilding(u,0,'metalMine',false,T);eq(b.durationSec,quote,'preventivo/ordine edificio');eq(p.buildQueue[0].endTime,T+quote*1000,'ETA edificio');
 for(const k of ['metal','crystal','deuterium'])eq(p.resources[k],start[k]-cost[k],'addebito edificio');
 const oldBuilding=plain(p.buildQueue[0]);
 for(const [id,def] of [['lightFighter',false],['rocketLauncher',true]]){
  const before=plain(p.resources), unit=D[def?'DEFENSES':'SHIPS'][id];const time=E.getSingleUnitTime(u,p,id,def);const r=E.buildUnits(u,0,id,4,def);const q=def?p.defenseQueue:p.shipyardQueue;eq(r.totalDurationSec,time*4,'preventivo/ordine lotto');eq(q[0].unitDurationSec,time,'tempo in coda');eq(q[0].nextUnitEndTime,T+time*1000,'ETA prima');eq(q[0].endTime,T+time*4000,'ETA fine');for(const k of ['metal','crystal','deuterium'])eq(p.resources[k],before[k]-unit.cost[k]*4,'addebito unità');
 }
 // Gli ordini già registrati non vengono ricalcolati dopo cambio velocità o naniti.
 const snapshot=plain(u), qcopy=plain([p.buildQueue,p.shipyardQueue,p.defenseQueue]);snapshot.speed=1000;snapshot.planets[0].buildings.naniteFactory=20;
 I.advanceQueuesAtTimestamp(snapshot,T);deep([snapshot.planets[0].buildQueue,snapshot.planets[0].shipyardQueue,snapshot.planets[0].defenseQueue],qcopy,'ETA e durata storici invariati');
 const end=Math.max(...qcopy.map(q=>q[0].endTime));I.advanceQueuesAtTimestamp(snapshot,end);
 eq(snapshot.planets[0].buildings.metalMine,1,'edificio completato');eq(snapshot.planets[0].fleet.lightFighter,4,'navi completate');eq(snapshot.planets[0].defenses.rocketLauncher,4,'difese completate');
 const after=plain(snapshot);I.advanceQueuesAtTimestamp(snapshot,end);deep(snapshot,after,'replay maturazione senza duplicazione');deep(p.buildQueue[0],oldBuilding,'stato origine non alterato dal reload');
}
// Lotto storico con durata volutamente non coincidente con la nuova formula.
{
 const {u,p}=fixture();p.shipyardQueue=[{id:'lightFighter',workId:'legacy-a',total:3,remaining:3,unitDurationSec:73,nextUnitEndTime:T+73000,endTime:T+219000}];
 p.defenseQueue=[{id:'rocketLauncher',workId:'legacy-d',total:2,remaining:2,unitDurationSec:53,nextUnitEndTime:T+53000,endTime:T+106000}];
 p.buildQueue=[{id:'solarPlant',workId:'legacy-b',targetLevel:1,startTime:T,endTime:T+99000,durationSec:99}];
 const saved=plain(u);I.advanceQueuesAtTimestamp(saved,T+52999);deep([saved.planets[0].shipyardQueue,saved.planets[0].defenseQueue,saved.planets[0].buildQueue],[p.shipyardQueue,p.defenseQueue,p.buildQueue],'durate registrate prima di F-ECON');
 I.advanceQueuesAtTimestamp(saved,T+106000);eq(saved.planets[0].fleet.lightFighter,1,'maturazione storica 1');eq(saved.planets[0].defenses.rocketLauncher,2,'difese storiche');eq(saved.planets[0].buildings.solarPlant,1,'edificio storico');eq(saved.planets[0].shipyardQueue[0].nextUnitEndTime,T+146000,'prossima ETA storica');
 I.advanceQueuesAtTimestamp(saved,T+219000);eq(saved.planets[0].fleet.lightFighter,3,'maturazione storica completa');
}
group='creative-e-ui';
{
 const {u,p}=fixture(5);p.buildings.metalMine=10;p.buildings.crystalMine=10;p.buildings.deuteriumSynth=10;
 UI.state.currentUniverse=u;UI.state.isMultiplayerMode=false;
 UI.getActivePlanet=()=>p;UI.getActivePlanetIndex=()=>0;
 UI.formatNum=v=>String(v);UI.formatDuration=v=>`DURATION_${v}`;UI.escapeHTML=v=>String(v);UI.svgIcon=UI.resIconTag=UI.artTag=()=>'';
 const viewport={innerHTML:'',querySelectorAll:()=>[]};
 UI.renderBuildings(viewport);eq(/• \+\d+\/h (Metallo|Cristallo|Deuterio)/.test(viewport.innerHTML),false,'UI non usa efficienza 100% a zero energia');
 eq(viewport.innerHTML.includes(`DURATION_${E.getBuildingBuildTime(u,p,'solarPlant',1)}`),true,'tempo edificio UI');
 UI.state.shipyardTab='ships';UI.renderShipyardAndDefense(viewport);eq(viewport.innerHTML.includes(`DURATION_${E.getSingleUnitTime(u,p,'lightFighter')}`),true,'tempo nave UI');
 UI.state.shipyardTab='defense';UI.renderShipyardAndDefense(viewport);eq(viewport.innerHTML.includes(`DURATION_${E.getSingleUnitTime(u,p,'rocketLauncher',true)}`),true,'tempo difesa UI');
 u.creativeMode=true;eq(E.getBuildingBuildTime(u,p,'metalMine',11),0,'creative edificio');eq(E.getSingleUnitTime(u,p,'lightFighter'),0,'creative nave');eq(E.getPlanetProduction(p,u).efficiency,1,'creative energia');
}
console.log('PASS F-ECON',JSON.stringify(counts),'totale',Object.values(counts).reduce((a,b)=>a+b,0));
