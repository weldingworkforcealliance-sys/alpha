'use strict';
const nAt=id=>parseNumber(document.getElementById(id).value),putResult=(id,text)=>document.getElementById(id).textContent=text;
const epsilon=1e-10,fixed=(n,d=4)=>(Math.abs(n)<epsilon?0:n).toFixed(d),signed=n=>(n>epsilon?'+':'')+fixed(n),finite=ns=>ns.every(Number.isFinite),within=(n,lo,hi)=>n>=lo-epsilon&&n<=hi+epsilon;
document.getElementById('align-calc').onclick=()=>{
 const a=['align-zero','align-next','align-span','align-front','align-rear','align-offset-limit','align-slope-limit'].map(nAt),[d0,d1,L,F,R,ol,sl]=a;
 if(a.some(n=>n===null)||L<=0||F<0||R<=F||ol<0||sl<0)return putResult('align-result','Enter signed offsets, a positive station span, nonnegative front station, rear station beyond front, and nonnegative limits.');
 const k=(d1-d0)/L,slope=1000*k,angle=Math.atan(k)*180/Math.PI,df=d0+k*F,dr=d0+k*R;
 if(!finite([k,slope,angle,df,dr]))return putResult('align-result','Values are too large to calculate. Use finite classroom inputs.');
 putResult('align-result','Signed slope: '+signed(slope)+' mm/m. Angle: '+fixed(angle,6)+'°. Coupling offset check: '+(Math.abs(d0)<=ol+epsilon?'within':'outside')+' supplied ±'+fixed(ol)+' mm. Slope check: '+(Math.abs(slope)<=sl+epsilon?'within':'outside')+' supplied ±'+fixed(sl)+' mm/m. Front deviation: '+signed(df)+' mm; geometric correction: '+signed(-df)+' mm. Rear deviation: '+signed(dr)+' mm; geometric correction: '+signed(-dr)+' mm. One axis only, using direct centerline deviations; these are not machine shim instructions.');
};
document.getElementById('fit-calc').onclick=()=>{
 const a=['fit-hmin','fit-hmax','fit-smin','fit-smax'].map(nAt),[h0,h1,s0,s1]=a;
 if(a.some(n=>n===null||n<=0)||h1<h0||s1<s0)return putResult('fit-result','Enter positive hole and shaft limits, with each minimum no greater than its maximum.');
 let c0=h0-s1,c1=h1-s0;if(Math.abs(c0)<epsilon)c0=0;if(Math.abs(c1)<epsilon)c1=0;
 const classification=c0===0&&c1===0?'Line-to-line only':c0>=0?'Clearance range (nonnegative; zero means possible line-to-line)':c1<=0?'Interference range (nonpositive; zero means possible line-to-line)':'Transition range (either clearance or interference is possible)';
 putResult('fit-result','Minimum signed diametral clearance: '+signed(c0)+' mm. Maximum signed diametral clearance: '+signed(c1)+' mm. '+classification+'. '+(c1<0?'Interference magnitude: '+fixed(-c1)+' to '+fixed(-c0)+' mm. ':'')+'This geometric fit calculation does not establish radial bearing clearance or assembly approval.');
};
document.getElementById('stack-calc').onclick=()=>{
 const a=['stack-l','stack-ltol','stack-a','stack-atol','stack-b','stack-btol','stack-low','stack-high','stack-lmeas','stack-ameas','stack-bmeas'].map(nAt),[L,tL,A,tA,B,tB,lo,hi,mL,mA,mB]=a;
 if(a.some(n=>n===null)||[L,A,B,mL,mA,mB].some(n=>n<=0)||[tL,tA,tB,lo].some(n=>n<0)||hi<lo||tL>=L||tA>=A||tB>=B)return putResult('stack-result','Enter positive component sizes/readings, nonnegative tolerances smaller than their nominal sizes, and ordered nonnegative required-gap limits.');
 const nominal=L-A-B,t=tL+tA+tB,min=nominal-t,max=nominal+t,actual=mL-mA-mB;
 if(!finite([nominal,t,min,max,actual]))return putResult('stack-result','Values are too large to calculate. Use finite classroom inputs.');
 const guaranteed=within(min,lo,hi)&&within(max,lo,hi),components=within(mL,L-tL,L+tL)&&within(mA,A-tA,A+tA)&&within(mB,B-tB,B+tB);
 putResult('stack-result','Nominal gap: '+fixed(nominal)+' mm. Worst-case tolerance: ±'+fixed(t)+' mm. Gap interval: '+fixed(min)+' to '+fixed(max)+' mm. Entire interval within supplied requirement: '+(guaranteed?'yes':'no')+'. Measured gap: '+fixed(actual)+' mm; gap criterion: '+(within(actual,lo,hi)?'within':'outside')+'. Supplied component readings within their individual limits: '+(components?'yes':'no')+'. Actual-assembly and worst-case decisions are separate; a gap result alone does not release an installation.');
};
