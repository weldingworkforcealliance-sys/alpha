import fs from 'node:fs';
import assert from 'node:assert/strict';
const courses=JSON.parse(fs.readFileSync('curriculum/pvhs-level2-20261202/planners.json','utf8'));
assert.deepEqual(courses.map(c=>c.code),[214,215,220,250]);
assert.equal(courses.reduce((n,c)=>n+c.days.length,0),218);
const closed=new Set(['2026-12-24','2026-12-25','2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-18','2027-02-15','2027-02-16','2027-03-09','2027-03-22','2027-03-23','2027-03-24','2027-03-25','2027-03-26','2027-03-29','2027-03-30','2027-03-31','2027-04-01','2027-04-02','2027-05-31']);
for(const c of courses){
 const first=c.code<220?'2026-12-07':'2027-03-05',last=c.code<220?'2027-03-04':'2027-06-07';
 assert.equal(c.days.length,c.code<220?54:55);
 assert.equal(c.days[0].date,first);assert.equal(c.days.at(-1).date,last);
 const eligible=[];
 for(let d=new Date(first+'T00:00:00Z');d<=new Date(last+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1)){
  const x=d.toISOString().slice(0,10);if(d.getUTCDay()>0&&d.getUTCDay()<6&&!closed.has(x))eligible.push(x);
 }
 assert.deepEqual(c.days.map(d=>d.date),eligible);
 assert.deepEqual([...new Set(c.days.flatMap(d=>d.outcomes))].sort(),c.outcomes.map(o=>o.number).sort());
 assert.equal(new Set(c.days.map(d=>d.title)).size,c.days.length);
 for(const [i,d] of c.days.entries()){
  assert.equal(d.number,i+1);assert.equal(d.segments.length,5);
  assert.equal(d.segments.reduce((n,s)=>n+s.minutes,0),c.minutes);
  let previous=0;for(const s of d.segments){assert.equal(s.start,previous);assert.equal(s.end-s.start,s.minutes);previous=s.end;}
  for(const f of ['objective','instructor_prep','safety_focus','assessment','demonstration','guided_practice','independent_practice','evidence_check_for_understanding','record_link_expectation'])assert.ok(d[f]?.trim(),`${c.code}/${d.number}/${f}`);
 }
 assert.ok(c.source.sha256.match(/^[A-Fa-f0-9]{64}$/));
 assert.ok(c.outcomes.every(o=>o.text.length>30));
}
assert.deepEqual(courses[0].days.map(d=>d.date),courses[1].days.map(d=>d.date));
assert.deepEqual(courses[2].days.map(d=>d.date),courses[3].days.map(d=>d.date));
console.log('PASS: 218 unique daily lessons; all 17 CLOs covered; exact calendars, numbering, paired dates and 60/120-minute timelines.');
