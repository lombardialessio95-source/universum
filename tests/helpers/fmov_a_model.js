'use strict';
// Solo banco F-MOV-A; nessun import dal gioco.
function specsFromCatalog(D,fleet,researches){return Object.entries(fleet).filter(([id,n])=>n>0&&id!=='solarSatellite'&&D.SHIPS[id]).map(([id,n])=>{const s=D.SHIPS[id],b=s.driveType==='impulseDrive'?.2:s.driveType==='hyperspaceDrive'?.3:.1;return {id,n,v:s.speed*(1+(researches[s.driveType]||0)*b),fuel:D.getShipFuelConsumption(id),cap:s.cargo};});}
// Historical public forum reference, converted to p in [0.1,1].
function proposed(rows,d,p,sm){
 if(!Number.isFinite(d)||d<=0||!Number.isFinite(p)||p<.1||p>1||!Number.isFinite(sm)||sm<=0||!rows.length||rows.some(r=>!Number.isSafeInteger(r.n)||r.n<=0||!Number.isFinite(r.v)||r.v<=0||!Number.isFinite(r.fuel)||r.fuel<0))throw Error('invalid diagnostic input');
 const v=Math.min(...rows.map(r=>r.v));const component=3500/p*Math.sqrt(10*d/v);const exact=(10+component)/sm;const round=Math.round(exact);const denominator=round*sm-10;
 const sum=fn=>rows.reduce((z,r)=>z+r.n*r.fuel*d/35000*(1+fn(r))**2,0);
 const robustRaw=sum(r=>p*Math.sqrt(v/r.v));const analyticRaw=sum(r=>3500/component*Math.sqrt(10*d/r.v));
 const forumRaw=denominator>0?sum(r=>3500/denominator*Math.sqrt(10*d/r.v)):null;
 const robust=1+Math.round(robustRaw),forum=forumRaw===null?null:1+Math.round(forumRaw);
 const referenceForTime=t=>{const den=t*sm-10;return den>0?1+Math.round(sum(r=>3500/den*Math.sqrt(10*d/r.v))):null;};
 return {v,exact,round,guarded1:Math.max(1,round),guarded:Math.max(5,round),denominator,robustRaw,analyticRaw,forumRaw,robust,forum,forumMin1:referenceForTime(Math.max(1,round)),forumMin5:referenceForTime(Math.max(5,round))};
}

function diagnosticStats(D,u,fleet,d,P=100) {
 const p=P/100;
 const result=proposed(specsFromCatalog(D,fleet,u.researches||{}),d,p,u.militarySpeed ?? u.speed ?? 1);
 if(!Number.isSafeInteger(result.robust)||!Number.isSafeInteger(result.guarded)||result.robust<1)throw Error('Risultato non rappresentabile in modo sicuro');
 return {minSpeed:result.v,durationSec:result.guarded,fuelCost:result.robust};
}
module.exports={specsFromCatalog,proposed,diagnosticStats};
