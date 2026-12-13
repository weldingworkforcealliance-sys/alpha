'use strict';
const numAt=id=>parseNumber(document.getElementById(id).value),result=(id,s)=>document.getElementById(id).textContent=s,fixed=(n,d=4)=>n.toFixed(d);
const shiftDecimal=(n,places)=>{const [coefficient,exponent='0']=String(n).split('e');return Number(coefficient+'e'+(Number(exponent)+places));};
const roundCents=n=>shiftDecimal(Math.round(shiftDecimal(n,2)),-2);
const wholeUp=n=>Math.ceil(n-1e-10),finite=ns=>ns.every(Number.isFinite);
document.getElementById('order-calc').onclick=()=>{
 const a=['order-net','order-reserve','order-pack'].map(numAt),[net,reserve,pack]=a;
 if(a.some(n=>n===null)||net<0||reserve<0||reserve>100||pack<=0)return result('order-result','Enter a nonnegative net requirement, a reserve from 0 to 100%, and positive coverage per purchased unit.');
 const required=net*(1+reserve/100),count=wholeUp(required/pack),capacity=count*pack,extra=capacity-required;
 if(!finite([required,count,capacity,extra])||!Number.isSafeInteger(count))return result('order-result','Values are too large to calculate. Use finite classroom inputs.');
 result('order-result','Requirement with reserve: '+fixed(required)+' base units. Purchased-unit count: '+count+'. Ordered coverage: '+fixed(capacity)+' base units. Coverage beyond reserved requirement: '+fixed(Math.max(0,extra))+' base units. Use a consistent measurement unit; this rounding alone does not prove a feasible cut layout.');
};
document.getElementById('stock-calc').onclick=()=>{
 const a=['stock-length','stock-trim','stock-piece','stock-kerf','stock-quantity'].map(numAt),[stock,trim,piece,kerf,qty]=a;
 if(a.some(n=>n===null)||stock<=0||trim<0||trim>=stock||piece<=0||kerf<0||!Number.isSafeInteger(qty)||qty<0)return result('stock-result','Enter positive stock/piece lengths, trim from 0 up to less than stock length, nonnegative kerf and a nonnegative whole-number quantity.');
 const usable=stock-trim,per=piece+kerf,capacity=Math.floor((usable+1e-10)/per);
 if(!finite([usable,per,capacity])||!Number.isSafeInteger(capacity))return result('stock-result','Values are too large or small to calculate. Use finite classroom inputs.');
 if(capacity<1&&qty>0)return result('stock-result','No complete piece fits with the supplied trim and kerf. Revise the stock or part basis; aggregate length cannot solve this.');
 const bars=qty===0?0:Math.ceil(qty/capacity),purchased=bars*stock,net=qty*piece,trimTotal=bars*trim,kerfTotal=qty*kerf,offcut=purchased-net-trimTotal-kerfTotal;
 if(!finite([bars,purchased,net,trimTotal,kerfTotal,offcut]))return result('stock-result','Values are too large to calculate. Use finite classroom inputs.');
 const full=capacity?Math.floor(qty/capacity):0,remainder=capacity?qty%capacity:0;
 result('stock-result','Complete pieces per bar: '+capacity+'. Bars required: '+bars+'. Allocation: '+full+' full bars'+(remainder?' plus 1 bar with '+remainder+' piece(s)':'')+'. Purchased length: '+fixed(purchased)+' m = net pieces '+fixed(net)+' m + trim '+fixed(trimTotal)+' m + kerf '+fixed(kerfTotal)+' m + retained offcuts '+fixed(Math.max(0,offcut))+' m. One kerf per released piece; no extra percentage allowance.');
};
document.getElementById('cost-calc').onclick=()=>{
 const raw=document.getElementById('cost-lines').value.trim(),items=raw.split(/[,\n]/).map(s=>parseNumber(s)),freight=numAt('cost-freight'),rate=numAt('cost-contingency');
 if(!raw||items.some(n=>n===null||n<0)||freight===null||freight<0||rate===null||rate<0||rate>100)return result('cost-result','Enter nonnegative line costs separated by commas or new lines, nonnegative freight, and contingency from 0 to 100%.');
 const subtotal=roundCents(items.reduce((s,n)=>s+roundCents(n),0)),base=roundCents(subtotal+roundCents(freight)),contingency=roundCents(base*rate/100),budget=roundCents(base+contingency);
 if(!finite([subtotal,base,contingency,budget]))return result('cost-result','Values are too large to calculate. Use finite classroom inputs.');
 result('cost-result','Material subtotal: $'+fixed(subtotal,2)+'. Base with freight: $'+fixed(base,2)+'. Cost contingency: $'+fixed(contingency,2)+'. Budget estimate: $'+fixed(budget,2)+'. Each line and freight are rounded to cents; contingency applies to material plus freight. It adds money, not purchased material.');
};
