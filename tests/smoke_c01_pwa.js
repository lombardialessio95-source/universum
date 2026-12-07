'use strict';
// C01: vero Service Worker, localhost + Auth/Firestore Emulator. Nessun servizio operativo.
const assert=require('node:assert/strict');
const fs=require('node:fs'), http=require('node:http'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {chromium}=require('playwright');
const {uni}=require('./helpers/game');
const project='demo-universum-mbatch', host=process.env.FIRESTORE_EMULATOR_HOST,authHost=process.env.FIREBASE_AUTH_EMULATOR_HOST;
assert.match(host||'',/^127\.0\.0\.1:[1-9]\d*$/);assert.match(authHost||'',/^127\.0\.0\.1:[1-9]\d*$/);
const candidate=path.resolve(__dirname,'..'), legacy=path.resolve(process.env.C01_LEGACY_TREE), next=path.resolve(process.env.C01_NEXT_TREE);
assert.notEqual(candidate,next);assert.notEqual(candidate,legacy);
const version=dir=>JSON.parse(fs.readFileSync(path.join(dir,'release-manifest.json'))).version;
const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
const db=getFirestore(initializeApp({projectId:project}));
const config=db.doc('online_control/release');
const uidSeed=randomUUID().slice(0,10), room=db.doc('online_universes/c01-pwa-'+uidSeed);
let board=legacy;
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const f=path.resolve(board,'.'+(url.pathname==='/'?'/index.html':url.pathname));
  if(!f.startsWith(board+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return res.writeHead(404).end();
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');
  fs.createReadStream(f).pipe(res);
});
const email='pwa-'+uidSeed+'@example.invalid',pw='synthetic-'+uidSeed+'-pw';
async function authDemo(page) {
  for(const name of ['app','auth','firestore'])await page.addScriptTag({path:path.join(process.env.FIREBASE_SDK_DIR,'firebase-'+name+'-compat.js')});
  return page.evaluate(async ({email,pw,project,host,authHost})=>{
    const f=firebase.initializeApp({apiKey:'demo',projectId:project},'only-local');
    const auth=f.auth();auth.useEmulator('http://'+authHost,{disableWarnings:true});
    await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
    let account;
    try{account=await auth.createUserWithEmailAndPassword(email,pw);}
    catch(e){if(e.code!=='auth/email-already-in-use')throw e;account=await auth.signInWithEmailAndPassword(email,pw);}
    const store=f.firestore();store.settings({experimentalForceLongPolling:true});
    store.useEmulator('127.0.0.1',Number(host.split(':')[1]));
    window.fbDB=store;window.fbAuth=auth;
    return account.user.uid;
  },{email,pw,project,host,authHost});
}
async function run(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--no-zygote','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  try {
    const ctx=await browser.newContext();
    await ctx.route(/^(http|https):/,route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    const page=await ctx.newPage();
    const boot=tree=>page.waitForURL('**/app.html?release='+version(tree),{timeout:40000});
    await page.goto(origin+'/');await boot(legacy);
    const save=await page.evaluate(async()=>{
      const u=await __UniversumDBStore.create({name:'C01 IDB',speed:1});
      u.planets[0].buildings.metalMine=7;await __UniversumDBStore.save(u);return u.id;
    });
    await config.set({open:true,protocol:1});board=candidate;
    await page.goto(origin+'/');await boot(candidate);
    const uid=await authDemo(page);
    const stamp=Date.now()-4000, u=uni(1),p=u.planets[0],key=[p.coords.g,p.coords.s,p.coords.p].join('_');
    Object.assign(p,{ownerUid:uid,ownerName:'Pilot',isNpc:false,lastUpdated:stamp,serviceRevision:0,mineProduction:{metalMine:0,crystalMine:100,deuteriumSynth:100}});
    const planet=room.collection('planets').doc(key);
    await room.set({name:'PWA C01',ownerUid:uid,founderUid:uid,speed:1,galaxies:3,systemsPerGalaxy:100,playerCount:1});
    await planet.set(p);
    await room.collection('players').doc(uid).set({uid,nickname:'Pilot',serviceRevision:0,joinedAt:stamp,lastSeen:stamp,serviceCheckpoint:stamp,researchModelVersion:1,checkpointPlanets:[key],researches:u.researches,specialistFlights:[]});
    await page.waitForFunction(()=>!!window.UniversumUpdater);
    await page.locator('#tab-mode-online').click();
    await page.evaluate(async roomId=>{
      UniversumUI.startOnlineGame(await UniversumMP.joinOnlineUniverse(roomId));
      if(!UniversumUI.state.isMultiplayerMode)throw Error('partita online non avviata');
    },room.id);
    console.log('PASS 1: installazione da release storica, IDB presente, partita C01 aperta');

    board=next;
    await config.set({open:false,protocol:2});
    await boot(next);
    await page.waitForFunction(()=>UniversumOnlineRelease?.protocol===2);
    assert.equal(await page.evaluate(()=>UniversumUI.state.isMultiplayerMode),false);
    assert.equal((await planet.get()).data().mineProduction.metalMine,0);
    assert.equal(await page.evaluate(async id=>(await __UniversumDBStore.load(id)).planets[0].buildings.metalMine,save),7);
    console.log('PASS 2: cambio protocollo mentre la partita è aperta, stop e cambio automatico di controller; IDB/planet preservati');
    await config.set({open:true,protocol:2});
    assert.equal(await authDemo(page),uid);
    assert.equal(await page.evaluate(async roomId=>(await UniversumMP.joinOnlineUniverse(roomId)).planets[0].mineProduction.metalMine,room.id),0);
    await ctx.setOffline(true);
    await page.goto(origin+'/');await boot(next);
    assert.equal(await page.evaluate(async id=>(await __UniversumDBStore.load(id)).planets[0].buildings.metalMine,save),7);
    console.log('PASS 3: nuovo ingresso sul salvataggio online, lancio offline da cache senza Firebase, IDB integro');
    console.log('RESULT 3/3 PWA Chromium');
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;}).finally(async()=>{server.close();await db.terminate();});
