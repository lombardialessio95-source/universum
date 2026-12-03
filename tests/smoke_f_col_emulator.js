'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore,Timestamp} = require('firebase-admin/firestore');
const game = require('./helpers/game');
const {uni} = game;

const host = process.env.FIRESTORE_EMULATOR_HOST || '';
const auth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.match(host,/^127\.0\.0\.1:[1-9]\d*$/);
if (auth) assert.match(auth,/^127\.0\.0\.1:[1-9]\d*$/);
const projectId = 'demo-universum-f-col';
const db = getFirestore(initializeApp({projectId}));
const root = path.resolve(__dirname,'..');
const roomId = 'colfinale';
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
    for(const [i,p] of [origin,dest].entries()){
      Object.assign(p,{coords:i?colony:home,ownerUid:a.uid,ownerName:'pilot',lastUpdated:stamp,isNpc:false,
        resources:{metal:100000,crystal:100000,deuterium:50000},
        fleet:{mothership:1,smallCargo:i?2:3,solarSatellite:1},
        mothershipHangars:[{id:i?'mother_dest':'mother_origin',fighters:i?15:41}],
        moon:game.win.__UniversumGalaxyModules.makeMoon(i?'D':'O')});
      Object.assign(p.moon.buildings,{lunarBase:1,jumpGate:1,sensorPhalanx:1});
    }
    const pRef=room.collection('players').doc(a.uid), homeRef=world(home), destRef=world(colony);
    const profile={uid:a.uid,nickname:'pilot',serviceRevision:0,joinedAt:100,at05ProfileCreatedAt:Timestamp.fromMillis(stamp),
      serviceCheckpoint:stamp,researchModelVersion:1,checkpointPlanets:[key(home),key(colony)],
      researches:u.researches,specialistFlights:[]};
    await room.set({name:'Lune',ownerUid:a.uid,founderUid:a.uid,speed:5,galaxies:3,systemsPerGalaxy:100,playerCount:2});
    await Promise.all([homeRef.set(origin),destRef.set(dest),pRef.set(profile),
      room.collection('players').doc(rival.uid).set({uid:rival.uid,nickname:'rival',serviceRevision:0}),
      db.doc('users/'+a.uid).set({serverIds:[roomId],serverCount:1})]);
    await Promise.all([a.page.evaluate(()=>activate()),b.page.evaluate(()=>activate())]);
    const jump=page=>page.evaluate(async ()=>mp.jumpOnlineMoon(u,0,1));
    const results=await Promise.allSettled([jump(a.page),jump(b.page)]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1,JSON.stringify(results.map(r=>r.reason?.message)));
    const from=await read(homeRef),to=await read(destRef);
    assert.deepEqual(from.mothershipHangars,[]);
    assert.deepEqual(to.mothershipHangars,[{id:'mother_dest',fighters:15},{id:'mother_origin',fighters:41}]);
    assert.equal(from.fleet.solarSatellite,1);assert.equal(to.fleet.smallCargo,5);
    assert.equal(from.resources.deuterium,40000);assert.equal(to.resources.deuterium,50000);
    assert.equal(from.moon.jumpGateCooldownUntil,to.moon.jumpGateCooldownUntil);
    assert(from.moon.jumpGateCooldownUntil>Date.now()+710000);
    const reloaded=await b.page.evaluate(async ()=>{await activate();return u.planets.map(p=>p.mothershipHangars);});
    assert.equal(reloaded.flat().length,2);
    await assert.rejects(b.page.evaluate(()=>mp.jumpOnlineMoon(u,1,0)),/ricarica/);
    assert.equal((await read(destRef)).resources.deuterium,50000);
    console.log('PASS due sessioni SDK concorrenti: un salto, un addebito, due cooldown e manifesti integri al rientro');

    const eta=Date.now()+600000;
    const incoming={mission:'attack',attackerUid:rival.uid,attackerName:'Visible',defenderUid:a.uid,originCoords:{g:1,s:1,p:10},
      targetCoords:colony,arrivalTime:eta,returnTime:eta+300000,status:'outbound',resolved:false, ships:{lightFighter:12},cargo:{metal:123}};
    await Promise.all([fleet('visible').set(incoming),fleet('third-party').set({...incoming,defenderUid:'elsewhere',attackerName:'Hidden'}),
      fleet('transport').set({...incoming,mission:'transport',attackerName:'Hidden transport'})]);
    await b.page.evaluate(async ()=>{
      mp.listenOwnFleets(u,()=>{});
      mp.listenIncomingFleets(u,items=>{window.radarReady=items.length>0;});
    });
    await b.page.waitForFunction(()=>window.radarReady && mp.getLiveFleetDocs(u.id));
    await assert.rejects(b.page.evaluate(()=>mp.scanOnlinePhalanx(u,0,1,1.5)),/Coordinate/);
    assert.equal((await read(homeRef)).resources.deuterium,40000);
    await b.page.setViewportSize({width:390,height:844});
    const view=await b.page.evaluate(()=>{
      const ui=window.UniversumUI, viewport=document.createElement('section');
      viewport.id='moon-test';document.body.append(viewport);
      ui.renderMoon(viewport);
      const destStatus=viewport.querySelector('#jumpgate-dest-status');
      if(!destStatus?.textContent.includes('Ricarica')) throw Error('Stato del portale di destinazione assente');
      const form=viewport.querySelector('#moon-phalanx-form');
      form.querySelector('input').value='1';
      form.requestSubmit();
      return !!form;
    });
    assert(view);
    await b.page.waitForFunction(()=>document.querySelector('#moon-phalanx-result').textContent.includes('Visible'));
    const output=await b.page.locator('#moon-phalanx-result').textContent();
    assert(!output.includes('Hidden') && !output.includes('123'));
    assert.equal((await read(homeRef)).resources.deuterium,35000);
    const final=await b.page.evaluate(async ()=>{await activate();return u.planets[0].resources.deuterium;});
    assert.equal(final,35000);
    console.log('PASS Falange da UI: cache radar autorizzata, coordinate invalide gratuite, un solo addebito anche al rientro');
    console.log('Ambiente Firestore Emulator; identità '+(auth ? 'Firebase Auth Emulator' : 'mockUserToken'));
  } finally {await browser.close();server.close();await db.terminate();}
})().catch(err=>{console.error(err);process.exitCode=1;server.close();});
