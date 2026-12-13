'use strict';
const numberAt=id=>parseNumber(document.getElementById(id).value);
const valid=(n,min,max)=>n!==null&&n>=min&&n<=max;
const fixed=(n,d=4)=>(Math.round((n+Number.EPSILON*Math.max(1,Math.abs(n)))*10**d)/10**d).toFixed(d);
document.getElementById('rect-calc').onclick=()=>{
 const wi=numberAt('rect-w'),hi=numberAt('rect-h'),L=numberAt('rect-length'),ti=numberAt('rect-insulation'),out=document.getElementById('rect-result');
 if(!valid(wi,.0001,10000)||!valid(hi,.0001,10000)||!valid(L,.0001,1000000)||!valid(ti,0,1000)){out.textContent='Enter positive width, height and length, and nonnegative external insulation thickness.';return}
 const w=wi/12,h=hi/12,t=ti/12,A=w*h,skin=2*(w+h)*L,wrap=2*(w+h+4*t)*L;
 out.textContent='Ideal cross-section: '+fixed(A)+' ft². Ideal duct-space volume: '+fixed(A*L)+' ft³. Bare lateral surface: '+fixed(skin)+' ft². Outer jacket dimensions: '+fixed(wi+2*ti)+' × '+fixed(hi+2*ti)+' in. Ideal outer-wrap lateral area: '+fixed(wrap)+' ft². Open ends; straight piece only; no seams, fittings, laps or fabrication allowance.';
};
document.getElementById('round-calc').onclick=()=>{
 const di=numberAt('round-d'),L=numberAt('round-length'),ti=numberAt('round-insulation'),out=document.getElementById('round-result');
 if(!valid(di,.0001,10000)||!valid(L,.0001,1000000)||!valid(ti,0,1000)){out.textContent='Enter positive diameter and length, and nonnegative external insulation thickness.';return}
 const d=di/12,A=Math.PI*d*d/4,skin=Math.PI*d*L,outer=(di+2*ti)/12,wrap=Math.PI*outer*L;
 out.textContent='Ideal cross-section: '+fixed(A)+' ft². Ideal duct-space volume: '+fixed(A*L)+' ft³. Bare lateral surface: '+fixed(skin)+' ft². Outer jacket diameter: '+fixed(di+2*ti)+' in. Ideal outer-wrap lateral area: '+fixed(wrap)+' ft². Open ends; straight piece only; no seams, fittings, laps or fabrication allowance.';
};
document.getElementById('conflict-calc').onclick=()=>{
 const db=numberAt('conflict-duct-bottom'),dt=numberAt('conflict-duct-top'),ob=numberAt('conflict-object-bottom'),ot=numberAt('conflict-object-top'),ti=numberAt('conflict-insulation'),plan=document.getElementById('conflict-plan').value,out=document.getElementById('conflict-result');
 if(![db,dt,ob,ot].every(n=>valid(n,-100000,100000))||dt<=db||ot<=ob||!valid(ti,0,1000)){out.textContent='Enter numeric elevations with top above bottom for each object, and nonnegative external insulation.';return}
 const low=db-ti/12,high=dt+ti/12,overlap=Math.min(high,ot)-Math.max(low,ob);
 const envelope='Insulated duct envelope: '+fixed(low)+' to '+fixed(high)+' ft. ';
 if(plan!=='yes'){out.textContent=envelope+'No shared insulated plan footprint is declared; vertical ranges alone do not establish a collision. Verify the plan geometry and required access separately.';return}
 if(overlap>1e-9)out.textContent=envelope+'Geometric intersection: '+fixed(overlap*12)+' in vertical overlap at the shared plan footprint. Record a coordination issue; this is not an approved reroute.';
 else if(Math.abs(overlap)<=1e-9)out.textContent=envelope+'Surfaces touch at the shared plan footprint; geometric gap is 0.0000 in. Required separation and tolerances still need review.';
 else out.textContent=envelope+'No vertical intersection; geometric separation is '+fixed(-overlap*12)+' in at the shared plan footprint. A positive gap alone does not establish required clearance.';
};
