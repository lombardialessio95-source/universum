'use strict';
const assert = require('node:assert/strict');
const state = {currentUniverse:{id:'probe'}, isMultiplayerMode:true,currentView:'espionage'};
const UI = {state, getActivePlanet:()=>({}), escapeHTML:s=>s.replaceAll('<','&lt;')};
const viewport = {querySelectorAll:()=>[]};
const MP = {getReports:async()=>[
  {type:'spy',title:'Rapporto Spionaggio su Test',body:'<risorse>',timestamp:10},
  {type:'spy',title:'Rientro',body:'secondo'},
  {type:'attack',title:'Attacco',body:'battaglia'}
]};
const G = {getAuth:()=>({currentUser:{uid:'player'}}),getDB:()=>({collection:()=>({doc:()=>({})})})};
global.window={UniversumUI:UI,UniversumData:{SHIPS:{}},UniversumMP:MP,__UniversumMPModules:G,__UniversumMPVariables:{}};
require('../modules/ui/espionage.js');
require('../modules/online/bots.js');
(async()=>{
 await UI.renderEspionageAndSim(viewport);
 assert.match(viewport.innerHTML,/SPIONAGGIO \(1\)/);
 assert.match(viewport.innerHTML,/&lt;risorse>/);
 assert.doesNotMatch(viewport.innerHTML,/secondo|battaglia|Nessun rapporto/);
 MP.getReports=async()=>{throw Error('offline')};
 await UI.renderEspionageAndSim(viewport);
 assert.match(viewport.innerHTML,/non disponibile/);
 const random=Math.random;
 try {
   Math.random=()=>{throw Error('raid with density zero')};
   await G.maybeLaunchBotRaid('probe',{density:0,raids:true,personality:{hostile:100}});
 } finally {Math.random=random;}
 console.log('C02 OK');
})().catch(err=>{console.error(err);process.exitCode=1;});
