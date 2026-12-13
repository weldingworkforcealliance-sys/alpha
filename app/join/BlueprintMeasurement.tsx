'use client';
import {useState} from 'react';
import {initialMeasurement,readMeasurement,measure,parseNumber,type MeasurementConfig} from '@/lib/tech105-measurement';

export default function BlueprintMeasurement({config,value,onChange,disabled=false}:{config:MeasurementConfig;value:string;onChange:(v:string)=>void;disabled?:boolean}){
 const r=readMeasurement(value,config);
 const [selecting,setSelecting]=useState<'reference'|'measurement'>('reference');
 const [error,setError]=useState('');
 const update=(change:Partial<typeof r>)=>onChange(JSON.stringify({...r,...change}));
 const select=(name:string)=>{
  if(disabled)return;
  setError('');
  if(selecting==='reference'){
   if(!(name in config.reference.endpoints)){setError('Choose R0 or R1 for calibration.');return;}
   const next=r.reference_points.includes(name)?r.reference_points.filter(p=>p!==name):[...r.reference_points,name].slice(-2);
   update({reference_points:next,calibrated:false,readings:[],value:''});
  }else{
   if(!(name in config.points)){setError('Choose a point on the measured feature.');return;}
   update({points:[...r.points,name].slice(-8),readings:[],value:''});
  }
 };
 const entries=Object.entries(config.points);
 const refs=Object.entries(config.reference.endpoints);
 const calibrate=()=>{
  const knownLength=parseNumber(r.reference_length);
  if(r.reference_points.length!==2||new Set(r.reference_points).size!==2||knownLength===null||knownLength<=0){setError('Select both reference endpoints and enter a positive length.');return;}
  update({calibrated:true,readings:[],value:''});setSelecting('measurement');setError('');
 };
 const record=()=>{try{const n=measure(config,r),answer=String(Number(n.toFixed(8)));
  update({value:answer,readings:[...r.readings,{points:[...r.points],mode:r.mode,zoom:r.zoom,value:answer}].slice(-8)});setError('');
 }catch(e){setError(e instanceof Error?e.message:'Unable to measure.');}};
 const pick=(event:React.PointerEvent<SVGSVGElement>)=>{
  const svg=event.currentTarget,matrix=svg.getScreenCTM();if(!matrix)return;
  let nearest:string|null=null,best=12;
  for(const [name,xy] of [...refs,...entries]){const point=svg.createSVGPoint();point.x=xy[0];point.y=xy[1];const screen=point.matrixTransform(matrix);const distance=Math.hypot(screen.x-event.clientX,screen.y-event.clientY);if(distance<=best){nearest=name;best=distance;}}
  if(nearest)select(nearest);
 };
 return <fieldset disabled={disabled} style={{border:'1px solid #516c46',borderRadius:8,padding:16,marginTop:12,minWidth:0}}>
  <legend>Blueprint measurement - {config.asset_id}</legend>
  <p>Reference R0-R1 represents <strong>{config.reference.actual_length} {config.reference.unit}</strong>. Calibrate this view, select the requested points, and record the measurement.</p>
  <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBottom:12}}>
   <button type="button" onClick={()=>setSelecting('reference')} aria-pressed={selecting==='reference'}>Select reference</button>
   <button type="button" onClick={()=>setSelecting('measurement')} aria-pressed={selecting==='measurement'}>Select feature</button>
   <label>Zoom <select value={r.zoom} onChange={e=>update({zoom:Number(e.target.value)})}>{[.5,1,2,3].map(z=><option key={z} value={z}>{z*100}%</option>)}</select></label>
  </div>
  <div style={{overflow:'auto',maxHeight:440,border:'1px solid #768b99',background:'white'}}>
   <svg viewBox="0 0 640 440" width={640*r.zoom} height={440*r.zoom} style={{display:'block',maxWidth:'none',touchAction:'pan-x pan-y'}} onPointerDown={pick} role="img" aria-label="Training drawing. Use the named endpoint buttons below for keyboard operation.">
    <rect width="640" height="440" fill="white"/>
    <g stroke="#173e60" strokeWidth="3" fill="none">
     <line x1={refs[0][1][0]} y1={refs[0][1][1]} x2={refs[1][1][0]} y2={refs[1][1][1]}/>
     {entries.slice(1).map(([name,p],i)=><line key={name} x1={entries[i][1][0]} y1={entries[i][1][1]} x2={p[0]} y2={p[1]}/>)}
    </g>
    {[...refs,...entries].map(([name,p])=><g key={name}>
     <circle cx={p[0]} cy={p[1]} r={6} fill={r.points.includes(name)||r.reference_points.includes(name)?'#b34200':'#173e60'}/>
     <text x={p[0]+10} y={p[1]-12} fontSize="17" fill="#173e60">{name}</text>
    </g>)}
    <text x="30" y="30" fill="#173e60" fontSize="18">{config.viewport_id==='detail'?'Detail - local calibration':'Training drawing'}</text>
    <text x="30" y="410" fill="#173e60" fontSize="15">Model coordinates; zoom does not change actual length.</text>
   </svg>
  </div>
  <div role="group" aria-label="Named endpoint selection" style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:12}}>
   {[...refs,...entries].map(([name])=><button key={name} type="button" onClick={()=>select(name)}>{name}</button>)}
  </div>
  <p>Reference: {r.reference_points.join(' to ')||'none selected'} | Feature: {r.points.join(' to ')||'none selected'}</p>
  <label>Reference length ({config.reference.unit}) <input value={r.reference_length} onChange={e=>update({reference_length:e.target.value,calibrated:false,readings:[],value:''})} inputMode="decimal"/></label>
  <button type="button" onClick={calibrate}>Calibrate reference</button>
  <p role="status">{r.calibrated?'Calibration set from your reference value.':'Calibration not set.'}</p>
  <label>Measurement operation <select value={r.mode} onChange={e=>update({mode:e.target.value,readings:[],value:''})}>
   <option value="distance">Straight distance</option><option value="horizontal_offset">Horizontal offset</option><option value="vertical_offset">Vertical offset</option><option value="polyline_length">Connected route length</option><option value="zoom_invariant_distance">Repeat distance at two zoom levels</option><option value="local_viewport_distance">Detail-view distance</option>
  </select></label>
  <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:12}}>
   <button type="button" onClick={()=>update({points:[],readings:[],value:''})}>Clear feature points</button>
   <button type="button" onClick={record}>Measure and record</button>
   <button type="button" onClick={()=>{onChange(JSON.stringify(initialMeasurement(config)));setSelecting('reference');}}>Reset measurement</button>
  </div>
  <label>Answer ({config.reference.unit}) <input value={r.value} onChange={e=>update({value:e.target.value})} inputMode="decimal"/></label>
  <ul aria-label="Recorded measurements">{r.readings.map((x,i)=><li key={i}>{x.points.join(' to ')} at {x.zoom*100}%: {x.value} {config.reference.unit}</li>)}</ul>
  {error&&<p role="alert" style={{color:'#ffb5a5'}}>{error}</p>}
  <details><summary>Coordinate alternative</summary><p>Use these coordinates with the reference value above. The same named point, calibration, operation, and recording controls work with a keyboard.</p><ul>{[...refs,...entries].map(([name,p])=><li key={name}>{name}: ({p[0]}, {p[1]}) model units</li>)}</ul></details>
 </fieldset>;
}
