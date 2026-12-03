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
const projectId = 'demo-universum-f-spy';
const db = getFirestore(initializeApp({projectId}));
const root = path.resolve(__dirname,'..');
const roomId = 'spyfinale';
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
    Object.assign(origin,{coords:home,ownerUid:a.uid,ownerName:'pilot',lastUpdated:stamp,isNpc:false,
      fleet:{espionageProbe:20,smallCargo:2},mothershipHangars:[]});
    Object.assign(dest,{coords:colony,ownerUid:rival.uid,ownerName:'rival',lastUpdated:stamp,isNpc:false,
      fleet:{deathStar:1,solarSatellite:2},defenses:{rocketLauncher:3},debris:{metal:19,crystal:7},
      mothershipHangars:[]});
    const profile={uid:a.uid,nickname:'pilot',serviceRevision:0,joinedAt:100,at05ProfileCreatedAt:Timestamp.fromMillis(stamp),
      serviceCheckpoint:stamp,researchModelVersion:1,checkpointPlanets:[key(home)],
      researches:{...u.researches,espionageTech:8},specialistFlights:[]};
    const pRef=room.collection('players').doc(a.uid), homeRef=world(home), destRef=world(colony);
    await room.set({name:'Spionaggio',ownerUid:a.uid,founderUid:a.uid,speed:1000,galaxies:3,systemsPerGalaxy:100,playerCount:2});
    await Promise.all([homeRef.set(origin),destRef.set(dest),pRef.set(profile),
      room.collection('players').doc(rival.uid).set({uid:rival.uid,nickname:'rival',serviceRevision:0,researches:{espionageTech:8,weaponsTech:4}}),
      db.doc('users/'+a.uid).set({serverIds:[roomId],serverCount:1})]);
    const launch=async()=>{
      await a.page.evaluate(()=>activate());
      return a.page.evaluate(async target=>{
        const f=await mp.launchOnlineFleet(u,0,target,'spy',{espionageProbe:4},{},{fuelPercent:100});
        await mp.acknowledgeSettledDeparture(u,fbAuth.currentUser.uid);
        return f.id;
      },colony);
    };
    async function roll(page,id,draw) {
      await page.evaluate(async ({id,draw})=>{
        const old=Math.random;
        Math.random=()=>draw;
        try { await resolveFlight(id); } finally { Math.random=old; }
      },{id,draw});
    }
    const due=async id=>fleet(id).update({arrivalTime:Date.now()-1000,returnTime:Date.now()+20000});
    const id=await launch(), outbound=await read(fleet(id));
    assert.equal(outbound.spyTargetId,dest.id);
    assert.equal((await read(homeRef)).fleet.espionageProbe,16);
    await roll(a.page,id,0);
    assert.equal((await read(fleet(id))).status,'outbound');
    const left=outbound.arrivalTime-Date.now();
    assert(left<=30000,'Attesa naturale massima nella fixture isolata');
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,left)+200));
    await Promise.all([roll(a.page,id,0),roll(rival.page,id,0)]);
    const sunk=await read(fleet(id));
    assert.equal(sunk.status,'completed');
    assert.equal(sunk.resolved,true);assert.deepEqual(sunk.ships,{});
    const after=await read(destRef);
    assert.equal(after.lastSpyInterceptionId,id);
    assert.deepEqual(after.debris,{metal:19,crystal:1207});
    assert.deepEqual(after.resources,dest.resources);
    const msg=room.collection('messages');
    assert.equal((await msg.where('recipientUid','==',a.uid).get()).size,1);
    assert.equal((await msg.where('recipientUid','==',rival.uid).get()).size,1);
    await roll(b.page,id,0);
    assert.deepEqual((await read(destRef)).debris,after.debris);
    assert.equal((await msg.where('recipientUid','==',a.uid).get()).size,1);
    console.log('PASS partenza SDK/AT05 e identità del bersaglio; due account, un solo combattimento, detriti e rapporti indivisibili');


    const offlinePilot=await launch();
    await due(offlinePilot);
    await roll(rival.page,offlinePilot,0);
    assert.equal((await read(fleet(offlinePilot))).status,'completed');
    assert.equal((await read(destRef)).lastSpyInterceptionId,offlinePilot);
    assert.deepEqual((await read(destRef)).debris,{metal:19,crystal:2407});
    console.log('PASS il solo difensore risolve l’intercettazione senza il pilota');

    const beforeReplacement=(await read(destRef)).debris;
    const replaced=await launch();
    await destRef.update({id:'recreated'});
    await due(replaced);
    await roll(b.page,replaced,0);
    const returning=await read(fleet(replaced));
    assert.equal(returning.status,'returning');assert.equal(returning.ships.espionageProbe,4);
    assert.deepEqual((await read(destRef)).debris,beforeReplacement);
    await fleet(replaced).update({arrivalTime:Date.now()-1000,returnTime:Date.now()-1000});
    await roll(b.page,replaced,0);
    assert.equal((await read(homeRef)).inbox.fleet.espionageProbe,4);
    assert.equal((await read(fleet(replaced))).resolved,true);
    console.log('PASS colonia ricreata: nessun combattimento; restituzione singola delle sonde');

    const report=await msg.where('recipientUid','==',a.uid).limit(1).get();
    const privacy=await rival.page.evaluate(async ({roomId,reportId})=>{
      try { await fbDB.doc('online_universes/'+roomId+'/messages/'+reportId).get({source:'server'});return false; }
      catch (err) { return err.code==='permission-denied'; }
    },{roomId,reportId:report.docs[0].id});
    assert.equal(privacy,true);
    console.log('PASS Rules: rapporto dell’attaccante non leggibile dal difensore');
    console.log('Ambiente Firestore Emulator; identità '+(auth ? 'Firebase Auth Emulator' : 'mockUserToken'));
  } finally {await browser.close();server.close();await db.terminate();}
})().catch(err=>{console.error(err);process.exitCode=1;server.close();});
