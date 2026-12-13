'use strict';
const numberAt=id=>parseNumber(document.getElementById(id).value),out=(id,text)=>{document.getElementById(id).textContent=text},fixed=n=>n.toFixed(4),finite=values=>values.every(Number.isFinite);
document.getElementById('load-calc').onclick=()=>{
 const raw=document.getElementById('load-values').value.trim(),voltage=numberAt('load-voltage');
 const values=raw.split(/[,\n]/).map(s=>parseNumber(s));
 if(!raw||values.some(n=>n===null||n<0)||voltage===null||voltage<=0)return out('load-result','Enter one or more nonnegative VA values separated by commas or new lines, and a positive common voltage.');
 const total=values.reduce((s,n)=>s+n,0),current=total/voltage;
 if(!finite([total,current]))return out('load-result','Values are too large to calculate. Use finite classroom inputs.');
 out('load-result','Connected load sum: '+fixed(total)+' VA. Current equivalent at '+fixed(voltage)+' V: '+fixed(current)+' A. This model assumes all loads share that single-phase supply and unity power factor; it does not calculate demand, select protection, or establish spare capacity.');
};
document.getElementById('route-calc').onclick=()=>{
 const vals=['route-x','route-y','route-up','route-down','route-count','route-tail'].map(numberAt),[x,y,up,down,n,tail]=vals;
 if(vals.some(v=>v===null)||[x,y,up,down,tail].some(v=>v<0)||!Number.isInteger(n)||n<1||x+y+up+down<=0)return out('route-result','Enter nonnegative route legs and tail allowance, a positive total route, and a positive whole-number conductor count.');
 const plan=x+y,vertical=up+down,route=plan+vertical,each=route+2*tail,total=each*n;
 if(!finite([route,each,total]))return out('route-result','Values are too large to calculate. Use finite classroom inputs.');
 out('route-result','Plan legs: '+fixed(plan)+' ft. Vertical legs: '+fixed(vertical)+' ft. Route allowance: '+fixed(route)+' ft. Per conductor with both endpoint tails: '+fixed(each)+' ft. Total conductor allowance: '+fixed(total)+' conductor-ft. Ideal vertex routing only; bend development and downstream runs are separate. Tails do not add conduit.');
};
document.getElementById('fill-calc').onclick=()=>{
 const vals=['fill-count-a','fill-area-a','fill-count-g','fill-area-g','fill-id','fill-limit'].map(numberAt),[na,aa,ng,ag,id,limit]=vals;
 if(vals.some(v=>v===null)||![na,ng].every(v=>Number.isInteger(v)&&v>=0)||na+ng<1||aa<=0||ag<=0||id<=0||limit<=0||limit>100)return out('fill-result','Enter nonnegative whole-number counts (at least one conductor), positive occupied areas and inside diameter, and a supplied threshold above 0 and at most 100%.');
 const occupied=na*aa+ng*ag,inside=Math.PI*id*id/4,percent=occupied/inside*100,allowed=inside*limit/100,remaining=allowed-occupied;
 if(!finite([occupied,inside,percent,allowed,remaining]))return out('fill-result','Values are too large or small to calculate. Use finite classroom inputs.');
 const fits=percent<=limit+1e-10,extra=fits?Math.max(0,Math.floor((remaining+1e-12)/aa)):0;
 out('fill-result','Occupied area: '+fixed(occupied)+' in². Raceway inside area: '+fixed(inside)+' in². Geometric fill: '+fixed(percent)+'%. '+(fits?'At or below':'Above')+' the supplied '+fixed(limit)+'% threshold. '+(fits?'Remaining area: '+fixed(Math.max(0,remaining))+' in². Area-only additional type A count: '+extra+'.':'Excess occupied area: '+fixed(-remaining)+' in²; the existing bundle exceeds the comparison threshold.')+' This is an area comparison, not an ampacity, pulling, or code approval.');
};
