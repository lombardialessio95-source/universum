'use strict';

const {assert,D,E,uni,win,now}=require('./helpers/game');
for(const base of [1,3,7]) for(const level of [0,1,5,12]){
 const moon={fieldsMax:base,buildings:{lunarBase:level,lunarStorage:1}};
 assert.equal(D.getMoonMaxFields(moon),base+3*level);
 assert.equal(D.getMoonUsedFields(moon),1+level);
}
const u=uni(1),p=u.planets[0];
p.moon=win.__UniversumGalaxyModules.makeMoon('Test');
p.moon.fieldsMax=1;
p.moon.buildings.lunarBase=1;
p.moon.buildings.lunarStorage=3;
assert.equal(D.getMoonUsedFields(p.moon),D.getMoonMaxFields(p.moon));
assert.throws(()=>E.startBuilding(u,0,'lunarStorage',true),/Campi lunari/);
const start=E.startBuilding(u,0,'lunarBase',true);
assert.equal(start.targetLevel,2);
assert.throws(()=>E.startBuilding(u,0,'lunarBase',true),/Coda/);
assert.equal(D.getMoonMaxFields(p.moon),4);
win.__UniversumEngineModules.advanceQueuesAtTimestamp(u,now()+start.durationSec*1000);
assert.equal(p.moon.buildings.lunarBase,2);
assert.equal(p.moon.buildings.lunarStorage,3);
assert.equal(D.getMoonMaxFields(p.moon)-D.getMoonUsedFields(p.moon),2);
console.log('PASS campi lunari totali, occupati, +2 netti, luna piena e coda');
