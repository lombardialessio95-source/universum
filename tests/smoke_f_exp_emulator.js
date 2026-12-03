'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore,Timestamp} = require('firebase-admin/firestore');
const {uni} = require('./helpers/game');

const host = process.env.FIRESTORE_EMULATOR_HOST || '';
const auth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.match(host,/^127\.0\.0\.1:[1-9]\d*$/);
if (auth) assert.match(auth,/^127\.0\.0\.1:[1-9]\d*$/);
const projectId = 'demo-universum-f-exp';
const db = getFirestore(initializeApp({projectId}));
const root = path.resolve(__dirname,'..');
const roomId = 'expfinale';
const room = db.doc('online_universes/'+roomId);
const key = c=>[c.g,c.s,c.p].join('_');
const home = {g:1,s:1,p:2};
const colony = {g:1,s:1,p:3};
const server = http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.html')?'text/html':'text/plain');
  fs.createReadStream(file).pipe(res);
});

async function client(context,label,signup) {
  const page=await context.newPage();
  page.on('console',msg=>{if (msg.text().includes('[MP] Errore (risoluzione flotta)')) console.log(label,msg.text());});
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
    const stamp=Date.now()-2000;
    origin.coords=home;dest.coords=colony;
    origin.fleet={smallCargo:20,crepuscolo:0};
    dest.fleet={};
    for (const p of u.planets) Object.assign(p,{ownerUid:a.uid,ownerName:'pilot',lastUpdated:stamp,isNpc:false,
      bacinoSpaziale:{status:'active',startedAt:1700,invictusActive:0,invictusConstructions:[]}});
    const incarnation = Timestamp.fromMillis(stamp);
    const profile={uid:a.uid,nickname:'pilot',serviceRevision:0,joinedAt:100,at05ProfileCreatedAt:incarnation,
      serviceCheckpoint:stamp,researchModelVersion:1,checkpointPlanets:[key(home),key(colony)],
      researches:{...u.researches,expeditionTech:25},specialistFlights:[]};
    const pRef=room.collection('players').doc(a.uid), homeRef=world(home), destRef=world(colony);
    await room.set({name:'Esplorazioni',ownerUid:a.uid,founderUid:a.uid,speed:1000,galaxies:3,systemsPerGalaxy:100,playerCount:2});
    await Promise.all([homeRef.set(origin),destRef.set(dest),pRef.set(profile),
      room.collection('players').doc(rival.uid).set({uid:rival.uid,nickname:'rival',serviceRevision:0}),
      db.doc('users/'+a.uid).set({serverIds:[roomId],serverCount:1})]);
    await a.page.evaluate(()=>activate());
    const flight=await a.page.evaluate(async ()=>{
      const cargo={metal:50,crystal:0,deuterium:0};
      const index=u.planets.findIndex(p=>p.coords.p===2);
      const ships={smallCargo:10}, options={blackHole:true,exploreHours:3,fuelPercent:100};
      const distance=UniversumGalaxy.calculateDistance(u.planets[index].coords,{g:1,s:1,p:16});
      const quote=UniversumMissionsCore.getAdjustedFlightStats(u,ships,distance,100,3,'explore','online');
      const before=u.planets[index].resources.deuterium;
      const f=await mp.launchOnlineFleet(u,index,{g:1,s:1,p:16},'explore',ships,cargo,options);
      await mp.acknowledgeSettledDeparture(u,fbAuth.currentUser.uid);
      return {id:f.id,before,total:quote.fuelCost+quote.holdFuelCost+50000};
    });
    const outbound=await read(fleet(flight.id));
    assert.equal(outbound.rewardRulesVersion,2);
    assert.equal(outbound.expeditionPilotJoinedAt,100);
    assert(outbound.expeditionPilotAt.isEqual(incarnation));
    assert.equal(outbound.blackHole,true);
    assert.equal((await read(homeRef)).resources.deuterium,flight.before-flight.total);
    async function roll(page,id,draw) {
      await page.evaluate(async ({id,draw})=>{
        const old=Math.random;
        Math.random=()=>draw;
        try { await resolveFlight(id); } finally { Math.random=old; }
      },{id,draw});
    }
    await roll(a.page,flight.id,.01);
    assert.equal((await read(fleet(flight.id))).status,'outbound');
    console.log('PASS partenza SDK v2, fee 50.000 e supplemento esatti; nessun esito prima della fine');

    async function matured(id,ships,{bh=false,hours=1,cargo={metal:25,crystal:1,deuterium:1},...extra}={}) {
      const now=Date.now();
      await fleet(id).set({attackerUid:a.uid,defenderUid:null,attackerName:'pilot',schemaVersion:2,
        mission:'expedition',rewardRulesVersion:2,expeditionHours:hours,blackHole:bh,
        expeditionOriginPlanetId:'A',expeditionPilotAt:incarnation,expeditionPilotJoinedAt:100,
        ships,fleet:ships,cargo,carrierHangars:[],originKey:key(home),originCoords:home,
        targetKey:'1_1_16',targetCoords:{g:1,s:1,p:16},departureTime:now-120000,
        arrivalTime:now-1000,returnTime:now+20000,resolved:false,status:'outbound',phase:'IN VIAGGIO',...extra});
    }
    await matured('riparazione',{smallCargo:4});
    await Promise.all([roll(a.page,'riparazione',.58),roll(b.page,'riparazione',.58)]);
    assert.equal((await read(fleet('riparazione'))).ships.deathStar,1);
    assert.deepEqual((await read(homeRef)).inbox.resources,{metal:-250000,crystal:-125000});
    await roll(b.page,'riparazione',.01);
    assert.deepEqual((await read(homeRef)).inbox.resources,{metal:-250000,crystal:-125000});
    console.log('PASS riparazione Morte Nera: due SDK, un addebito e una nave');

    await matured('raro-A',{deathStar:4},{hours:24});
    await matured('raro-B',{deathStar:4},{hours:24});
    await Promise.all([roll(a.page,'raro-A',.001),roll(b.page,'raro-B',.001)]);
    // Le Rules possono osservare la revisione concorrente prima del retry SDK.
    for (const id of ['raro-A','raro-B'])
      if ((await read(fleet(id))).status==='outbound') await roll(a.page,id,.001);
    assert.equal((await read(fleet('raro-A'))).status,'returning');
    assert.equal((await read(fleet('raro-B'))).status,'returning');
    const docks=[(await read(homeRef)).bacinoSpaziale,(await read(destRef)).bacinoSpaziale];
    assert.equal(docks.filter(d=>d.crepuscolo?.projectKind==='wreck').length,1);
    assert.equal(docks[0].crepuscolo?.daysTotal || docks[1].crepuscolo?.daysTotal,30);
    console.log('PASS due ritrovamenti concorrenti: un solo progetto di 30 giorni');

    const dockIndex=docks[0].crepuscolo ? 0 : 1;
    const lossRef=dockIndex===0 ? homeRef : destRef;
    const dock=docks[dockIndex];
    const coords=dockIndex===0 ? home : colony;
    const lostStamp=90210;
    await lossRef.update({'bacinoSpaziale.crepuscolo':{status:'inMission',startedAt:lostStamp}});
    await matured('perdita',{crepuscolo:1},{bh:true,originPlanetId:dockIndex===0?'A':'B',originCoords:coords,originKey:key(coords),
      birthBacinoAt:dock.startedAt,expeditionCrepuscoloAt:lostStamp});
    await roll(a.page,'perdita',.12);
    const sunk=await read(fleet('perdita'));
    assert.equal(sunk.status,'completed');
    assert.deepEqual(sunk.ships,{});
    assert.deepEqual(sunk.cargo,{metal:0,crystal:0,deuterium:0});
    assert.equal((await read(lossRef)).bacinoSpaziale.crepuscolo,undefined);
    console.log('PASS Buco Nero: perdita definitiva, nessuna nave o carico fantasma');

    await matured('storico',{smallCargo:1},{bh:true,cargo:{metal:66000,crystal:1,deuterium:1}});
    await fleet('storico').update({rewardRulesVersion:0});
    await roll(a.page,'storico',.12);
    const legacy=await read(fleet('storico'));
    assert.equal(legacy.status,'returning');
    assert.deepEqual(legacy.ships,{smallCargo:1});
    assert.deepEqual(legacy.cargo,{metal:66000,crystal:1,deuterium:1});
    console.log('PASS storico outbound conserva le quantità già assegnate');
    await b.page.evaluate(async ()=>{await activate();await mp.syncPlayerState(u,{force:true});});
    assert.equal((await read(homeRef)).inbox,undefined);
    assert.equal((await read(homeRef)).resources.metal,origin.resources.metal-50-250000);
    console.log('PASS rejoin e checkpoint applicano il debito esattamente una volta');
    console.log('Ambiente Firestore Emulator; identità '+(auth ? 'Firebase Auth Emulator' : 'mockUserToken'));
  } finally {await browser.close();server.close();await db.terminate();}
})().catch(err=>{console.error(err);process.exitCode=1;server.close();});
