import fs from 'node:fs';
import assert from 'node:assert/strict';
const source=JSON.parse(fs.readFileSync('curriculum/pvhs-level2-20261202/planners.json','utf8'));
const dir='curriculum/pccc-level2-20261202';fs.mkdirSync(dir,{recursive:true});
const payload=[];
for(const c of source){
 const fall=c.code<220,start=fall?'2026-11-09':'2027-02-03',end=fall?'2026-12-19':'2027-03-19',dates=[];
 for(let d=new Date(start+'T00:00:00Z');d<=new Date(end+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1)){
  const x=d.toISOString().slice(0,10);if(d.getUTCDay()>=1&&d.getUTCDay()<=4&&!(x>='2026-11-25'&&x<='2026-11-29'))dates.push(x);
 }
 assert.equal(dates.length,fall?22:26);
 const modules=[...new Set(c.days.map(d=>d.module))];assert.equal(modules.length,11);
 const days=[];
 for(const [i,m] of modules.entries()){
  const lessons=c.days.filter(d=>d.module===m),groups=fall||i<7?2:3;
  for(let j=0;j<groups;j++){
   const batch=lessons.slice(Math.floor(j*lessons.length/groups),Math.floor((j+1)*lessons.length/groups));
   days.push({number:days.length+1,date:dates[days.length],first:batch[0].number,last:batch.at(-1).number,title:m+' — '+(j+1)+'/'+groups,source_titles:batch.map(d=>d.title)});
  }
 }
 assert.equal(days.length,dates.length);
 assert.deepEqual(days.flatMap(d=>Array.from({length:d.last-d.first+1},(_,i)=>d.first+i)),c.days.map(d=>d.number));
 const minutes=[214,220].includes(c.code)?60:240;
 const course={code:c.code,title:c.title,version:'GENCO-PCCC-DAY-L2-20261202-v1',session:fall?'Fall 6B':'Spring 6A',start,end,block:fall?2:3,minutes,count:dates.length,days};payload.push(course);
 let md='# PCCC Day Level 2 — WLD '+c.code+'\n\n'+course.session+' '+start+'–'+end+'; '+days.length+' Monday–Thursday meetings, '+dates[0]+'–'+dates.at(-1)+'. '+minutes+' minutes per meeting.\n\nUses the same Genco syllabus and all '+c.days.length+' source lesson topics, grouped by module. This is a condensed sequence: reduce repeated attempts, not safety checks, required evidence or competency standards. Unmet performance stays pending. Contact hours differ from the PVHS version.\n\n';
 md+='## Syllabus outcomes\n\n'+c.outcomes.map(o=>'- CLO '+o.number+': '+o.text).join('\n')+'\n\nGrading factors: '+c.weights+'\n\n';
 for(const d of days){
  md+='## Day '+d.number+' — '+d.date+' — '+d.title+'\n\nSource lessons '+d.first+'–'+d.last+'. Daily minutes: '+(minutes===60?'5 readiness; 10 demonstration; 35 guided/independent practice; 5 evidence review; 5 closeout.':'10 readiness; 25 demonstration; 175 guided/independent practice; 20 evidence review; 10 closeout.')+'\n\n';
  for(const s of c.days.slice(d.first-1,d.last)){
   md+='### '+s.title+'\n\n';
   for(const f of ['objective','instructor_prep','safety_focus','demonstration','guided_practice','independent_practice','evidence_check_for_understanding','assessment','record_link_expectation'])md+='**'+f.replaceAll('_',' ')+':** '+s[f]+'\n\n';
  }
 }
 fs.writeFileSync(dir+'/WLD'+c.code+'-planner.md',md.trimEnd()+'\n');
}
fs.writeFileSync(dir+'/schedule.json',JSON.stringify(payload,null,2)+'\n');
const fields=Object.keys(source[0].days[0]).filter(k=>!['number','date','module','task','evidence','outcomes','segments'].includes(k));
let sql=fs.readFileSync('scripts/pccc-level2-migration.sql.template','utf8');
sql=sql.replace('__PAYLOAD__',JSON.stringify(payload)).replaceAll('__FIELDS__',fields.join(',')).replaceAll('__RECORD_FIELDS__',fields.map(f=>'rec.'+f).join(',')).replaceAll('__FIELD_ARRAY__',fields.map(f=>"'"+f+"'").join(','));
const file=fs.readdirSync('supabase/migrations').find(n=>n.endsWith('_pccc_day_level2_college_planners.sql'));assert.ok(file);
fs.writeFileSync('supabase/migrations/'+file,sql);
console.log(JSON.stringify(payload.map(c=>({course:c.code,meetings:c.count,first:c.days[0].date,last:c.days.at(-1).date,minutes:c.minutes})),null,2));
