'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
const {uni} = require('./helpers/game');

const host = process.env.FIRESTORE_EMULATOR_HOST || '';
assert.match(host,/^127\.0\.0\.1:[1-9]\d*$/,'Usare un emulatore Firestore su loopback');
const projectId = 'demo-universum-hsync';
const db = getFirestore(initializeApp({projectId}));
const root = path.resolve(__dirname,'..');
const server = http.createServer((req,res)=>{
  const file = path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.html')?'text/html':'text/plain');
  fs.createReadStream(file).pipe(res);
});
const forge = 'hephaestusForge', oracle = 'prometheusOracle';
const room = db.doc('online_universes/hsync');
const home = room.collection('planets').doc('1_1_2'), dest = room.collection('planets').doc('1_2_2');

async function connect(context,uid) {
  const page = await context.newPage();
  await page.route(/^https:/,route=>route.abort());
  await page.goto('http://127.0.0.1:'+server.address().port+'/app.html?release='+require('../release-manifest.json').version);
  for (const file of ['firebase-app-compat.js','firebase-firestore-compat.js'])
    await page.addScriptTag({path:path.join(process.env.FIREBASE_SDK_DIR,file)});
  await page.evaluate(({port,uid,projectId})=>{
    const db = firebase.initializeApp({projectId,apiKey:'demo'},'hsync').firestore();
    db.settings({experimentalForceLongPolling:true});
    db.useEmulator('127.0.0.1',port,{mockUserToken:{sub:uid}});
    window.fbDB = db;
    window.fbAuth = {currentUser:{uid,displayName:uid}};
    window.mp = window.__UniversumMPModules;
    window.activate = async () => {
      window.u = await mp.joinOnlineUniverse('hsync');
      window.UniversumUI.state.currentUniverse = u;
      window.UniversumUI.state.isMultiplayerMode = true;
    };
    window.resolveFleet = async id => {
      const snap = await db.doc('online_universes/hsync/fleets/'+id).get({source:'server'});
      const original = mp.getLiveFleetDocs;
      mp.getLiveFleetDocs = ()=>[snap];
      try { await mp.resolveArrivedOnlineFleets('hsync',1000); }
      finally { mp.getLiveFleetDocs = original; }
    };
  },{port:Number(host.split(':')[1]),uid,projectId});
  return page;
}

