import fs from 'node:fs';
const dir='curriculum/pvhs-level2-20261202';
const courses=JSON.parse(fs.readFileSync(dir+'/planners.json','utf8'));
const excluded=new Set(['number','date','module','task','evidence','outcomes','segments']);
const payload=courses.map(c=>{
 const common={};
 const fields=Object.keys(c.days[0]).filter(k=>!excluded.has(k));
 for(const k of fields)if(c.days.every(d=>d[k]===c.days[0][k]))common[k]=c.days[0][k];
 const days=c.days.map(d=>({number:d.number,date:d.date,outcomes:d.outcomes,...Object.fromEntries(fields.filter(k=>!(k in common)).map(k=>[k,d[k]]))}));
 const source=JSON.parse(fs.readFileSync(dir+'/source-'+c.code+'.json','utf8').replace(/^\uFEFF/,''));
 return {code:c.code,title:c.title,count:c.days.length,minutes:c.minutes,version:c.version,source:c.source,source_text:source.text,outcomes:c.outcomes,weights:c.weights,common,days};
});
fs.writeFileSync(dir+'/migration-payload.json',JSON.stringify(payload));
console.log('Payload bytes:',Buffer.byteLength(JSON.stringify(payload)));
