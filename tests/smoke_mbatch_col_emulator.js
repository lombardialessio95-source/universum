'use strict';
// B-COL-01: due sessioni Chromium con Firebase Auth e Web SDK reale, solo su emulatori.
// Avvio: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
// FIREBASE_SDK_DIR=/path/to/firebase CHROME_BIN=/path/to/chromium node tests/smoke_mbatch_col_emulator.js
const assert=require('node:assert/strict');
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const host=process.env.FIRESTORE_EMULATOR_HOST||'', authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST||'';
assert.match(host,/^127\.0\.0\.1:[1-9]\d*$/);
assert.match(authHost,/^127\.0\.0\.1:[1-9]\d*$/);
const projectId=process.env.MBATCH_PROJECT_ID||'demo-universum-mbatch';
assert.match(projectId,/^demo-[a-z][a-z0-9-]+$/);
const sdkDir=process.env.FIREBASE_SDK_DIR;
assert.ok(sdkDir,'FIREBASE_SDK_DIR richiesto');
const {chromium}=require('playwright');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const {uni}=require('./helpers/game');
const db=getFirestore(initializeApp({projectId}));
const root=path.resolve(__dirname,'..');
const roomId='mbatchcol-'+randomUUID().slice(0,8),room=db.doc('online_universes/'+roomId);
const key=c=>[c.g,c.s,c.p].join('_');
const home={g:1,s:1,p:2};
const solo={g:1,s:2,p:3},escort={g:1,s:2,p:4},occupied={g:1,s:2,p:5};
const stock={metal:200000,crystal:200000,deuterium:200000};
const cargo={metal:37,crystal:19,deuterium:13},emptyCargo={metal:0,crystal:0,deuterium:0};
const colonyCargo={metal:1037,crystal:1019,deuterium:513};
const manifest={id:'mbatch-col-hangar',fighters:20};
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
const email='pilot-'+roomId+'@example.invalid',password='Only-Emulator-'+roomId;
async function client(context,label,signup){
  const page=await context.newPage();
  const appErrors=[];
  page.on('console',msg=>{if(msg.text().includes('[MP] Errore (risoluzione flotta)')){appErrors.push(msg.text());console.error(label,msg.text());}});
  await page.route(/^(http|https):/,route=>new URL(route.request().url()).hostname==='127.0.0.1' ? route.continue() : route.abort());
  await page.goto('http://127.0.0.1:'+server.address().port+'/app.html?release='+require('../release-manifest.json').version);
  for(const name of ['app','auth','firestore'])await page.addScriptTag({path:path.join(sdkDir,'firebase-'+name+'-compat.js')});
  const uid=await page.evaluate(async ({email,password,signup,host,authHost,projectId,roomId})=>{
    const f=firebase.initializeApp({apiKey:'demo',projectId},'mbatchcol');
    const auth=f.auth();
    auth.useEmulator('http://'+authHost,{disableWarnings:true});
    await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
    const login=signup?await auth.createUserWithEmailAndPassword(email,password):await auth.signInWithEmailAndPassword(email,password);
    if(!await login.user.getIdToken())throw Error('Token Auth Emulator assente');
    const db=f.firestore();
    db.settings({experimentalForceLongPolling:true});
    db.useEmulator('127.0.0.1',Number(host.split(':')[1]));
    window.fbDB=db;window.fbAuth=auth;window.mp=window.__UniversumMPModules;
    window.activate=async ()=>{
      window.u=await mp.joinOnlineUniverse(roomId);
      UniversumUI.state.currentUniverse=u;
      UniversumUI.state.isMultiplayerMode=true;
      window.listenStop=mp.listenOwnFleets(u,items=>{window.roster=items.map(f=>f.id);});
      window.radarStop=mp.listenIncomingFleets(u,()=>{});
    };
    return login.user.uid;
  },{email,password,signup,host,authHost,projectId,roomId});
  return {page,uid,label,appErrors};
}
const planet=c=>room.collection('planets').doc(key(c));
const fleet=id=>room.collection('fleets').doc(id);
const read=async r=>(await r.get()).data();
const resolve=({page})=>page.evaluate(()=>mp.resolveArrivedOnlineFleets(u.id,u.speed));
async function roster({page},pattern,present=true){await page.waitForFunction(({pattern,present})=>Array.isArray(window.roster)&&window.roster.includes(pattern)===present,{pattern,present});}
function flight(id,target,ships,uid,{pastReturn=false,manifest=[],bacino=false}={}){
  const now=Date.now(),arrival=now-20_000,returnTime=now+(pastReturn?-10_000:3_600_000);
  return {id,status:'outbound',phase:'IN VIAGGIO',resolved:false,mission:'colonize',attackerUid:uid,attackerName:'Pilot',defenderUid:null,
    originPlanetId:'A',originCoords:home,originKey:key(home),targetCoords:target,targetKey:key(target),
    departureTime:arrival-(returnTime-arrival),arrivalTime:arrival,returnTime,ships,fleet:ships,cargo,
    ...(bacino?{birthBacinoAt:123}:{}),carrierHangars:manifest,schemaVersion:6};
}
const messages=async ()=> (await room.collection('messages').get()).docs.map(s=>s.data());
async function main(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--no-zygote']});
  try{
    const context=await browser.newContext({serviceWorkers:'block'});
    const a=await client(context,'A',true),b=await client(context,'B',false);
    assert.equal(a.uid,b.uid);
    const stamp=Date.now()-3;
    const u=uni(1),p=u.planets[0];u.researches.astrophysics=3;
    Object.assign(p,{coords:home,ownerUid:a.uid,ownerName:'Pilot',isNpc:false,lastUpdated:stamp,
      resources:stock,buildings:{},fleet:{},defenses:{},serviceRevision:0,mothershipHangars:[],
      bacinoSpaziale:{status:'active',startedAt:123,invictusActive:0,crepuscolo:{status:'travelling'}}});
    const rival=structuredClone(p);
    Object.assign(rival,{id:'occupied-rival',coords:occupied,ownerUid:'rival-fixture',ownerName:'Rival',bacinoSpaziale:null});
    await room.set({name:'Colonizzazione M-BATCH',ownerUid:a.uid,founderUid:a.uid,speed:1,galaxies:3,systemsPerGalaxy:100,playerCount:1});
    await Promise.all([planet(home).set(p),planet(occupied).set(rival),room.collection('players').doc(a.uid).set({
      uid:a.uid,nickname:'Pilot',serviceRevision:0,joinedAt:stamp,at05ProfileCreatedAt:Timestamp.fromMillis(stamp),
      serviceCheckpoint:stamp,researchModelVersion:1,checkpointPlanets:[key(home)],researches:u.researches,specialistFlights:[]
    }), db.doc('users/'+a.uid).set({serverIds:[roomId],serverCount:1})]);
    await Promise.all([a.page.evaluate(()=>activate()),b.page.evaluate(()=>activate())]);
    for (const {page} of [a,b])await page.waitForFunction(()=>mp.getLiveFleetDocs(u.id)!==null);

    const one=flight('solo',solo,{colonyShip:1},a.uid);
    await fleet(one.id).set(one);
    await Promise.all([roster(a,one.id),roster(b,one.id)]);
    await Promise.all([resolve(a),resolve(b)]);
    await Promise.all([roster(a,one.id,false),roster(b,one.id,false)]);
    const terminal=await read(fleet(one.id));
    assert.equal(terminal.status,'completed');assert.equal(terminal.resolved,true);
    assert.equal(terminal.ships.colonyShip,0);assert.equal(terminal.fleet.colonyShip,0);
    assert.deepEqual(terminal.cargo,emptyCargo);assert.deepEqual(terminal.carrierHangars,[]);
    const first=await read(planet(solo));
    assert.equal(first.ownerUid,a.uid);assert.deepEqual(first.resources,colonyCargo);
    assert.equal((await messages()).filter(m=>m.title==='Nuova Colonia Fondata [1:2:3]').length,1);
    console.log('PASS SDK/Auth/Rules: due client risolvono la Colonizzatrice sola, flotta terminale e invisibile su entrambi, una colonia e un rapporto');

    const convoy=flight('escort',escort,{colonyShip:2,mothership:1,invictus:1,crepuscolo:1},a.uid,
      {pastReturn:true,manifest:[manifest],bacino:true});
    await fleet(convoy.id).set(convoy);
    await Promise.all([roster(a,convoy.id),roster(b,convoy.id)]);
    await resolve(a);
    await Promise.all([roster(a,convoy.id,false),roster(b,convoy.id,false)]);
    const returned=await read(fleet(convoy.id));
    assert.equal(returned.status,'completed');assert.equal(returned.returnTime,convoy.returnTime);
    assert.equal(returned.ships.colonyShip,1);assert.deepEqual(returned.carrierHangars,[manifest]);
    assert.deepEqual(returned.cargo,emptyCargo);
    assert.deepEqual((await read(planet(escort))).resources,colonyCargo);
    let boxes=(await read(planet(home))).inbox;
    assert.deepEqual(boxes.fleet,{colonyShip:1,mothership:1});
    assert.deepEqual(boxes.hangarReturns[convoy.id],[manifest]);
    assert.deepEqual(boxes.dockReturns[convoy.id].ships,{invictus:1,crepuscolo:1});
    assert.equal(boxes.dockReturns[convoy.id].birthBacinoAt,123);
    assert.equal(boxes.resources,undefined);
    console.log('PASS SDK/Auth/Rules: assenza su due fasi, ETA originale, carico una volta, scorta e ricevute hangar/Bacino integre');

    const fail=flight('occupied',occupied,{colonyShip:1},a.uid,{pastReturn:true});
    await fleet(fail.id).set(fail);
    await Promise.all([roster(a,fail.id),roster(b,fail.id)]);
    await resolve(a);
    await Promise.all([roster(a,fail.id,false),roster(b,fail.id,false)]);
    assert.equal((await read(fleet(fail.id))).status,'completed');
    assert.deepEqual(await read(planet(occupied)),rival);
    const saveAfter=await read(planet(home));
    assert.equal(saveAfter.inbox.fleet.colonyShip,2);
    assert.deepEqual(saveAfter.inbox.resources,cargo);
    const reportsAfter=await messages();
    await Promise.all([a.page.close(),b.page.close()]);
    const reloaded=await client(context,'R',false);
    await reloaded.page.evaluate(()=>activate());
    await reloaded.page.waitForFunction(()=>mp.getLiveFleetDocs(u.id)!==null);
    for(const f of [one,convoy,fail])await roster(reloaded,f.id,false);
    await resolve(reloaded);
    assert.deepEqual(await read(planet(home)),saveAfter);
    assert.deepEqual(await read(planet(solo)),first);
    assert.deepEqual(await messages(),reportsAfter);
    assert.deepEqual([...a.appErrors,...b.appErrors,...reloaded.appErrors],[]);
    console.log('PASS SDK/Auth/Rules: slot occupato preservato, rientro di nave e carico; nuovo accesso e replay senza duplicazione');
  }finally{await browser.close();await db.terminate();}
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
