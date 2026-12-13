'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {getSupabase} from '@/lib/supabase-browser';
import {type MeasurementConfig,readMeasurement} from '@/lib/tech105-measurement';
import {sameAnswerMap} from '@/lib/tech105-answer-map';
import BlueprintMeasurement from './BlueprintMeasurement';
type Question={key:string;number:number;text:string;domain:string;type:'mc'|'text';options:Record<string,string>|null;interaction?:MeasurementConfig|{kind:'numeric'}|null};
type Info={session_id:string;assessment_title:string;instructions:string|null;reference_title?:string|null;reference_image_url?:string|null;reference_body?:string|null;reference_assets?:Array<{key:string;title:string;image_url:string;notes?:string|null}>};
type Receipt={submission_id:string;submitted_at:string;score_visible:boolean;score?:number;possible_score?:number;percent?:number};
type Draft={token:string;name:string;studentId:string;revision:number;answers:Record<string,string>;dirty:boolean;receipt?:Receipt|null};
type Saved={revision:number;answers:Record<string,string>;saved_at:string;receipt:Receipt|null};
const styles=String.raw`
.tech105{min-height:100vh;background:#0c131b;color:#e4edf5;padding:28px 18px;font:16px/1.5 Arial,sans-serif}
.tech105 .wrap{max-width:960px;margin:auto}.tech105 h1{font-size:28px;line-height:1.2}.tech105 h2{font-size:19px}.tech105 .panel{background:#14202b;border:1px solid #415261;border-radius:10px;padding:22px;margin:16px 0}
.tech105 input,.tech105 select{font:inherit;padding:10px;background:#091119;color:#fff;border:1px solid #81929e;border-radius:5px;max-width:100%;box-sizing:border-box}
.tech105 label{display:block;margin:12px 0}.tech105 label input:not([type=radio]){display:block;width:100%}.tech105 button{font:inherit;font-weight:600;background:#b9ef70;color:#16220b;padding:11px 16px;border:1px solid #b9ef70;border-radius:6px;cursor:pointer}
.tech105 button:disabled{opacity:.55;cursor:default}.tech105 button[aria-pressed=true]{outline:3px solid #fff;outline-offset:2px}.tech105 :focus-visible{outline:3px solid #ffd37b;outline-offset:3px}
.tech105 .meta{color:#b9ef70}.tech105 .muted{color:#bac9d4}.tech105 .error{color:#ffd0bd;border-left:3px solid #ff9566;padding:12px}.tech105 .option{padding:12px;border:1px solid #516573;border-radius:6px}
.tech105 .toolbar{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px}.tech105 .sticky{position:sticky;top:0;background:#14202b;border-bottom:1px solid #81929e;padding:12px;z-index:2}
.tech105 details{margin-top:16px}.tech105 summary{cursor:pointer}.tech105 legend{font-weight:bold}.tech105 fieldset p{max-width:70ch}
@media(max-width:600px){.tech105{padding:14px 8px}.tech105 .panel{padding:14px}.tech105 h1{font-size:23px}}
`;
function PracticeReferenceBody({body}:{body:string}){
 // Extract text and approved lesson links; never insert the supplied HTML into the page.
 const text=(value:string)=>value.replace(/<br\s*\/?\s*>|<\/(?:p|div|li)\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(amp|lt|gt|quot|apos|#39);/g,(_,entity:string)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",'#39':"'"}[entity]||''));
 const clean=body.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 const anchor=/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a\s*>/gi;
 const approved=/^\/courseware\/tech105\/spring-2027\/lessons\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.html(?:#[a-z0-9_-]+)?$/i;
 const parts:ReactNode[]=[];let cursor=0;let match:RegExpExecArray|null;
 while((match=anchor.exec(clean))!==null){
  parts.push(text(clean.slice(cursor,match.index)));
  const href=match[1]??match[2],label=text(match[3]);
  parts.push(approved.test(href)?<a key={'lesson-'+match.index} href={href} target="_blank" rel="noreferrer" style={{color:'#d6eeb8'}}>{label||'Open lesson reference'}</a>:label);
  cursor=anchor.lastIndex;
 }
 parts.push(text(clean.slice(cursor)));
 return <p style={{whiteSpace:'pre-wrap'}}>{parts}</p>;
}
function ReceiptView({receipt}:{receipt:Receipt}){return <section className="panel" role="status"><h1>Activity submitted</h1><p>Your instructor has your submission.</p>{receipt.score_visible?<p>Score: {receipt.score}/{receipt.possible_score} ({receipt.percent}%)</p>:<p>Your instructor controls score release.</p>}<p className="muted">Receipt: {receipt.submission_id}</p><p>Submitted: {new Date(receipt.submitted_at).toLocaleString()}</p></section>;}
export function Tech105Recovery({code,fallback,children}:{code:string;fallback:string;children?:ReactNode}){
 const [receipt,setReceipt]=useState<Receipt|null>(null),[message,setMessage]=useState(fallback);
 const [hasDraft,setHasDraft]=useState(false);
 useEffect(()=>{let alive=true;try{const saved=JSON.parse(localStorage.getItem('ltg-tech105-v2-'+code.toUpperCase())||'null') as Draft|null;if(!saved?.token)return;
  setHasDraft(true);
  void Promise.resolve(getSupabase().rpc('open_tech105_classroom_attempt',{p_join_code:code,p_token:saved.token,p_student_name:saved.name,p_student_id:saved.studentId})).then(({data,error}:{data:Saved|null;error:{message:string}|null})=>{if(!alive)return;if(data?.receipt)setReceipt(data.receipt);else if(error)setMessage(error.message);}).catch(()=>{if(alive)setMessage('Unable to reach the classroom. Your saved work remains on this device.');});
 }catch{/* A damaged draft cannot establish a valid receipt. */}return()=>{alive=false;};},[code]);
 if(!hasDraft&&children)return <>{children}</>;
 return <main className="tech105"><div className="wrap">{receipt?<ReceiptView receipt={receipt}/>:<section className="panel"><h1>Classroom unavailable</h1><p>{message}</p><p>Saved work has not been erased. Contact your instructor if the session has ended.</p></section>}</div><style>{styles}</style></main>;
}
export default function Tech105Assessment({code,info,questions}:{code:string;info:Info;questions:Question[]}){
 const [supabase]=useState(getSupabase);
 const key='ltg-tech105-v2-'+code.toUpperCase();
 const [name,setName]=useState(''),[studentId,setStudentId]=useState(''),[answers,setAnswers]=useState<Record<string,string>>({});
 const [ready,setReady]=useState(false),[started,setStarted]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState('Not started');
 const [error,setError]=useState(''),[receipt,setReceipt]=useState<Receipt|null>(null),[conflict,setConflict]=useState<Saved|null>(null),[storageWarning,setStorageWarning]=useState('');
 const draft=useRef<Draft>({token:'',name:'',studentId:'',revision:0,answers:{},dirty:false});
 const opened=useRef(false),paused=useRef(false),savedSignature=useRef<Record<string,string>>({}),inFlight=useRef<Promise<void>|null>(null);
 const persist=()=>{try{localStorage.setItem(key,JSON.stringify(draft.current));}catch{setStorageWarning('This browser cannot save a local recovery copy. Keep this tab open until submission is confirmed.');}};
 useEffect(()=>{try{const p=JSON.parse(localStorage.getItem(key)||'null');if(p&&typeof p.token==='string'&&p.answers&&typeof p.revision==='number'){draft.current=p;setName(p.name||'');setStudentId(p.studentId||'');setAnswers(p.answers);}}catch{setError('The local draft could not be read. Ask your instructor before starting another attempt.');}setReady(true);},[key]);
 const update=(question:string,value:string)=>{
  const next={...draft.current.answers,[question]:value};
  draft.current={...draft.current,answers:next,dirty:true};setAnswers(next);setStatus('Changes on this device - saving...');persist();
 };
 const flush=():Promise<void>=>{
  if(inFlight.current)return inFlight.current;
  const operation=async()=>{
   while(opened.current&&!paused.current&&draft.current.dirty&&!draft.current.receipt){
    const snapshot={...draft.current.answers};
    setStatus('Saving to classroom...');
    const {data,error:e}=await supabase.rpc('save_tech105_classroom_attempt',{p_join_code:code,p_token:draft.current.token,p_revision:draft.current.revision,p_answers:snapshot});
    if(e){setStatus('Not saved to classroom - local copy retained');if(e.message.includes('DRAFT_CONFLICT')){paused.current=true;setError(e.message);}throw new Error(e.message);}
    const result=data as Saved;
    if(result.receipt){draft.current.receipt=result.receipt;setReceipt(result.receipt);}
    draft.current.revision=result.revision;savedSignature.current=result.answers;
    draft.current.dirty=!sameAnswerMap(draft.current.answers,savedSignature.current);persist();
    setStatus(draft.current.dirty?'More changes to save...':'Saved to classroom');
   }
  };
  const promise=operation().finally(()=>{inFlight.current=null;});inFlight.current=promise;return promise;
 };
 useEffect(()=>{if(!started||receipt||conflict)return;const t=setTimeout(()=>{void flush().catch(e=>setError(e.message));},500);return()=>clearTimeout(t);},[answers,started,receipt,conflict]); // Responses are serialized by flush.
 useEffect(()=>{const online=()=>{if(opened.current)void flush().catch(e=>setError(e.message));};window.addEventListener('online',online);return()=>window.removeEventListener('online',online);},[]);
 useEffect(()=>{const leave=(e:BeforeUnloadEvent)=>{if(draft.current.dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',leave);return()=>window.removeEventListener('beforeunload',leave);},[]);
 const begin=async()=>{
  setBusy(true);setError('');
  try{
   if(draft.current.token&&(draft.current.name!==name.trim()||draft.current.studentId!==studentId.trim()))throw new Error('Use the saved name and student ID to resume this attempt. Ask your instructor before switching students on this device.');
   draft.current={...draft.current,token:draft.current.token||crypto.randomUUID(),name:name.trim(),studentId:studentId.trim()};persist();
   const {data,error:e}=await supabase.rpc('open_tech105_classroom_attempt',{p_join_code:code,p_token:draft.current.token,p_student_name:draft.current.name,p_student_id:draft.current.studentId});
   if(e)throw new Error(e.message);const saved=data as Saved;
   if(saved.receipt){draft.current.receipt=saved.receipt;setReceipt(saved.receipt);persist();return;}
   opened.current=true;savedSignature.current=saved.answers;
   const different=!sameAnswerMap(draft.current.answers,savedSignature.current);
   if(draft.current.dirty&&different&&draft.current.revision!==saved.revision){
    paused.current=true;setConflict(saved);setStatus('Different saved versions need review');
   }else{
    if(!draft.current.dirty||!different){draft.current.answers=saved.answers;draft.current.dirty=false;setAnswers(saved.answers);}
    draft.current.revision=saved.revision;setStatus(draft.current.dirty?'Local changes waiting to save':'Saved to classroom');persist();
   }
   setStarted(true);
  }catch(e){setError(e instanceof Error?e.message:'Unable to open this attempt.');}finally{setBusy(false);}
 };
 const useSaved=()=>{
  if(!conflict)return;draft.current={...draft.current,revision:conflict.revision,answers:conflict.answers,dirty:false};
  setAnswers(conflict.answers);savedSignature.current=conflict.answers;paused.current=false;setConflict(null);setError('');setStatus('Saved version restored');persist();
 };
 const recover=async()=>{setBusy(true);try{
  const {data,error:e}=await supabase.rpc('open_tech105_classroom_attempt',{p_join_code:code,p_token:draft.current.token,p_student_name:draft.current.name,p_student_id:draft.current.studentId});
  if(e)throw new Error(e.message);const saved=data as Saved;if(saved.receipt){setReceipt(saved.receipt);draft.current.receipt=saved.receipt;persist();return;}
  if(draft.current.dirty&&draft.current.revision!==saved.revision&&!sameAnswerMap(draft.current.answers,saved.answers)){paused.current=true;setConflict(saved);return;}
  if(!draft.current.dirty||sameAnswerMap(draft.current.answers,saved.answers)){
   draft.current.answers=saved.answers;draft.current.dirty=false;setAnswers(saved.answers);
  }
  draft.current.revision=saved.revision;savedSignature.current=saved.answers;paused.current=false;setConflict(null);persist();await flush();setStatus('Saved to classroom');setError('');
 }catch(e){setError(e instanceof Error?e.message:'Recovery failed.');}finally{setBusy(false);}};
 const answered=questions.filter(q=>{const raw=answers[q.key];if(!raw)return false;if(q.interaction?.kind==='measurement')return !!readMeasurement(raw,q.interaction).value;return !!raw.trim();}).length;
 const submit=async()=>{
  setBusy(true);setError('');
  try{
   if(paused.current)throw new Error('Resolve the saved-version conflict first.');
   for(const q of questions){
    const raw=draft.current.answers[q.key];
    if(!raw?.trim())throw new Error('Answer question '+q.number+' before submitting.');
    if(q.interaction?.kind==='measurement'){const r=readMeasurement(raw,q.interaction);if(!r.value.trim()||!r.calibrated||!r.readings.length)throw new Error('Calibrate and record question '+q.number+' before submitting.');}
   }
   await flush();
   const {data,error:e}=await supabase.rpc('submit_tech105_classroom_attempt',{p_join_code:code,p_token:draft.current.token,p_revision:draft.current.revision});
   if(e)throw new Error(e.message);const saved=data as Saved;if(!saved.receipt)throw new Error('Submission is not confirmed. Use Retry save / recover.');
   draft.current={...draft.current,revision:saved.revision,receipt:saved.receipt,dirty:false};persist();setReceipt(saved.receipt);setStatus('Submission confirmed');
  }catch(e){setError(e instanceof Error?e.message:'Submission is not confirmed. Retry to recover the receipt.');}finally{setBusy(false);}
 };
 if(!ready)return <main className="tech105"><p>Opening classroom...</p><style>{styles}</style></main>;
 return <main className="tech105"><div className="wrap">
  <p className="meta">TECH 105 | Live Classroom {process.env.NEXT_PUBLIC_DEPLOYMENT_ENV==='staging'?'| Staging':''}</p>
  {receipt?<ReceiptView receipt={receipt}/>:<>
   <h1>{info.assessment_title}</h1><p>{info.instructions}</p>
   {storageWarning&&<p role="alert" className="error">{storageWarning}</p>}
   {error&&<p role="alert" className="error">{error}</p>}
   {!started?<section className="panel"><h2>Join your live activity</h2><p>Use your own name and school student ID. Your responses are sent to your instructor.</p><label>Student name<input value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/></label><label>Student ID<input value={studentId} onChange={e=>setStudentId(e.target.value)}/></label><button onClick={begin} disabled={busy||name.trim().length<2||!studentId.trim()}>{busy?'Opening...':draft.current.token?'Resume saved attempt':'Begin activity'}</button><p className="muted">After starting, answers save to this classroom and a recovery copy stays on this browser.</p></section>:<>
    <div className="toolbar sticky" style={{top:process.env.NEXT_PUBLIC_DEPLOYMENT_ENV==='staging'?40:0}}><span>{answered}/{questions.length} answered</span><span role="status" aria-live="polite">{status}</span><button disabled={busy} onClick={recover}>Retry save / recover</button></div>
    {conflict&&<section className="panel" role="alert"><h2>A newer classroom copy exists</h2><p>Your device has {Object.keys(draft.current.answers).length} response entries; the classroom has {Object.keys(conflict.answers).length}. Saving is paused so neither version is overwritten.</p><p>Review your visible local answers before replacing them.</p><button onClick={useSaved}>Replace local answers with classroom copy</button></section>}
    {(info.reference_body||info.reference_image_url||info.reference_assets?.length)&&<section className="panel"><h2>{info.reference_title||'Drawing references'}</h2>{info.reference_body&&<PracticeReferenceBody body={info.reference_body}/>} {(info.reference_assets?.length?info.reference_assets:info.reference_image_url?[{key:'reference',title:info.reference_title||'Drawing',image_url:info.reference_image_url}]:[]).map(asset=><details key={asset.key}><summary>{asset.key} · {asset.title}</summary><a href={asset.image_url} target="_blank" rel="noreferrer" style={{color:'#d6eeb8'}}>Open full-size drawing</a><img src={asset.image_url} alt={asset.title} style={{display:'block',maxWidth:'100%',height:'auto',background:'#fff',marginTop:12}}/>{'notes' in asset&&asset.notes&&<p>{asset.notes}</p>}</details>)}</section>}
    {questions.map(q=><section className="panel" key={q.key}><p className="meta">Question {q.number} | {q.domain}</p><h2>{q.text}</h2>
     {q.interaction?.kind==='measurement'?<BlueprintMeasurement config={q.interaction} value={answers[q.key]||''} onChange={v=>update(q.key,v)} disabled={busy||!!conflict}/>:
     q.type==='mc'&&q.options?Object.entries(q.options).map(([k,v])=><label className="option" key={k}><input type="radio" name={q.key} checked={answers[q.key]===k} onChange={()=>update(q.key,k)} disabled={busy||!!conflict}/> {k}. {v}</label>):
     <label>Answer in the requested unit<input value={answers[q.key]||''} onChange={e=>update(q.key,e.target.value)} disabled={busy||!!conflict} placeholder="Decimal, fraction, or mixed fraction"/></label>}
    </section>)}
    <button onClick={submit} disabled={busy||!!conflict}>{busy?'Saving and submitting...':'Submit activity'}</button>
   </>}
  </>}
 </div><style>{styles}</style></main>;
}
