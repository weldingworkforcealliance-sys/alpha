'use strict';
const questions=JSON.parse(document.getElementById('activity-data').textContent);
const host=document.getElementById('questions'),form=document.getElementById('practice-form');
function elem(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
questions.forEach((q,index)=>{
 const block=elem('div',undefined,'practice-item'),fieldset=elem('fieldset'),legend=elem('legend',(index+1)+'. '+q.prompt);
 fieldset.append(legend);
 if(q.type==='choice'){
  const order=q.options.map((text,i)=>({text,i}));for(let j=0;j<index%order.length;j++)order.push(order.shift());
  order.forEach(o=>{const label=elem('label',undefined,'option'),input=document.createElement('input');input.type='radio';input.name=q.id;input.value=String(o.i);label.append(input,document.createTextNode(o.text));fieldset.append(label)});
 }else{
  const input=document.createElement(q.type==='open'?'textarea':'input');input.id=q.id;input.name=q.id;
  input.setAttribute('aria-label',q.prompt);input.setAttribute('aria-describedby','feedback-'+q.id);
  if(q.type==='numeric'){input.inputMode='decimal';input.autocomplete='off';fieldset.append(input,elem('span',q.unit,'unit'));fieldset.append(elem('p',q.tolerance===0?'Enter a whole-number count.':'Round to '+(q.decimalPlaces??2)+' decimal places when needed. Answer tolerance: ±'+q.tolerance+' '+q.unit+'.','small'))}else fieldset.append(input);
 }
 const feedback=elem('p',undefined,'feedback');feedback.id='feedback-'+q.id;fieldset.append(feedback);block.append(fieldset);host.append(block);
});
function parseNumber(raw){const s=String(raw).trim();if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s))return null;const n=Number(s);return Number.isFinite(n)?n:null}
function response(q){return q.type==='choice'?(form.querySelector('input[name="'+q.id+'"]:checked')?.value||''):form.elements.namedItem(q.id).value}
const evidenceIds=['documents','views','geometry','quantities','corrections','plan'];
function record(){return {version:1,module:'TECH105-M08',revision:'A',exported_at:new Date().toISOString(),submitted_to_ltg:false,practice_responses:Object.fromEntries(questions.map(q=>[q.id,response(q)])),evidence:Object.fromEntries(evidenceIds.map(id=>[id,document.getElementById('record-'+id).value])),attachments_included:false}}
const key='tech105-m08-local-v1',status=document.getElementById('save-status');
function save(){try{localStorage.setItem(key,JSON.stringify(record()));status.textContent='Draft saved in this browser only. Download a portable copy; this is not an LTG submission.'}catch{status.textContent='Browser saving is unavailable. Download your evidence to keep a copy.'}}
try{
 const data=JSON.parse(localStorage.getItem(key)||'null');
 if(data&&data.version===1){
  for(const q of questions){const v=data.practice_responses?.[q.id];if(typeof v!=='string')continue;
   if(q.type==='choice')for(const el of form.querySelectorAll('input[name="'+q.id+'"]'))el.checked=el.value===v;
   else form.elements.namedItem(q.id).value=v;
  }
  evidenceIds.forEach(id=>{const v=data.evidence?.[id];if(typeof v==='string')document.getElementById('record-'+id).value=v});
  status.textContent='Draft restored from this browser. It has not been submitted to LTG.';
 }
}catch{status.textContent='Saved draft unavailable. You can still work and download evidence.'}
form.addEventListener('input',e=>{const q=questions.find(q=>q.id===e.target.name);if(q){const f=document.getElementById('feedback-'+q.id);f.textContent='';f.className='feedback'}document.getElementById('score').textContent='Responses changed. Check again for updated feedback.';save()});
document.getElementById('evidence-fields').addEventListener('input',save);
document.getElementById('check').onclick=()=>{
 let correct=0,answered=0,written=0;
 const auto=questions.filter(q=>q.type!=='open').length;
 for(const q of questions){
  const value=response(q),f=document.getElementById('feedback-'+q.id);f.className='feedback';
  if(!value.trim()){f.textContent='Not answered yet.';continue}
  if(q.type==='open'){written++;f.textContent='Self-review criteria (not auto-scored): '+q.answer;continue}
  answered++;const n=parseNumber(value);
  const ok=q.type==='choice'?Number(value)===q.answer:n!==null&&(q.tolerance!==0||Number.isInteger(n))&&Math.abs(n-q.answer)<=q.tolerance+1e-10;
  correct+=Number(ok);f.classList.add(ok?'correct':'incorrect');
  f.textContent=(ok?'Correct. ':n===null&&q.type==='numeric'?'Enter a decimal number only in the shown unit. ':'Review this answer. ')+q.explanation;
  if(!ok&&q.remediation){const link=elem('a','Review this skill');link.href=q.remediation;f.append(document.createTextNode(' '),link)}
 }
 document.getElementById('score').textContent=correct+' / '+auto+' auto-scored checks correct; '+answered+' answered. '+written+' / 3 written responses entered; review these separately.';
 save();
};
document.getElementById('export').onclick=()=>{
 const data=record(),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=elem('a');a.href=url;a.download='TECH105-Module8-Review-Record.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status.textContent='Evidence download requested. Attach your drawing evidence separately and submit through the assigned classroom workflow.';
};
