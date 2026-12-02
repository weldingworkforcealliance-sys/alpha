import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir='curriculum/pvhs-level2-20261202';
const seq=JSON.parse(fs.readFileSync(dir+'/lesson-sequence.json','utf8'));
const version='GENCO-PVHS-L2-20261202-v1';
const metadata={
214:{days:54,minutes:60,title:'Pipe Preparation, Welding and Fit-Up',safety:3,documentation:4,paired:215,quiz:[20],criteria:['Preparation dimensions against assigned joint detail','Alignment and tack quality','Accurate fit-up/settings log'],materials:'Identified pipe samples; approved joint detail and WPS; measuring tools and gauges; supported stands and fixtures; authorized cutting/grinding and tacking equipment.',hazard:'Secure pipe against rolling. Control pinch points, sharp edges, sparks and hot metal. Use approved guards and handling methods.',weights:'Knowledge checks 25%; preparation/fit-up/tacking practicals 40%; final practical and documentation 25%; attendance/safety/conduct 10%.'},
215:{days:54,minutes:120,title:'Advanced GMAW, FCAW and GTAW on Plate',safety:null,documentation:3,paired:214,quiz:[10,25,40,50],criteria:['Process setup and WPS compliance','Technique and visible result against assigned criteria','Inspection and correction evidence','Traceable settings and process packet'],materials:'Assigned GMAW/FCAW/GTAW equipment; compatible wire/filler and shielding as specified; approved plate coupons, WPS and gauges; cleaning tools and labeled evidence storage.',hazard:'Confirm process, polarity, filler/wire and shielding from the actual WPS. Verify ventilation, arc screens and hot-metal controls. Confirm FCAW wire type before deciding whether shielding gas is required.',weights:'Knowledge 25%; process performance 40%; inspection/testing and documentation 15%; capstone quality/completion 10%; attendance/safety/conduct 10%.'},
220:{days:55,minutes:60,title:'Capstone Fabrication and Documentation Packet',safety:5,documentation:3,paired:250,quiz:[20,40],criteria:['Approved workflow and drawing/WPS discipline','Fit-up, fabrication and measured conformity','Traceable and complete job packet','Documented correction and completion status'],materials:'Instructor-assigned capstone drawing; bill of materials and identified stock; approved WPS; available authorized cutting/welding equipment and fixtures; measuring tools and job packet.',hazard:'Review support, restraint and handling before moving assemblies. Keep cutting and welding within current equipment authorization. Stop for unstable fixtures, damaged equipment or unclear acceptance requirements.',weights:'Knowledge 25%; component/coupon performance 40%; inspection/testing and documentation 15%; capstone quality/completion 10%; attendance/safety/conduct 10%.'},
250:{days:55,minutes:120,title:'Inspection Fundamentals and Destructive Testing',safety:4,documentation:3,paired:220,quiz:[20,40],criteria:['Inspection observations and criterion-based disposition','Safe execution or accurate observation of authorized testing','Traceable interpretation and limitations','Evidence-supported corrective-action report'],materials:'Identified coupons/build records; applicable acceptance references; suitable inspection gauges; program-approved test fixtures and SOPs; prepared macro samples when chemical testing is unavailable.',hazard:'Only trained, authorized personnel operate test equipment under the approved SOP. Maintain guarding and exclusion zones for stored energy and fragments. Macroetch requires the institutional chemical SOP, SDS, supervision and waste controls; use prepared specimens if these are unavailable.',weights:'Knowledge 20%; destructive-testing labs 40%; inspection reports/corrective action 20%; final practical/testing 10%; attendance/safety/conduct 10%.'}
};
function dates(code){
 const start=code<220?'2026-12-07':'2027-03-05',end=code<220?'2027-03-04':'2027-06-07',out=[];
 for(let d=new Date(start+'T00:00:00Z');d.toISOString().slice(0,10)<=end;d.setUTCDate(d.getUTCDate()+1)){
  const x=d.toISOString().slice(0,10),w=d.getUTCDay();
  const closed=code<220?(x>='2026-12-24'&&x<='2027-01-01')||['2027-01-18','2027-02-15','2027-02-16'].includes(x):(x>='2027-03-22'&&x<='2027-04-02')||['2027-03-09','2027-05-31'].includes(x);
  if(w>0&&w<6&&!closed)out.push(x);
 }return out;
}
const courses=[];
for(const [code,modules] of Object.entries(seq)){
 const m=metadata[code],source=JSON.parse(fs.readFileSync(dir+'/source-'+code+'.json','utf8').replace(/^\uFEFF/,'')),schedule=dates(+code);
 const outcomeText=source.text.slice(source.text.indexOf('CLO 1:'),source.text.indexOf('Means of Course Assessment'));
 const outcomes=[...outcomeText.matchAll(/CLO (\d+):\s*(.*?)(?=CLO \d+:|\n\*|$)/gs)].map(x=>({number:+x[1],text:x[2].trim()}));
 assert.equal(outcomes.length,+code===220?5:4);
 const course={code:+code,...m,version,source:{filename:source.filename,sha256:source.sha256},outcomes,days:[]};
 let number=0;
 for(const [primary,module,rows] of modules){
  for(const row of rows.split('\n')){
   const [title,task,evidence]=row.split('|');assert.ok(title&&task&&evidence);
   number++;
   const id='WLD'+code+'-D'+String(number).padStart(2,'0');
   const safety='Verify prerequisite readiness, required PPE, ventilation, fire controls, tool condition and instructor release. '+m.hazard;
   const checks='Check '+evidence.toLowerCase()+' against the named drawing, WPS or approved task criteria. Verify actual measurements/observations, identification and one justified next action. Leave unobserved performance pending.';
   const assessment=(m.quiz.includes(number)?'Scheduled knowledge check: explain the controlling requirements, identify a stop condition and justify a decision using today’s evidence. Record responses and corrections. ':number>=51?'Final assessment/reassessment: ': 'Formative evidence check: ')+evidence+'. Score only observed work using: '+m.criteria.join('; ')+'. Rate each applicable criterion 0–4: 4 independent and complete; 3 meets criteria with a minor prompt; 2 partial with repeated coaching; 1 major gaps in an observed attempt; 0 observed attempt does not meet the criterion. Missing evidence is pending, not zero. Percentage = earned / applicable possible points × 100. Safety release is separate from the score.';
   const d={number,date:schedule[number-1],module,title,task,evidence,outcomes:[...new Set([primary,m.safety,m.documentation].filter(Boolean))],
    objective:task+'. Demonstrate the result by submitting '+evidence.toLowerCase()+'.',
    instructor_prep:'Review prior evidence and unresolved holds. Stage '+evidence.toLowerCase()+' template and a relevant example. Confirm the controlling reference, equipment availability and task criteria before student work.',
    safety_focus:safety,
    opening_review:'Review the previous hold/release, identify today’s goal ('+title+'), and explain the controlling requirement before starting.',
    demonstration:'Model the critical step in this task: '+task+'. Show a conforming example and one common error, then demonstrate the inspection or record needed to distinguish them.',
    guided_practice:'Work through the first attempt with instructor checkpoints: '+task+'. Stop before an irreversible operation for the required release. Record the baseline before making a correction.',
    independent_practice:'Complete or repeat the released task with reduced prompting. Produce '+evidence.toLowerCase()+', label the actual work and explain any deviation. Do not advance to a new process or test without release.',
    instructor_checks:checks,assessment,
    common_problems:'Watch for missing reference revisions, lost sample identity, unsupported acceptance decisions and unrecorded changes. Stop unsafe work; return to the last verified step and collect a new linked attempt.',
    teaching_tips:'Coach one observable correction at a time. Reduce repetitions to fit the block, preserving inspection, documentation and safe shutdown.',
    materials_equipment:m.materials,
    corresponding_application:'Coordinate with WLD '+m.paired+'. Keep this course’s evidence and scores separate; transfer only identified work with its review status and remaining holds.',
    evidence_check_for_understanding:evidence,
    weekly_coaching_focus:module,
    coaching_focus:'Explain the requirement, show the evidence, and justify the next action.',
    if_students_struggle:'Reduce the task to its first unmet requirement, demonstrate that step and reassess a fresh attempt. Retain the original evidence and record the prompt provided.',
    keep_momentum:'After required evidence is reviewed, demonstrate repeatability or compare another approved example within current authorization.',
    aws_alignment:'Supports the AWS SENSE Level II scope stated in the supplied syllabus; no claim of AWS approval, qualification or certification.',
    safety_gate:'Instructor release is required for live equipment and testing. An incomplete safety check stops the operation.',
    procedure_variable_focus:'Record only actual variables from the assigned WPS/SOP and authorized task; do not infer settings from this planner.',
    evidence_type:id,
    inspection_acceptance_focus:checks,
    focused_retry:'Link the new attempt to the original, state the correction and record the reinspection result.',
    record_link_expectation:id+': student, section, actual date, sample/build ID, drawing/WPS/SOP revision, required criterion, actual measurement or observation, settings where applicable, evidence location, correction and previous attempt ID, instructor review, and explicit hold/release scope.',
    qualification_guardrail:'Lesson completion and elapsed time do not establish competence, test acceptance or certification. Actual attendance and marks must be recorded by authorized staff.'};
   const durations=m.minutes===60?[5,10,35,5,5]:[10,15,75,10,10];
   const fields=['opening_review','demonstration','guided_practice','assessment','record_link_expectation'];
   const types=['opening','demonstration','guided_practice','assessment','closure'];
   const titles=['Readiness and target','Focused demonstration','Guided and independent work','Evidence review','Safe closeout and next step'];
   let start=0;
   d.segments=durations.map((minutes,i)=>{const seg={sequence:i+1,type:types[i],title:titles[i],minutes,start,end:start+minutes,instructor:i===4?'Supervise shutdown, tool accountability and cleanup; review evidence identity and carry unfinished work forward as a hold.':d[fields[i]],student:i===2?d.guided_practice+' '+d.independent_practice:i===4?'Label and store evidence, safely reset the work area and record the next action.':i===3?'Submit '+evidence.toLowerCase()+' and explain the actual result.':i===0?'Identify the task, reference and hazards; show readiness before work.':'Explain the demonstrated requirement and identify the first inspection point.'};start+=minutes;return seg;});
   course.days.push(d);
  }
 }
 assert.equal(course.days.length,m.days);assert.equal(schedule.length,m.days);
 assert.equal(new Set(course.days.map(d=>d.title)).size,m.days);
 assert.ok(course.days.every(d=>d.segments.at(-1).end===m.minutes&&d.outcomes.every(n=>outcomes.some(o=>o.number===n))));
 courses.push(course);
}
fs.writeFileSync(dir+'/planners.json',JSON.stringify(courses,null,2)+'\n');
for(const c of courses){
 let md='# WLD '+c.code+' '+c.title+'\n\n'+c.days.length+' instructional days, '+c.days[0].date+' through '+c.days.at(-1).date+'. Daily block: '+c.minutes+' minutes.\n\nSource: '+c.source.filename+'; SHA-256 '+c.source.sha256+'. Daily sequencing and teaching activities are authored from the supplied syllabus, not quoted as preexisting day plans.\n\nGrading factors: '+c.weights+'\n\n';
 md+='## Course outcomes\n\n'+c.outcomes.map(o=>'- CLO '+o.number+': '+o.text).join('\n')+'\n\n';
 for(const d of c.days){md+='## Day '+d.number+' '+d.title+'\n\nDate: '+d.date+' | Focus: '+d.module+' | Outcomes: '+d.outcomes.map(n=>'CLO '+n).join(', ')+'\n\n';
 for(const [label,key] of [['Objective','objective'],['Preparation','instructor_prep'],['Safety','safety_focus'],['Demonstration','demonstration'],['Guided practice','guided_practice'],['Independent work','independent_practice'],['Evidence','evidence_check_for_understanding'],['Assessment','assessment'],['If students struggle','if_students_struggle'],['Record','record_link_expectation']])md+='**'+label+':** '+d[key]+'\n\n';
 md+='| Minutes | Segment |\n|---|---|\n'+d.segments.map(s=>'| '+s.start+'–'+s.end+' | '+s.title+' |').join('\n')+'\n\n';}
 fs.writeFileSync(dir+'/WLD'+c.code+'-instructional-planner.md',md.trimEnd()+'\n');
}
console.log(JSON.stringify(courses.map(c=>({course:c.code,days:c.days.length,start:c.days[0].date,end:c.days.at(-1).date,minutes:c.minutes,outcomes:c.outcomes.length})),null,2));
