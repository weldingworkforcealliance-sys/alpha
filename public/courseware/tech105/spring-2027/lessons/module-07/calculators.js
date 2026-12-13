'use strict';
const numberAt=id=>parseNumber(document.getElementById(id).value);
const bounded=(n,min,max)=>n!==null&&n>=min&&n<=max;
const fixed=(n,places)=>(Math.round((n+Number.EPSILON*Math.max(1,Math.abs(n)))*10**places)/10**places).toFixed(places);
document.getElementById('stock-calc').onclick=()=>{
 const stock=numberAt('stock-length'),trim=numberAt('stock-trim'),part=numberAt('part-length'),kerf=numberAt('stock-kerf'),qty=numberAt('part-count'),out=document.getElementById('stock-result');
 if(!bounded(stock,0.001,100000)||!bounded(trim,0,100000)||trim>=stock||!bounded(part,0.001,100000)||!bounded(kerf,0,1000)||!bounded(qty,1,100000)||!Number.isInteger(qty)){out.textContent='Enter positive stock/part lengths, trim below stock length, nonnegative kerf, and a positive whole-piece quantity.';return}
 const cap=Math.floor((stock-trim)/(part+kerf)+1e-10);
 if(cap<1){out.textContent='No full piece fits under the stated trim and kerf policy. Choose a different stock plan.';return}
 const bars=Math.ceil(qty/cap),lastQty=qty-(bars-1)*cap,lastRemainder=stock-trim-lastQty*(part+kerf);
 const net=qty*part,loss=bars*trim+qty*kerf,offcut=bars*stock-net-loss;
 out.textContent='Capacity: '+cap+' pieces per full bar. Bars required: '+bars+'. Last bar releases '+lastQty+' pieces; retained remainder '+lastRemainder.toFixed(4)+' in. Total net part length: '+net.toFixed(4)+' in. Trim/kerf loss: '+loss.toFixed(4)+' in. Total retained offcuts: '+offcut.toFixed(4)+' in. Net utilization: '+(100*net/(bars*stock)).toFixed(2)+'%. One stock width only; offcuts are not automatically scrap.';
};
document.getElementById('weld-calc').onclick=()=>{
 const a=numberAt('weld-leg'),L=numberAt('weld-length'),rho=numberAt('weld-density'),eff=numberAt('weld-efficiency'),out=document.getElementById('weld-result');
 if(!bounded(a,.0001,100)||!bounded(L,.0001,1000000)||!bounded(rho,.000001,100)||!bounded(eff,.000001,1)){out.textContent='Enter positive leg, total length and density; efficiency must be greater than 0 and at most 1 (for example 0.80).';return}
 const area=.5*a*a,volume=area*L,mass=volume*rho,input=mass/eff;
 out.textContent='Ideal area: '+fixed(area,6)+' in². Deposited volume: '+fixed(volume,6)+' in³. Deposited mass: '+fixed(mass,6)+' lb. Estimated filler input: '+fixed(input,6)+' lb. Supplied geometric/density/efficiency assumptions only; not an electrode count or procurement quantity.';
};
document.getElementById('bend-calc').onclick=()=>{
 const a=numberAt('bend-a'),b=numberAt('bend-b'),r=numberAt('bend-radius'),t=numberAt('bend-thickness'),k=numberAt('bend-k'),angle=numberAt('bend-angle'),out=document.getElementById('bend-result');
 if(!bounded(a,0,100000)||!bounded(b,0,100000)||!bounded(r,.00001,1000)||!bounded(t,.00001,1000)||!bounded(k,0,1)||!bounded(angle,.001,179.999)){out.textContent='Enter nonnegative straight tangent lengths, positive radius/thickness, K from 0 to 1, and a turn angle between 0 and 180 degrees.';return}
 const radians=angle*Math.PI/180,ba=radians*(r+k*t);
 out.textContent='Turn angle: '+radians.toFixed(6)+' radians. Bend allowance: '+ba.toFixed(4)+' in. Developed flat length: '+(a+b+ba).toFixed(4)+' in. Valid for the supplied tangent dimensions and assumed K; not outside-leg dimensions or a validated production blank.';
};
