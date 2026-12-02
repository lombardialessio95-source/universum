'use strict';
const {win,D,uni,plain,assert}=require('./helpers/game');
const G=win.__UniversumMPModules;
const P=(u,opt)=>G.computePlayerPoints(u,opt);
const rate=(catalog,id,n)=>Math.floor(Object.values(catalog[id].cost).reduce((a,b)=>a+b,0)*n/1000);
const u=uni(2), [a,b]=u.planets;
for(const p of u.planets){p.buildings={};p.fleet={};p.defenses={};}
u.researches={};
function eq(expected,label){assert.equal(P(u),expected,label)}
let tests=0;
for(const [id,sp] of Object.entries(D.SHIPS)) {
  for(const n of [1,2,7,50,1000]){
    const v=rate(D.SHIPS,id,n);a.fleet={[id]:n};b.fleet={};u.fleetsInFlight=[];eq(v,'resident '+id);tests++;
    const k=Math.floor(n/2);a.fleet={[id]:k};b.fleet={[id]:n-k};eq(v,'transfer '+id);tests++;
    b.fleet={};u.fleetsInFlight=[{id:'f',status:'outbound',fleet:{[id]:n-k},ships:{[id]:n-k}}];eq(v,'flight '+id);tests++;
    u.fleetsInFlight[0].status='returning';eq(v,'return '+id);tests++;
    u.fleetsInFlight=[];a.fleet={};eq(0,'removed '+id);tests++;
  }
}
for(const id of Object.keys(D.DEFENSES)){
  a.defenses={[id]:7};b.defenses={[id]:3};eq(rate(D.DEFENSES,id,10),'defense '+id);tests++;
  a.defenses={[id]:4};eq(rate(D.DEFENSES,id,7),'loss '+id);tests++;
  a.defenses={};b.defenses={};
}
// All valid inventories, one copy of each physical ship.
a.fleet={mothership:1,lightFighter:12};a.mothershipHangars=[{id:'m',fighters:0}];
let expected=rate(D.SHIPS,'mothership',1)+rate(D.SHIPS,'lightFighter',12);eq(expected,'mother free');
a.fleet.lightFighter=0;a.mothershipHangars[0].fighters=12;eq(expected,'mother embarked');
u.fleetsInFlight=[{id:'carrier',status:'outbound',fleet:{mothership:1},carrierHangars:a.mothershipHangars}];a.fleet={};a.mothershipHangars=[];eq(expected,'mother outbound');
u.fleetsInFlight.push(plain(u.fleetsInFlight[0]));eq(expected,'same flight id');
u.fleetsInFlight=[];u.galattiche=[{id:'gal',orbitingFleet:{mothership:1},mothershipHangars:[{id:'m',fighters:12}],defenses:{rocketLauncher:3}}];expected+=rate(D.DEFENSES,'rocketLauncher',3);eq(expected,'galattica');
u.galattiche=[];a.bacinoSpaziale={status:'active',invictusActive:2,crepuscolo:{status:'active'}};
expected=rate(D.SHIPS,'invictus',2)+rate(D.SHIPS,'crepuscolo',1);eq(expected,'dock');
a.bacinoSpaziale.invictusActive=1;a.bacinoSpaziale.crepuscolo.status='inMission';u.fleetsInFlight=[{id:'s',fleet:{invictus:1,crepuscolo:1}}];eq(expected,'dock flight');
u.fleetsInFlight=[];a.bacinoSpaziale.invictusActive=2;a.bacinoSpaziale.crepuscolo={status:'repairing',projectKind:'battle'};eq(expected,'battle repair');
a.bacinoSpaziale.crepuscolo={status:'stopped',projectKind:'battle'};eq(expected,'battle repair paused');
a.bacinoSpaziale.crepuscolo=null;u.crepuscoloLimbo={status:'travelling'};eq(expected,'limbo transit');u.crepuscoloLimbo.status='limbo';eq(expected,'limbo');
u.crepuscoloLimbo=null;a.bacinoSpaziale=null;u.supremes=[{id:'s',hangar:{escort:{lightFighter:3},reserve:{cruiser:2},invasion:{bomber:1}}}];eq(rate(D.SHIPS,'lightFighter',3)+rate(D.SHIPS,'cruiser',2)+rate(D.SHIPS,'bomber',1),'supreme internal');
u.supremes=[];a.buildings={metalMine:3};a.moon={buildings:{lunarBase:2}};u.researches={energyTech:4};eq(5*150+4*350,'building research rates');
a.buildQueue=[{id:'metalMine',level:4}];a.shipyardQueue=[{id:'lightFighter',remaining:100}];a.defenseQueue=[{id:'rocketLauncher',remaining:100}];eq(5*150+4*350,'unmatured queues');
const before=plain(u);P(u);assert.deepEqual(plain(u),before,'pure projection');
u.fleetsInFlight=[{id:'resolved',resolved:true,fleet:{smallCargo:100}},{id:'completed',status:'completed',fleet:{smallCargo:100}}];eq(5*150+4*350,'terminal excluded');
assert.equal(P({...u,fleetsInFlight:[{id:'foreign',attackerUid:'enemy',ships:{smallCargo:5}}]},{online:true,uid:'own'}),5*150+4*350);
console.log('PASS F-POINTS shared formula: '+tests+' catalog/transfer/loss cases + 17 inventory groups');
{
  const t=uni(1);t.planets[0].fleet={};t.planets[0].defenses={};
  const v=P(t);t.activeSieges=[{id:'siege',ships:{smallCargo:3}}];
  assert.equal(P(t),v+rate(D.SHIPS,'smallCargo',3),'offline siege inventory');
  assert.equal(P(t,{online:true}),v,'online siege is a fleet document');
}
{
  const {G:Galaxy,now,setTime}=require('./helpers/game');
  const t=uni(2), [home,dest]=t.planets;
  t.speed=5;t.researches.combustionDrive=6;t.researches.impulseDrive=4;t.researches.hyperspaceDrive=4;t.researches.computerTech=10;
  home.fleet={smallCargo:10,mothership:1,lightFighter:12};home.mothershipHangars=[{id:'mother',fighters:12}];home.fleet.lightFighter=0;
  const v=P(t), start=now();
  const f=Galaxy.launchFleet(t,0,dest.coords,'deploy',{smallCargo:5,mothership:1},{metal:0,crystal:0,deuterium:0},{carrierIds:['mother']});
  assert.equal(P(t),v,'actual offline dispatch');
  const restored=plain(t);setTime(f.arrivalTime+1);Galaxy.processFleetsAndBots(restored,now());
  assert.equal(P(restored),v,'actual offline deploy after save');
  assert.equal(restored.planets[1].fleet.mothership,1);assert.equal(restored.planets[1].mothershipHangars[0].fighters,12);
  Galaxy.processFleetsAndBots(restored,now());assert.equal(P(restored),v,'offline replay');setTime(start);
}
console.log('PASS offline siege and actual dispatch/deploy/save/replay');
{
  const {E,now}=require('./helpers/game');const t=uni(1),p=t.planets[0];
  p.fleet={};p.defenses={};t.researches.combustionDrive=6;const base=P(t);
  E.buildUnits(t,0,'lightFighter',4,false);E.buildUnits(t,0,'rocketLauncher',4,true);
  assert.equal(P(t),base,'paid, not yet built');
  const end=Math.max(p.shipyardQueue[0].endTime,p.defenseQueue[0].endTime);
  const saved=plain(t), advance=win.__UniversumEngineModules.advanceQueuesAtTimestamp;
  advance(saved,end);assert.equal(P(saved),base+4*4+4*2,'actually built');
  advance(saved,end);assert.equal(P(saved),base+4*4+4*2,'queue replay');
  const battle=win.UniversumGalaxy.resolveCombat({deathStar:1},{weaponsTech:100},{fleet:{},defenses:{rocketLauncher:4},tech:{},resources:{metal:0,crystal:0,deuterium:0},buildings:{}},{random:()=>0.9});
  const loss=Object.values(battle.repairedDefenses || {}).reduce((a,b)=>a+b,0);
  saved.planets[0].defenses=battle.repairedDefenses;
  assert.equal(P(saved),base+16+2*loss,'combat uses repaired survivors only');
}
{
  const t=uni(1),p=t.planets[0];p.fleet={solarSatellite:2};const original=P(t);t.planets.push({...plain(p),id:'copy',buildings:{},fleet:{solarSatellite:1}});p.fleet.solarSatellite=1;
  assert.equal(P(t),original,'fractional weight independent of planet partition');
  const ui=win.UniversumUI;ui.state.currentUniverse=t;ui.state.isMultiplayerMode=false;ui.formatNum=String;ui.escapeHTML=String;
  const viewport={innerHTML:'',querySelectorAll:()=>[]};
  ui.renderHighscoreAndQuests(viewport).then(()=>{assert(viewport.innerHTML.includes('Difese:'));assert(viewport.innerHTML.includes('>'+original+' pt<'));console.log('PASS offline ranking renders shared score');}).catch(e=>{console.error(e);process.exitCode=1;});
}
console.log('PASS construction, maturation, combat survivors, fractional weight');
