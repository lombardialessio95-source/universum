'use strict';
// Recupero AT05 dopo concorrenza. Letture canoniche emulate qui;
// il banco SDK della consegna esercita la collisione con Rules reali.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../modules/online/fleet-control.js'),'utf8');
const uid='pilota';
async function attempt(change=()=>{},accepted=false) {
  const prior={id:'demo',serviceRevision:7};
  const key='universum:ordinary-departure:v1:'+JSON.stringify([uid,prior.id]);
  const birth={seconds:4,nanoseconds:5};
  const journal={accountUid:uid,universeId:prior.id,operationId:'local',originKey:'1_1_2',
    expectedRevision:7,status:'pending',protocol:2,armed:true,profileJoinedAt:3,profileIncarnation:'4:5'};
  const evidence={uid,universeId:prior.id,operationId:'local',revision:8,joinedAt:3,profileCreatedAt:birth,
    fleet:null,operationReceipt:null,receipt:{operationId:'other',originKey:'1_1_4',status:'committed',expectedRevision:7,
      terminalRevision:8,profileJoinedAt:3,profileCreatedAt:birth,acknowledged:true}};
  change(evidence,journal);
  const items=new Map([[key,JSON.stringify(journal)]]);
  const fresh={id:'demo',serviceRevision:evidence.revision};
  const ui={state:{currentUniverse:prior,isMultiplayerMode:true},installRecoveredOnlineGame(u){this.state.currentUniverse=u;}};
  const G={getAuth:()=>({currentUser:{uid}}),async joinOnlineUniverse(id,code,options){
    assert.equal(id,prior.id);assert.equal(options.serverOnly,true);assert.equal(options.operationId,journal.operationId);
    return fresh;
  },ordinaryRecoveryEvidence:()=>evidence};
  const window={__UniversumMPVariables:{},__UniversumMPModules:G,UniversumUI:ui,localStorage:{
    getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v),removeItem:k=>items.delete(k)
  }};
  vm.runInNewContext(source,{window});
  if(accepted){
    const value=await G.verifyOrdinaryDeparture(prior);
    assert.equal(value.status,'cancelled');assert.equal(value.operationId,journal.operationId);
    assert.equal(ui.state.currentUniverse,fresh);assert.equal(items.has(key),false);
  }else{
    await assert.rejects(G.verifyOrdinaryDeparture(prior),{code:'ordinary-departure-pending'});
    assert.equal(ui.state.currentUniverse,prior);assert.equal(items.get(key),JSON.stringify(journal));
  }
}
(async()=>{
  await attempt(undefined,true);
  for(const change of [
    e=>e.receipt=null, e=>e.receipt.acknowledged=false, e=>e.receipt.expectedRevision=6,
    e=>e.receipt.profileJoinedAt=2, e=>e.profileCreatedAt={seconds:4,nanoseconds:6}, e=>e.revision=7,
    e=>e.receipt.profileCreatedAt={seconds:9,nanoseconds:9},
    e=>e.fleet={id:'local',attackerUid:uid,originKey:'1_1_2'},
    e=>e.operationReceipt={...e.receipt}, (e,j)=>j.armed=false,
  ]) await attempt(change);
  console.log('PASS DEV: ricevuta concorrente confermata; 10 casi ambigui preservano il journal.');
})().catch(error=>{console.error(error);process.exitCode=1;});
