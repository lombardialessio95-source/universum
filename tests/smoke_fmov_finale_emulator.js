'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
const {uni,planet} = require('./helpers/game');

const host = process.env.FIRESTORE_EMULATOR_HOST || '';
const auth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.match(host,/^127\.0\.0\.1:[1-9]\d*$/);
if (auth) assert.match(auth,/^127\.0\.0\.1:[1-9]\d*$/);
const projectId = 'demo-universum-fmov-finale';
const db = getFirestore(initializeApp({projectId}));
const root = path.resolve(__dirname,'..');
const roomId = 'finale';
const room = db.doc('online_universes/'+roomId);
const key = c=>[c.g,c.s,c.p].join('_');
const home = {g:1,s:1,p:2};
const colony = {g:1,s:1,p:3};
const enemy = {g:1,s:1,p:4};
const server = http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.html')?'text/html':'text/plain');
  fs.createReadStream(file).pipe(res);
});

async function client(context,label,signup) {
  const page=await context.newPage();
  await page.route(/^(http|https):/,route=>new URL(route.request().url()).hostname==='127.0.0.1' ? route.continue() : route.abort());
  await page.goto('http://127.0.0.1:'+server.address().port+'/app.html?release='+require('../release-manifest.json').version);
  for (const file of ['app',...(auth ? ['auth'] : []),'firestore']) {
    await page.addScriptTag({path:path.join(process.env.FIREBASE_SDK_DIR,'firebase-'+file+'-compat.js')});
  }
  const uid=await page.evaluate(async ({label,signup,host,auth,projectId,roomId})=>{
    const app=firebase.initializeApp({apiKey:'demo',projectId},'finale');
    const db=app.firestore();
    db.settings({experimentalForceLongPolling:true});
    const port=Number(host.split(':')[1]);
    if (auth) {
      const session=app.auth();
      session.useEmulator('http://'+auth,{disableWarnings:true});
      await session.setPersistence(firebase.auth.Auth.Persistence.NONE);
      const email=label+'@example.invalid', password='Test-emulator-only-99';
      const result=signup ? await session.createUserWithEmailAndPassword(email,password)
        : await session.signInWithEmailAndPassword(email,password);
      if (!await result.user.getIdToken()) throw Error('Token Auth Emulator assente');
      db.useEmulator('127.0.0.1',port);
      window.fbAuth=session;
    } else {
      db.useEmulator('127.0.0.1',port,{mockUserToken:{sub:label}});
      window.fbAuth={currentUser:{uid:label,displayName:label}};
    }
    window.fbDB=db;
    window.mp=window.__UniversumMPModules;
    window.activate=async ()=>{
      window.u=await mp.joinOnlineUniverse(roomId);
      UniversumUI.state.currentUniverse=u;
      UniversumUI.state.isMultiplayerMode=true;
    };
    window.resolveFlight=async id=>{
      const doc=await db.doc('online_universes/'+roomId+'/fleets/'+id).get({source:'server'});
      const original=mp.getLiveFleetDocs;
      mp.getLiveFleetDocs=()=>[doc];
      try { await mp.resolveArrivedOnlineFleets(roomId,1000); }
      finally { mp.getLiveFleetDocs=original; }
    };
    return fbAuth.currentUser.uid;
  },{label,signup,host,auth,projectId,roomId});
  return {page,uid};
}

async function due(time) {
  const ms=Math.max(0,time-Date.now()+300);
  assert(ms<120000,'Scenario non rappresentativo per il collaudo a orologio naturale');
  await new Promise(resolve=>setTimeout(resolve,ms));
}
const read=async ref=>(await ref.get()).data();
const fleet=id=>room.collection('fleets').doc(id);
const world=c=>room.collection('planets').doc(key(c));

