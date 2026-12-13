'use client';
import {useEffect,useRef,useState} from 'react';
import {getSupabase} from '@/lib/supabase-browser';
import {tech105GradedStorageKey,type Tech105StudentAssessment,type Tech105GradedReceipt,type Tech105GradedSaved} from '@/lib/tech105-assessment';
import {buildTech105ResponseExport} from '@/lib/tech105-response-export';
import {sameAnswerMap} from '@/lib/tech105-answer-map';
import '../assessment.css';
type Draft={token:string;studentId:string;revision:number;answers:Record<string,string>;dirty:boolean};
const message=(error:unknown)=>error instanceof Error?error.message:'Unable to reach the classroom. Your device copy is retained.';
export default function GradedAssessment({code}:{code:string}){
 const [supabase]=useState(getSupabase),[assessment,setAssessment]=useState<Tech105StudentAssessment|null>(null);
 const [ready,setReady]=useState(false),[started,setStarted]=useState(false),[busy,setBusy]=useState(false);
 const [studentId,setStudentId]=useState(''),[answers,setAnswers]=useState<Record<string,string>>({});
 const [receipt,setReceipt]=useState<Tech105GradedReceipt|null>(null),[conflict,setConflict]=useState<Tech105GradedSaved|null>(null);
 const [error,setError]=useState(''),[storageWarning,setStorageWarning]=useState(''),[status,setStatus]=useState('Not started'),[confirming,setConfirming]=useState(false);
 const draft=useRef<Draft>({token:'',studentId:'',revision:0,answers:{},dirty:false});
 const opened=useRef(false),paused=useRef(false),submitted=useRef(false),inFlight=useRef<Promise<void>|null>(null);
 const storageKey=tech105GradedStorageKey(code);
 const persist=()=>{try{localStorage.setItem(storageKey,JSON.stringify(draft.current));}catch{setStorageWarning('This browser cannot keep a recovery copy. Keep this tab open until submission is confirmed.');}};
 const openRpc=async()=>{const {data,error:e}=await supabase.rpc('open_tech105_graded_attempt',{p_join_code:code,p_token:draft.current.token,p_external_student_id:draft.current.studentId});if(e)throw new Error(e.message);return data as Tech105GradedSaved;};
 const receive=(saved:Tech105GradedSaved)=>{if(saved.receipt){submitted.current=true;draft.current={...draft.current,answers:saved.answers,revision:saved.revision,dirty:false};setAnswers(saved.answers);if(saved.assessment)setAssessment(saved.assessment);setReceipt(saved.receipt);persist();return true;}return false;};
 useEffect(()=>{let alive=true;void(async()=>{
  try{const local=JSON.parse(localStorage.getItem(storageKey)||'null') as Draft|null;if(local&&typeof local.token==='string'&&typeof local.studentId==='string'&&Number.isInteger(local.revision)&&local.answers){draft.current=local;setStudentId(local.studentId);setAnswers(local.answers);}}catch{setStorageWarning('The local recovery copy could not be read. Contact your instructor before starting another attempt.');}
  try{
   // A submitted receipt remains recoverable after the assignment closes.
   if(draft.current.token){const saved=await openRpc();if(!alive)return;if(receive(saved)){setReady(true);return;}}
  }catch{/* The assessment lookup below supplies the current availability message. */}
  try{const {data,error:e}=await supabase.rpc('get_tech105_graded_assessment',{p_join_code:code});if(!alive)return;if(e)throw new Error(e.message);setAssessment(data.assessment as Tech105StudentAssessment);}catch(e){if(alive)setError(message(e));}finally{if(alive)setReady(true);}
 })();return()=>{alive=false;};},[code]);
 const flush=():Promise<void>=>{
  if(inFlight.current)return inFlight.current;
  const operation=async()=>{while(opened.current&&!paused.current&&draft.current.dirty&&!submitted.current){
   const snapshot={...draft.current.answers};setStatus('Saving to classroom…');
   const {data,error:e}=await supabase.rpc('save_tech105_graded_attempt',{p_join_code:code,p_token:draft.current.token,p_revision:draft.current.revision,p_answers:snapshot});
   if(e){setStatus('Not saved to classroom · device copy retained');if(/CONFLICT/i.test(e.message))paused.current=true;throw new Error(e.message);}
   const saved=data as Tech105GradedSaved;if(receive(saved))return;
   draft.current.revision=saved.revision;draft.current.dirty=!sameAnswerMap(draft.current.answers,saved.answers);persist();setError('');setStatus(draft.current.dirty?'More changes to save…':'Saved to classroom');
  }};
  const promise=operation().finally(()=>{inFlight.current=null;});inFlight.current=promise;return promise;
 };
 useEffect(()=>{if(!started||receipt||conflict)return;const timer=setTimeout(()=>{void flush().catch(e=>setError(message(e)));},500);return()=>clearTimeout(timer);},[answers,started,receipt,conflict]);
 useEffect(()=>{const online=()=>{if(opened.current)void flush().catch(e=>setError(message(e)));};const leave=(e:BeforeUnloadEvent)=>{if(draft.current.dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('online',online);window.addEventListener('beforeunload',leave);return()=>{window.removeEventListener('online',online);window.removeEventListener('beforeunload',leave);};},[]);
 const resume=async()=>{
  setBusy(true);setError('');
  try{
   if(inFlight.current)await inFlight.current.catch(()=>{});
   if(draft.current.token&&draft.current.studentId!==studentId.trim())throw new Error('Use the student ID saved with this attempt. Contact your instructor to change students on this device.');
   draft.current={...draft.current,token:draft.current.token||crypto.randomUUID(),studentId:studentId.trim()};persist();
   const saved=await openRpc();if(receive(saved))return;opened.current=true;
   const different=!sameAnswerMap(draft.current.answers,saved.answers);
   if(draft.current.dirty&&different&&draft.current.revision!==saved.revision){paused.current=true;setConflict(saved);setStatus('Different saved versions need review');}
   else{if(!draft.current.dirty||!different){draft.current.answers=saved.answers;draft.current.dirty=false;setAnswers(saved.answers);}draft.current.revision=saved.revision;paused.current=false;setConflict(null);persist();setStatus(draft.current.dirty?'Saving recovered changes…':'Saved to classroom');await flush();}
   setStarted(true);
  }catch(e){setError(message(e));}finally{setBusy(false);}
 };
 const update=(key:string,value:string)=>{draft.current={...draft.current,answers:{...draft.current.answers,[key]:value},dirty:true};setAnswers(draft.current.answers);setStatus('Changes on this device · saving…');setConfirming(false);persist();};
 const useSaved=()=>{if(!conflict)return;draft.current={...draft.current,revision:conflict.revision,answers:conflict.answers,dirty:false};setAnswers(conflict.answers);paused.current=false;setConflict(null);setError('');setStatus('Classroom copy restored');persist();};
 const submit=async()=>{setBusy(true);setError('');try{
  if(paused.current)throw new Error('Resolve the saved-version conflict first.');await flush();
  const {data,error:e}=await supabase.rpc('submit_tech105_graded_attempt',{p_join_code:code,p_token:draft.current.token,p_revision:draft.current.revision});if(e)throw new Error(e.message);
  if(!receive(data as Tech105GradedSaved))throw new Error('Submission is not confirmed. Use Retry save / recover before trying again.');
 }catch(e){setError(message(e));}finally{setBusy(false);}};
 const answered=assessment?.questions.filter(q=>answers[q.key]?.trim()).length||0;
 const exportResponses=()=>{const url=URL.createObjectURL(new Blob([buildTech105ResponseExport(assessment,draft.current.studentId,draft.current.answers,receipt)],{type:'text/plain;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=`Blueprint-Responses-${assessment?.id||code}.txt`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <main className="tech105-course"><div className="wrap"><p className="meta">Blueprint Reading · Spring 2027</p>
  {(started||receipt)&&<button className="secondary" onClick={exportResponses}>Download response copy</button>}
  {!ready?<p role="status">Opening assessment…</p>:<>
   {storageWarning&&<p className="error" role="alert">{storageWarning}</p>}{error&&<p className="error" role="alert">{error}</p>}
   {receipt?<section className="panel" role="status"><h1>Assessment submitted</h1><p>{receipt.status==='released'?'Your instructor has released your score.':'Your work is awaiting instructor review.'}</p>{receipt.status==='released'&&receipt.score!==null?<><p>Score: {receipt.score}/{receipt.possible_score} ({receipt.percent}%)</p>{receipt.feedback&&<pre>{receipt.feedback}</pre>}</>:<p>No grade has been recorded for this submission yet.</p>}<>{receipt.status==='released'&&receipt.marks&&<details><summary>Question scores and feedback</summary>{Object.entries(receipt.marks).map(([key,mark])=><div key={key}><h2>Question {assessment?.questions.find(q=>q.key===key)?.number||key}</h2><p>Score: {mark.score}</p>{mark.feedback&&<pre>{mark.feedback}</pre>}</div>)}</details>}</><p>Receipt: {receipt.submission_id}</p><p>Submitted: {new Date(receipt.submitted_at).toLocaleString()}</p><button disabled={busy} onClick={resume}>Check for released score</button></section>:
   !assessment?<section className="panel"><h1>Assessment unavailable</h1><p>Contact your instructor about this class code. Saved work remains on this device.</p>{draft.current.token&&<button disabled={busy} onClick={resume}>Recover submission receipt</button>}<p><a href="/tech105/join">Enter a class code</a></p></section>:<>
    <h1>{assessment.title}</h1><p>{assessment.points} points · {assessment.courseWeightPercent}% of course grade</p>
    <section className="panel"><h2>Instructions</h2>{assessment.instructions.map((line,i)=><p className="instructions" key={i}>{line}</p>)}<p>The response copy includes your typed answers and references. It does not embed drawing files or paper annotations. Where the task allows an accessible feature or reference table, enter that table in your typed response.</p></section>
    {!started?<section className="panel"><h2>Start or resume</h2><p>Enter your school student ID exactly as it appears on the course roster.</p><label>Student ID<input autoComplete="off" maxLength={80} value={studentId} onChange={e=>setStudentId(e.target.value)}/></label><button disabled={busy||!studentId.trim()} onClick={resume}>{busy?'Opening…':draft.current.token?'Resume saved attempt':'Begin assessment'}</button><p className="muted">Responses save automatically. Keep this browser available to recover your work and view your released score.</p></section>:<>
     <div className="toolbar sticky" style={{top:process.env.NEXT_PUBLIC_DEPLOYMENT_ENV==='staging'?40:0}}><span>{answered}/{assessment.questions.length} answered</span><span role="status" aria-live="polite">{status}</span><button className="secondary" disabled={busy} onClick={resume}>Retry save / recover</button></div>
     {conflict&&<section className="panel" role="alert"><h2>A newer classroom copy exists</h2><p>Saving is paused. Review both versions before replacing your local answers.</p><details><summary>Compare saved answers</summary>{assessment.questions.map(q=><div key={q.key}><h3>Question {q.number}</h3><p>On this device</p><pre>{answers[q.key]||'(blank)'}</pre><p>Classroom copy</p><pre>{conflict.answers[q.key]||'(blank)'}</pre></div>)}</details><button onClick={useSaved}>Replace local answers with classroom copy</button></section>}
     {assessment.sheets.length>0&&<section className="panel"><h2>Drawing sheets</h2>{assessment.sheets.map(sheet=><details key={sheet.key}><summary>{sheet.key} · {sheet.title}</summary><a href={sheet.image_url} target="_blank" rel="noreferrer">Open full-size drawing</a><img className="drawing" src={sheet.image_url} alt={sheet.alt}/></details>)}</section>}
     {assessment.questions.map(q=><fieldset className="panel" key={q.key}><legend>Question {q.number} · {q.points} points</legend>{q.section&&<p className="meta">{q.section}</p>}<p className="instructions">{q.text}</p>{q.type==='mc'&&q.options?Object.entries(q.options).map(([key,value])=><label className="option" key={key}><input type="radio" name={q.key} value={key} checked={answers[q.key]===key} disabled={busy||!!conflict} onChange={()=>update(q.key,key)}/> {key}. {value}</label>):<label>Your response to question {q.number}<textarea value={answers[q.key]||''} maxLength={20000} disabled={busy||!!conflict} onChange={e=>update(q.key,e.target.value)}/></label>}</fieldset>)}
     <section className="panel"><h2>Submit your work</h2><p>{answered}/{assessment.questions.length} questions contain a response. Review your calculations, units, and drawing references before submitting.</p>{confirming?<><p>Submission locks your responses for instructor review.</p><div className="toolbar"><button disabled={busy||!!conflict} onClick={submit}>{busy?'Submitting…':'Confirm submission'}</button><button className="secondary" disabled={busy} onClick={()=>setConfirming(false)}>Keep reviewing</button></div></>:<button disabled={busy||!!conflict} onClick={()=>setConfirming(true)}>Review submission</button>}</section>
    </>}
   </>}
  </>}
 </div></main>;
}
