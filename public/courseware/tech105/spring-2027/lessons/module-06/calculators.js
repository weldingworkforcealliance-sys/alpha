'use strict';
const numberAt=id=>parseNumber(document.getElementById(id).value);
const finiteRange=(n,max=100000)=>n!==null&&Math.abs(n)<=max;
const fmt=(n,places=2)=>(Math.abs(n)<0.5*10**(-places)?0:n).toFixed(places);
document.getElementById('grade-calc').onclick=()=>{
 const start=numberAt('grade-start'),end=numberAt('grade-end'),run=numberAt('grade-run'),out=document.getElementById('grade-result');
 if(!finiteRange(start)||!finiteRange(end)||!finiteRange(run,1000000)||run<=0){out.textContent='Enter numeric elevations and a positive horizontal run within the exercise range.';return}
 const change=end-start,grade=100*change/run,ipf=grade*12/100;
 out.textContent='Start → end change: '+fmt(change)+' ft. Signed grade: '+fmt(grade,3)+'%. '+(change<0?'Fall magnitude: ':change>0?'Rise magnitude: ':'Level grade: ')+fmt(Math.abs(grade),3)+'%. Signed rate: '+fmt(ipf,3)+' in/ft. Reversing direction reverses the sign.';
};
document.getElementById('end-calc').onclick=()=>{
 const start=numberAt('end-start'),grade=numberAt('end-percent'),run=numberAt('end-run'),out=document.getElementById('end-result');
 if(!finiteRange(start)||!finiteRange(grade,1000)||!finiteRange(run,1000000)||run<=0){out.textContent='Enter a numeric starting elevation, signed percent grade, and positive horizontal run.';return}
 const change=grade/100*run;
 out.textContent='Elevation change: '+fmt(change)+' ft. End elevation: '+fmt(start+change)+' ft in the same datum. '+(change<0?'This direction falls.':change>0?'This direction rises.':'This direction is level.');
};
document.getElementById('pad-calc').onclick=()=>{
 const area=numberAt('pad-area'),depths=[1,2,3,4].map(i=>numberAt('depth-'+i)),out=document.getElementById('pad-result');
 if(!finiteRange(area,10000000)||area<=0||depths.some(d=>!finiteRange(d,1000))){out.textContent='Enter a positive rectangular area and four numeric PG−EG depths in feet.';return}
 if(depths.some(d=>d>0)&&depths.some(d=>d<0)){out.textContent='Mixed cut and fill: do not net the corner depths. Separate the regions and use an appropriate earthwork method.';return}
 if(Math.abs(depths[0]+depths[2]-depths[1]-depths[3])>1e-8){out.textContent='These ordered corners are not consistent with the stated planar difference surface. Verify the data or subdivide the surface.';return}
 const mean=depths.reduce((s,d)=>s+d,0)/4,volume=Math.abs(mean)*area,action=mean>0?'fill':mean<0?'cut':'match';
 out.textContent='Mean signed depth: '+fmt(mean,3)+' ft. Action: '+action+'. Geometric volume: '+fmt(volume)+' ft³ = '+fmt(volume/27)+' yd³. Stated planar/flat rectangle only; excludes stripping, side slopes, shrink/swell and compaction.';
};
