'use strict';
const nAt=id=>parseNumber(document.getElementById(id).value),out=(id,s)=>document.getElementById(id).textContent=s,finite=ns=>ns.every(Number.isFinite),fmt=(n,d=2)=>n.toFixed(d);
document.getElementById('voltage-calc').onclick=()=>{
 const a=['v-source','v-feed','v-return','v-current'].map(nAt),[s,p,r,i]=a;
 if(a.some(n=>n===null)||s<=0||p<0||r<0||i<0||p>s||r>p)return out('voltage-result','Enter a positive supply and nonnegative values with source ≥ feed ≥ return. Current may be zero, but a zero-current snapshot cannot establish loaded path performance.');
 const feed=s-p,load=p-r,ret=r,sum=feed+load+ret,res=i>0?ret/i:null;
 if(!finite([feed,load,ret,sum])||(res!==null&&!Number.isFinite(res)))return out('voltage-result','Values are too large or small to calculate. Use finite classroom inputs.');
 out('voltage-result','Supply-path drop: '+fmt(feed)+' V. Load-terminal voltage: '+fmt(load)+' V. Return-path drop: '+fmt(ret)+' V. Loop sum: '+fmt(sum)+' V. '+(res===null?'Return-path resistance is unavailable at zero current; no loaded-health conclusion.':'Return-path apparent resistance at this snapshot: '+fmt(res,4)+' Ω. Compare with the separately supplied criteria; this does not identify a failed part.'));
};
document.getElementById('torque-calc').onclick=()=>{
 const n=nAt('torque-value'),direction=document.getElementById('torque-direction').value,factor=0.737562149;
 if(n===null||n<0)return out('torque-result','Enter a nonnegative decimal torque.');
 if(!['nm-to-lbft','lbft-to-nm'].includes(direction))return out('torque-result','Choose a conversion direction.');
 const v=direction==='nm-to-lbft'?n*factor:n/factor;
 if(!Number.isFinite(v))return out('torque-result','Value is too large to calculate.');
 out('torque-result',fmt(n)+' '+(direction==='nm-to-lbft'?'N·m':'lbf·ft')+' = '+fmt(v)+' '+(direction==='nm-to-lbft'?'lbf·ft':'N·m')+'. Conversion only: preserve the specified fastener, condition and any separately stated angle stage.');
};
document.getElementById('fit-calc').onclick=()=>{
 const a=['fit-bore-min','fit-bore-max','fit-shaft-min','fit-shaft-max'].map(nAt),[bmin,bmax,smin,smax]=a;
 if(a.some(n=>n===null||n<=0)||bmin>bmax||smin>smax)return out('fit-result','Enter positive diameters with each minimum no greater than its maximum.');
 const min=bmin-smax,max=bmax-smin;
 if(!finite([min,max]))return out('fit-result','Values are too large to calculate.');
 const kind=min>0?'clearance throughout':max<0?'interference throughout':min===0&&max===0?'line-to-line throughout':min<0&&max>0?'transition: clearance or interference possible':min===0?'clearance or line-to-line possible':'interference or line-to-line possible';
 out('fit-result','Minimum signed diametral difference: '+fmt(min,4)+' mm. Maximum signed diametral difference: '+fmt(max,4)+' mm. Range: '+kind+'. Positive means clearance, negative means interference. Compare measured parts and service criteria separately; these are not radial gaps.');
};
