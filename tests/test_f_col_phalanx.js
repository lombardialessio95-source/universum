'use strict';

const {assert,G,win,uni,plain,now}=require('./helpers/game');
const u=uni(2),[a,b]=u.planets;
a.moon=win.__UniversumGalaxyModules.makeMoon('Test');
a.moon.buildings.sensorPhalanx=1;
a.coords.s=2;b.coords.s=4;u.systemsPerGalaxy=5;
const raid={attackerName:'BOT',targetCoords:{...b.coords},arrivalTime:now()+120000,fleet:{lightFighter:12}};
u.incomingAttacks=[raid,{...raid,targetCoords:{...b.coords,p:9}}, {...raid,arrivalTime:now()}, {...raid,status:'returning'}];
const fuel=a.resources.deuterium;
for(const [g,s] of [[1,NaN],[1,1.5],[1,0],[1,6],[1,5],[2,4],[Infinity,1]]) {
 assert.throws(()=>G.scanWithPhalanx(u,0,g,s));
 assert.equal(a.resources.deuterium,fuel);
}
const scan=G.scanWithPhalanx(u,0,1,4);
assert.deepEqual(plain(scan.movements),[{attackerName:'BOT',targetCoords:b.coords,arrivalTime:raid.arrivalTime}]);
assert.equal(a.resources.deuterium,fuel-5000);
assert.deepEqual(plain(G.scanWithPhalanx(u,0,1,1).movements),[]);
assert.equal(a.resources.deuterium,fuel-10000);
a.resources.deuterium=4999;
assert.throws(()=>G.scanWithPhalanx(u,0,1,4),/5.000/);
assert.equal(a.resources.deuterium,4999);
u.creativeMode=true;a.moon.buildings.sensorPhalanx=0;
assert.equal(G.scanWithPhalanx(u,0,1,5).cost,0);
assert.equal(a.resources.deuterium,4999);
console.log('PASS Falange 2L, confini, inbound autorizzati, zero fughe dati e addebiti invalidi');
