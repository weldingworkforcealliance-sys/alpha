'use strict';
const numberAt=id=>parseNumber(document.getElementById(id).value);
const valid=(n,min,max)=>n!==null&&n>=min&&n<=max;
const fixed=(n,d)=>(Math.round((n+Number.EPSILON*Math.max(1,Math.abs(n)))*10**d)/10**d).toFixed(d);
document.getElementById('slope-calc').onclick=()=>{
 const run=numberAt('slope-run'),rate=numberAt('slope-rate'),start=numberAt('slope-start'),out=document.getElementById('slope-result');
 if(!valid(run,.0001,100000)||!valid(rate,0,12)||!valid(start,-100000,100000)){out.textContent='Enter a positive horizontal route length, a nonnegative fall rate from 0 to 12 in/ft, and a numeric starting invert.';return}
 const fallIn=run*rate,fallFt=fallIn/12,grade=-100*rate/12;
 out.textContent='Positive fall: '+fixed(fallIn,4)+' in = '+fixed(fallFt,4)+' ft. Downstream invert: '+fixed(start-fallFt,4)+' ft. Signed grade in the flow direction: '+fixed(grade,4)+'%. Sloping reference length: '+fixed(Math.hypot(run,fallFt),4)+' ft. Uniform fall assumption; no fitting takeouts or code slope decision included.';
};
document.getElementById('cut-calc').onclick=()=>{
 const span=numberAt('cut-span'),a=numberAt('cut-a'),b=numberAt('cut-b'),out=document.getElementById('cut-result');
 if(!valid(span,.0001,100000)||!valid(a,0,100000)||!valid(b,0,100000)){out.textContent='Enter a positive center-intersection span and nonnegative supplied end takeouts.';return}
 const cut=span-a-b;
 if(cut<=0){out.textContent='No positive straight pipe remains. Check the dimension references and fitting schedule.';return}
 out.textContent='Net straight pipe cut: '+fixed(cut,4)+' in ('+fixed(cut/12,4)+' ft). Total fitting takeout: '+fixed(a+b,4)+' in. This calculator assumes no gap or insertion allowance; saw kerf belongs to stock consumption, not this finished length.';
};
document.getElementById('offset-calc').onclick=()=>{
 const run=numberAt('offset-run'),rise=numberAt('offset-rise'),a=numberAt('offset-a'),b=numberAt('offset-b'),out=document.getElementById('offset-result');
 if(!valid(run,.0001,100000)||!valid(rise,.0001,100000)||!valid(a,0,100000)||!valid(b,0,100000)){out.textContent='Enter positive perpendicular run/rise and nonnegative supplied takeouts along the diagonal.';return}
 const travel=Math.hypot(run,rise),angle=Math.atan2(rise,run)*180/Math.PI,cut=travel-a-b;
 if(cut<=0){out.textContent='The supplied takeouts consume the diagonal. No positive straight pipe remains.';return}
 out.textContent='Corner-to-corner diagonal: '+fixed(travel,4)+' in. Angle from the horizontal baseline: '+fixed(angle,4)+'°. Net diagonal pipe under supplied takeouts: '+fixed(cut,4)+' in. This geometric result does not select an available fitting or a machine setting.';
};
