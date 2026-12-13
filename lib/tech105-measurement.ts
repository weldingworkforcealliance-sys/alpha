export type Point = [number, number];
export type MeasurementConfig = {
 kind: 'measurement'; asset_id: string; viewport_id: string;
 points: Record<string, Point>;
 reference: {endpoints: Record<string, Point>; actual_length: number; unit: string};
};
export type Reading = {points: string[]; mode: string; zoom: number; value: string};
export type MeasurementResponse = {
 value: string; viewport_id: string; unit: string; reference_points: string[];
 reference_length: string; points: string[]; mode: string; readings: Reading[];
 zoom: number; calibrated: boolean;
};
export function parseNumber(value: string): number | null {
 const s=value.trim(); if(s.length>100)return null;
 if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)){const v=Number(s);return Number.isFinite(v)?v:null;}
 const m=s.match(/^([+-]?)(\d+)\s+(\d+)\/(\d+)$/),f=s.match(/^([+-]?\d+)\/(\d+)$/);
 if(m&&Number(m[4])!==0){const n=(Number(m[2])+Number(m[3])/Number(m[4]))*(m[1]==='-'?-1:1);return Number.isFinite(n)?n:null;}
 if(f&&Number(f[2])!==0){const n=Number(f[1])/Number(f[2]);return Number.isFinite(n)?n:null;}
 return null;
}
export function initialMeasurement(config: MeasurementConfig): MeasurementResponse {
 return {value:'',viewport_id:config.viewport_id,unit:config.reference.unit,reference_points:[],reference_length:'',points:[],mode:'distance',readings:[],zoom:1,calibrated:false};
}
export function readMeasurement(raw: string, config: MeasurementConfig): MeasurementResponse {
 try {
  const p=JSON.parse(raw) as Partial<MeasurementResponse>|null;
  if(p&&p.viewport_id===config.viewport_id&&typeof p.value==='string'&&typeof p.reference_length==='string'&&
   typeof p.unit==='string'&&typeof p.mode==='string'&&typeof p.calibrated==='boolean'&&
   isStrings(p.points)&&isStrings(p.reference_points)&&Array.isArray(p.readings)&&p.readings.every(isReading)&&
   typeof p.zoom==='number'&&Number.isFinite(p.zoom)&&p.zoom>=.5&&p.zoom<=3)return p as MeasurementResponse;
 }catch{/* A damaged local response must not crash the controls. */}
 return initialMeasurement(config);
}
export function measure(config: MeasurementConfig,r: MeasurementResponse): number {
 if(!r.calibrated||r.reference_points.length!==2||new Set(r.reference_points).size!==2||!r.reference_points.every(name=>Object.hasOwn(config.reference.endpoints,name)))throw new Error('Select R0 and R1 and calibrate first.');
 const known=parseNumber(r.reference_length);if(known===null||known<=0)throw new Error('Enter a positive reference length.');
 if(r.points.length<2)throw new Error('Select at least two drawing points.');
 if(r.mode!=='polyline_length'&&r.points.length!==2)throw new Error('This operation requires exactly two points.');
 const ref=Object.values(config.reference.endpoints);
 const referenceDistance=ref.length===2?Math.hypot(ref[0][0]-ref[1][0],ref[0][1]-ref[1][1]):0;
 if(!Number.isFinite(referenceDistance)||referenceDistance<=0)throw new Error('This drawing needs a valid calibration reference. Contact your instructor.');
 const factor=known/referenceDistance;
 let length=0;
 for(let i=1;i<r.points.length;i++){
  const a=config.points[r.points[i-1]],b=config.points[r.points[i]];
  if(!a||!b)throw new Error('Select points from this drawing.');
  length+=r.mode==='horizontal_offset'?Math.abs(a[0]-b[0]):r.mode==='vertical_offset'?Math.abs(a[1]-b[1]):Math.hypot(a[0]-b[0],a[1]-b[1]);
 }
 return length*factor;
}

function isStrings(value:unknown):value is string[]{
 return Array.isArray(value)&&value.every(item=>typeof item==='string');
}

function isReading(value:unknown):value is Reading{
 if(!value||typeof value!=='object')return false;
 const reading=value as Partial<Reading>;
 return isStrings(reading.points)&&typeof reading.mode==='string'&&typeof reading.value==='string'&&
  typeof reading.zoom==='number'&&Number.isFinite(reading.zoom)&&reading.zoom>0;
}

export function formatMeasurementAnswer(raw:string):string{
 try{
  const value=JSON.parse(raw) as Partial<MeasurementResponse>|null;
  if(value&&typeof value.value==='string'&&isStrings(value.points)&&Array.isArray(value.readings)&&value.readings.every(isReading)){
   const unit=typeof value.unit==='string'?value.unit:'';
   const reference=typeof value.reference_length==='string'?value.reference_length:'';
   const readings=value.readings.map(reading=>`${reading.zoom*100}%: ${reading.value}`).join('; ');
   return `${value.value} ${unit} | Points: ${value.points.join(' to ')} | Reference: ${reference} ${unit} | Recorded: ${readings}`;
  }
 }catch{/* Ordinary MC and text responses remain unchanged. */}
 return raw;
}