(async()=>{
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
    args:['--no-sandbox','--single-process','--no-zygote']});
  try {
    const context=await browser.newContext({serviceWorkers:'block'});
    const a=await client(context,'pilot',true), b=await client(context,'pilot',false), rival=await client(context,'rival',true);
    assert.equal(a.uid,b.uid); assert.notEqual(a.uid,rival.uid);
    const u=uni(2), [origin,dest]=u.planets;
    const gal={id:'g1',name:'Vega',coords:home,orbitingFleet:{largeCargo:1,mothership:1},
      mothershipHangars:[{id:'m-orbita',fighters:20}],resources:{metal:1000,crystal:1000,deuterium:1e8}};
    const stamp=Date.now();
    origin.coords=home;dest.coords=colony;
    origin.fleet={hephaestusForge:1,mothership:2,smallCargo:3,lightFighter:12};
    origin.mothershipHangars=[{id:'m-forgia',fighters:33},{id:'m-incursione',fighters:50}];
    const other=planet('Rival');
    Object.assign(other,{coords:enemy,ownerUid:rival.uid,ownerName:'rival',lastUpdated:stamp,isNpc:false});
    for (const p of u.planets) Object.assign(p,{ownerUid:a.uid,ownerName:'pilot',lastUpdated:stamp,isNpc:false});
    await room.set({name:'Finale',ownerUid:a.uid,founderUid:a.uid,speed:1000,galaxies:3,systemsPerGalaxy:100,playerCount:2});
    const gkey=a.uid+'~'+gal.id, gref=room.collection('galattiche').doc(gkey);
    await Promise.all([
      world(home).set(origin),world(colony).set(dest),world(enemy).set(other),
      gref.set({ownerUid:a.uid,coordKey:key(home),version:1,destroyed:false,state:gal}),
      room.collection('players').doc(a.uid).set({uid:a.uid,nickname:'pilot',serviceRevision:0,serviceCheckpoint:stamp,
        researchModelVersion:1,checkpointPlanets:[key(home),key(colony)],researches:u.researches,
        specialistFlights:[],specialistBuilt:{hephaestusForge:1}}),
      room.collection('players').doc(rival.uid).set({uid:rival.uid,nickname:'rival',serviceRevision:0}),
      db.doc('users/'+a.uid).set({serverIds:[roomId],serverCount:1})
    ]);
    await a.page.evaluate(()=>activate());
    const fromGal=await a.page.evaluate(async ({home,colony})=>{
      const ships={largeCargo:1,mothership:1};
      const q=UniversumGalaxy.getGalatticaFlightStats(u,ships,home,colony,'transport',100);
      if (!q.ordinary) throw Error('Preventivo Galattica assente');
      const f=await mp.launchGalattica(u,'g1',colony,'transport',ships,{metal:70},
        {fuelPercent:100,expectedFlightStats:{...q,holdDurationSec:0,holdFuelCost:0}});
      return {id:f.id,fee:q.fuelCost,sec:q.durationSec};
    },{home,colony});
    const fref=fleet(fromGal.id), outbound=await read(fref);
    assert.equal(outbound.arrivalTime-outbound.departureTime,fromGal.sec*1000);
    const debited=(await read(gref)).state;
    assert.equal(debited.resources.deuterium,gal.resources.deuterium-fromGal.fee);
    assert.equal(debited.orbitingFleet.mothership,0);
    assert.deepEqual(debited.mothershipHangars,[]);

    const schiera=await a.page.evaluate(({home,colony})=>mp.launchOnlineFleet(u,
      u.planets.findIndex(p=>p.coords.p===home.p),colony,'deploy',{hephaestusForge:1,mothership:1},{},
      {fuelPercent:100,carrierIds:['m-forgia']}),{home,colony});
    const inc=await a.page.evaluate(({home,enemy})=>mp.launchOnlineFleet(u,
      u.planets.findIndex(p=>p.coords.p===home.p),enemy,'incursion',{mothership:1},{},{carrierIds:['m-incursione']}),{home,enemy});
    const embargo=await a.page.evaluate(({home,enemy})=>mp.launchOnlineFleet(u,
      u.planets.findIndex(p=>p.coords.p===home.p),enemy,'embargo',{smallCargo:1},{deuterium:500},{fuelPercent:100}),{home,enemy});
    const incFlight=await read(fleet(inc.id));
    assert.deepEqual(incFlight.carrierHangars,[{id:'m-incursione',fighters:50}]);
    const eFlight=await read(fleet(embargo.id));
    assert.equal(eFlight.cargo.deuterium,500);
    await a.page.evaluate(async id=>{
      await mp.recallOnlineFleet(u,id);
      await mp.acknowledgeSettledDeparture(u,fbAuth.currentUser.uid);
    },embargo.id);
    assert.equal((await read(fleet(embargo.id))).status,'returning');
    console.log('PASS I01B partenza e richiamo embargo; I01C partenza e manifesto incursione');

    async function resolve(id,arrive,back) {
      await due(arrive);
      await Promise.all([a,b].map(c=>c.page.evaluate(id=>resolveFlight(id),id)));
      if (back) {
        const incoming=await read(fleet(id));
        assert.equal(incoming.status,'returning');
        await due(incoming.returnTime);
        await Promise.all([a,b].map(c=>c.page.evaluate(id=>resolveFlight(id),id)));
      }
      assert.equal((await read(fleet(id))).status,'completed');
    }
    const sFlight=await read(fleet(schiera.id));
    await resolve(schiera.id,sFlight.arrivalTime,false);
    await resolve(fromGal.id,outbound.arrivalTime,true);
    await b.page.evaluate(async ()=>{await activate();await mp.syncPlayerState(u,{force:true});});
    const settled=(await read(gref)).state;
    assert.equal(settled.orbitingFleet.mothership,1);
    assert.equal(settled.resources.metal,gal.resources.metal-70);
    assert.deepEqual(settled.mothershipHangars,[{id:'m-orbita',fighters:20}]);
    const planetStock=await read(world(colony));
    assert.equal(planetStock.resources.metal,dest.resources.metal+70);
    assert.equal(planetStock.fleet.hephaestusForge,1);
    assert.deepEqual(planetStock.mothershipHangars,[{id:'m-forgia',fighters:33}]);
    assert.equal(planetStock.inbox,undefined);
    console.log('PASS C3-I03 Trasporto Galattica e I02/H-SYNC Schiera: clock naturale, due risolutori, rejoin');
    console.log('Ambiente Firestore Emulator; identità '+(auth ? 'Firebase Auth Emulator' : 'mockUserToken'));
  } finally {await browser.close();server.close();await db.terminate();}
})().catch(err=>{console.error(err);process.exitCode=1;server.close();});
