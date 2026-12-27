'use strict';

const {assert,uni,win,G}=require('./helpers/game');
const {colonyTemperature,handleMissionArrival}=win.__UniversumGalaxyModules;
const bounds=[[220,260],[170,210],[120,160],[70,110],[60,100],[50,90],[40,80],
  [30,70],[20,60],[10,50],[0,40],[-10,30],[-50,-10],[-90,-50],[-130,-90]];

for (const [i,[low,high]] of bounds.entries()) {
  const values=new Set();
  for(let s=1;s<=500;s++) {
    const t=colonyTemperature({g:1,s,p:i+1});
    assert(t.maxTemp>=low && t.maxTemp<=high);
    assert.equal(t.minTemp,t.maxTemp-40);
    values.add(t.maxTemp);
  }
  assert.equal(values.size,41);
  const u=uni(1);u.researches.astrophysics=1;
  if (i+1===2) u.planets[0].coords.p=1;
  const targetCoords={g:1,s:1,p:i+1};
  const slot=G.generateProceduralSlot(u,1,1,targetCoords.p);
  const f={targetCoords,mission:'colonize',fleet:{colonyShip:1},cargo:{}};
  handleMissionArrival(u,f);
  assert.equal(u.planets[1].maxTemp,slot.maxTemp);
  assert.equal(u.planets[1].minTemp,slot.minTemp);
  assert.equal(u.planets[1].fieldsMax,slot.fieldsMax);
  u.planets[1].maxTemp=33;
  assert.equal(G.generateProceduralSlot(u,1,1,targetCoords.p).maxTemp,33);
}
console.log('PASS 15 posizioni, 7.500 coordinate, 41 valori per fascia, anteprima e colonia, campi e legacy');