(async()=>{
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--single-process','--no-zygote']});
  try {
    const model = uni(2);
    Object.assign(model,{id:'hsync',speed:1000,emperor:'pilot',serviceRevision:0});
    Object.assign(model.researches,{computerTech:10,impulseDrive:4,hyperspaceDrive:6});
    const stamp = Date.now();
    for (const p of model.planets) Object.assign(p,{ownerUid:'pilot',ownerName:'pilot',isNpc:false,lastUpdated:stamp,maxTemp:30,fieldsMax:220});
    model.planets[0].fleet = {[forge]:1,[oracle]:1,mothership:1,lightFighter:12};
    model.planets[0].mothershipHangars = [{id:'m_loaded',fighters:33}];
    await room.set({name:'hsync',ownerUid:'pilot',founderUid:'pilot',speed:1000,galaxies:3,systemsPerGalaxy:100,playerCount:2});
    await Promise.all([
      home.set(model.planets[0]),dest.set(model.planets[1]),
      room.collection('players').doc('pilot').set({uid:'pilot',nickname:'pilot',serviceRevision:0,
        serviceCheckpoint:stamp,researchModelVersion:1,checkpointPlanets:[home.id,dest.id],
        researches:model.researches,specialistFlights:[],specialistBuilt:{[forge]:1,[oracle]:1}}),
      room.collection('players').doc('other').set({uid:'other',nickname:'other',serviceRevision:0}),
      db.doc('users/pilot').set({serverIds:['hsync'],serverCount:1})
    ]);
    const context = await browser.newContext({serviceWorkers:'block'});
    const first = await connect(context,'pilot'), second = await connect(context,'pilot'), outsider = await connect(context,'other');
    await first.evaluate(model=>{
      window.u = model;
      UniversumUI.state.currentUniverse = model;
      UniversumUI.state.isMultiplayerMode = true;
    },model);
    const denied = await outsider.evaluate(async ()=>{
      try {
        await fbDB.doc('online_universes/hsync/players/pilot').update({serviceRevision:100});
        return false;
      } catch (e) { return e.code==='permission-denied'; }
    });
    assert(denied);
    console.log('PASS Rules: secondo account non può modificare la revisione del pilota');

    async function launch(page,ships,mission,originId='A') {
      return page.evaluate(async ({ships,mission,originId})=>{
        const i = u.planets.findIndex(p=>p.id===originId), source = u.planets[i].coords;
        const target = u.planets.find(p=>p.id!==originId).coords, route = {origin:source,target};
        const d = UniversumGalaxy.calculateDistance(source,target);
        const quote = UniversumMissionsCore.getAdjustedFlightStats(u,ships,d,50,1,mission,'online',route);
        if (!quote.specialistTravel) throw Error('Preventivo specialista non applicato');
        const q = {durationSec:quote.durationSec,fuelCost:quote.fuelCost,capacity:quote.capacity,
          holdDurationSec:0,holdFuelCost:0};
        const departure = await mp.launchOnlineFleet(u,i,target,mission,ships,{},
          {fuelPercent:50,expectedFlightStats:q,carrierIds:ships.mothership ? ['m_loaded'] : null});
        return {id:departure.id,q};
      },{ships,mission,originId});
    }

    const firstStock = (await home.get()).data();
    const move = await launch(first,{[forge]:1,mothership:1},'deploy');
    const transport = await launch(first,{[oracle]:1},'transport');
    const lastStock = (await home.get()).data();
    assert.equal(lastStock.fleet.mothership,0);
    assert.deepEqual(lastStock.mothershipHangars,[]);
    assert.equal(lastStock.resources.deuterium,firstStock.resources.deuterium-move.q.fuelCost-transport.q.fuelCost);
    assert.equal(transport.q.capacity,0);
    for (const f of [move,transport]) {
      const ref = room.collection('fleets').doc(f.id);
      const data = (await ref.get()).data();
      assert.equal(data.arrivalTime-data.departureTime,f.q.durationSec*1000);
      assert.equal(data.returnTime-data.arrivalTime,f.q.durationSec*1000);
      await ref.update({arrivalTime:Date.now()-50,returnTime:Date.now()+10000});
      await Promise.all([first,second].map(p=>p.evaluate(id=>resolveFleet(id),f.id)));
    }
    const moved = (await dest.get()).data().inbox;
    assert.equal(moved.fleet.mothership,1);
    assert.equal(moved.serviceEvents['hs_return_'+move.id].hangarOp.id,move.id);
    assert.deepEqual(moved.hangarReturns[move.id],[{id:'m_loaded',fighters:33}]);
    const transRef = room.collection('fleets').doc(transport.id);
    assert.equal((await transRef.get()).data().status,'returning');
    await transRef.update({returnTime:Date.now()-1});
    await Promise.all([first,second].map(p=>p.evaluate(id=>resolveFleet(id),transport.id)));
    assert.equal((await transRef.get()).data().resolved,true);
    const fresh = await connect(context,'pilot');
    await fresh.evaluate(()=>activate());
    await fresh.evaluate(async ()=>{
      await mp.syncPlayerState(u,{force:true});
      await mp.syncPlayerState(u,{force:true});
    });
    const data = (await dest.get()).data();
    assert.equal(data.fleet.mothership,1);
    assert.equal(data.fleet[forge],1);
    assert.deepEqual(data.mothershipHangars,[{id:'m_loaded',fighters:33}]);
    assert.equal(data.inbox,undefined);
    assert.equal((await home.get()).data().fleet[oracle],1);
    console.log('PASS SDK: Schiera Forgia+Madre e Trasporto Oracolo a stiva zero, due risolutori concorrenti, nuovo client, doppio checkpoint');

    const returning = await launch(fresh,{[forge]:1,mothership:1},'transport','B');
    const returningRef = room.collection('fleets').doc(returning.id);
    await returningRef.update({arrivalTime:Date.now()-50,returnTime:Date.now()+10000});
    await fresh.evaluate(id=>resolveFleet(id),returning.id);
    assert.equal((await returningRef.get()).data().status,'returning');
    await returningRef.update({returnTime:Date.now()-10});
    // Perdiamo l'ACK dopo un vero commit Firestore e ripetiamo la risoluzione.
    const committed = await fresh.evaluate(async id=>{
      const original = fbDB.runTransaction;
      let observed = 0;
      fbDB.runTransaction = async (...args)=>{
        const result = await original.apply(fbDB,args);
        observed++;
        throw Object.assign(Error('ACK persa nel test'),{code:'unavailable'});
      };
      try { await resolveFleet(id); }
      finally { fbDB.runTransaction = original; }
      return observed;
    },returning.id);
    assert.equal(committed,1);
    assert.equal((await returningRef.get()).data().resolved,true);
    const returned = (await dest.get()).data().inbox;
    const eventKey = 'hs_return_'+returning.id;
    assert.equal(returned.serviceEvents[eventKey].hangarOp.id,returning.id);
    assert.deepEqual(returned.hangarReturns[returning.id],[{id:'m_loaded',fighters:33}]);
    await second.evaluate(id=>resolveFleet(id),returning.id);
    assert.deepEqual((await dest.get()).data().inbox,returned);
    await fresh.evaluate(async ()=>{await activate();await mp.syncPlayerState(u,{force:true});});
    const final = (await dest.get()).data();
    assert.equal(final.fleet[forge],1);
    assert.equal(final.fleet.mothership,1);
    assert.equal(final.inbox,undefined);
    assert.deepEqual(final.mothershipHangars,[{id:'m_loaded',fighters:33}]);
    console.log('PASS SDK: rientro misto con ACK persa dopo il commit, replay e riconnessione');
    console.log('Dimensione JSON della voce di cronologia (chiave inclusa):',
      Buffer.byteLength(JSON.stringify({[eventKey]:returned.serviceEvents[eventKey]})),'byte');
  } finally { await browser.close(); server.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;server.close();});
