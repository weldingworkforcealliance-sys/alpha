// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act,cleanup,configure,fireEvent,render,screen,waitFor} from '@testing-library/react';
import GradedAssessment from '../app/tech105/join/GradedAssessment';
import Tech105Instructor from '../app/classroom/tech105/page';
import {tech105GradedStorageKey,type Tech105Assignment,type Tech105Catalog,type Tech105GradedReceipt,type Tech105GradedReview,type Tech105GradedSaved,type Tech105StudentAssessment} from '../lib/tech105-assessment';

const {rpc,getSession,select,replace}=vi.hoisted(()=>({rpc:vi.fn(),getSession:vi.fn(),select:vi.fn(),replace:vi.fn()}));
vi.mock('@/lib/supabase-browser',()=>({getSupabase:()=>({rpc,auth:{getSession},from:()=>({select})})}));
vi.mock('next/navigation',()=>({useRouter:()=>({replace})}));
vi.setConfig({testTimeout:15000});
configure({asyncUtilTimeout:10000});

const code='GRADED1';
const timestamp='2027-02-10T18:00:00Z';
const assessment:Tech105StudentAssessment={
 id:'TECH105-UI-QA',title:'Synthetic blueprint assessment',points:100,courseWeightPercent:10,
 instructions:['Use the supplied dimensions and show units.'],
 sheets:[{key:'QA-1',title:'Synthetic reference',image_url:'/qa.svg',alt:'A supplied rectangular face measures 6 inches by 4 inches.'}],
 questions:[
  {key:'Q1',number:1,type:'text',text:'Explain the length calculation and include units.',options:null,points:40,domain:'CLO2',section:'Measurement'},
  {key:'Q2',number:2,type:'text',text:'State which reference supports the result.',options:null,points:60,domain:'CLO1',section:'Drawing evidence'},
 ],
};
const assignment:Tech105Assignment={id:'assignment-1',section_id:'section-1',assessment_id:assessment.id,instrument_version:1,title:assessment.title,join_code:code,status:'active',expires_at:'2027-02-11T18:00:00Z',gradebook_id:'book-1',gradebook_item_id:'item-1',possible_score:100,course_weight_percent:10,submitted_count:1};
const pendingReceipt:Tech105GradedReceipt={submission_id:'receipt-1',submitted_at:timestamp,status:'pending_review',score:null,possible_score:100,percent:null,released_at:null,feedback:null};
const catalog:Tech105Catalog={gradebook_id:'book-1',instruments:[{id:assessment.id,version:1,title:assessment.title,points:100,courseWeightPercent:10,gradebook_id:'book-1',gradebook_item_id:'item-1'}],scoreStatusOptions:[{code:'SCORED',label:'Scored'}]};
let server:Tech105GradedSaved;
let review:Tech105GradedReview;
let offline:boolean,loseReceipt:boolean;
let downloads:Blob[];
const clone=<T,>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
const calls=(name:string)=>rpc.mock.calls.filter(call=>call[0]===name);
const localDraft=()=>JSON.parse(localStorage.getItem(tech105GradedStorageKey(code))!);
function storeDraft(answers:Record<string,string>,revision=0,dirty=true){localStorage.setItem(tech105GradedStorageKey(code),JSON.stringify({token:'saved-token',studentId:'STUDENT-1',revision,answers,dirty}));}
function readBlob(blob:Blob){return new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsText(blob);});}

beforeEach(()=>{
 localStorage.clear();window.history.replaceState({},'', '/');
 rpc.mockReset();getSession.mockReset();select.mockReset();replace.mockReset();offline=false;loseReceipt=false;downloads=[];
 getSession.mockResolvedValue({data:{session:{user:{id:'teacher-1'}}}});
 select.mockResolvedValue({data:[{section_id:'section-1',section_name:'Spring QA',section_code:'QA',course_code:'TECH105',course_name:'Blueprint Reading'}],error:null});
 server={attempt_id:'attempt-1',revision:0,answers:{},saved_at:timestamp,receipt:null};
 review={attempt:{id:'attempt-1',student_id:'student-1',student_name:'Synthetic Learner',external_student_id:'STUDENT-1',status:'pending_review',submitted_at:timestamp,saved_at:timestamp,score:null,possible_score:100},assignment,assessment,private_payload:{rubric_by_question:{Q1:{criteria:[{label:'Correct setup and units',points:40,answerGuidance:'Synthetic private guidance one.'}]},Q2:{criteria:[{label:'Drawing evidence',points:60,answerGuidance:'Synthetic private guidance two.'}]}}},answers:{Q1:'Student calculation',Q2:'Student reference'},marks:{},feedback:'',review_revision:1,gradebook_attempt_id:null,gradebook_revision:null,current_gradebook_revision:null,released_score:null,released_at:null};
 Object.defineProperty(URL,'createObjectURL',{configurable:true,value:vi.fn((blob:Blob)=>{downloads.push(blob);return 'blob:response-copy';})});
 Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:vi.fn()});
 vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 rpc.mockImplementation(async(name:string,args:Record<string,unknown>)=>{
  if(name==='get_tech105_graded_assessment')return {data:{assessment},error:null};
  if(name==='open_tech105_graded_attempt')return {data:clone(server.receipt?{...server,assessment}:server),error:null};
  if(name==='save_tech105_graded_attempt'){
   if(offline)return {data:null,error:{message:'Network unavailable'}};
   if(args.p_revision!==server.revision)return {data:null,error:{message:'CONFLICT: newer classroom copy'}};
   server={...server,revision:server.revision+1,answers:clone(args.p_answers as Record<string,string>)};
   return {data:clone(server),error:null};
  }
  if(name==='submit_tech105_graded_attempt'){
   server={...server,receipt:clone(pendingReceipt)};
   return loseReceipt?{data:null,error:{message:'Submission response lost'}}:{data:clone({...server,assessment}),error:null};
  }
  if(name==='get_tech105_graded_catalog')return {data:catalog,error:null};
  if(name==='list_tech105_graded_assignments')return {data:[assignment],error:null};
  if(name==='get_tech105_graded_gradebook')return {data:{gradebook_id:'book-1',instruments:catalog.instruments,students:[]},error:null};
  if(name==='list_tech105_graded_attempts')return {data:[clone(review.attempt)],error:null};
  if(name==='get_tech105_graded_review')return {data:clone(review),error:null};
  if(name==='save_tech105_graded_review'){
   if(args.p_expected_revision!==review.review_revision)return {data:null,error:{message:'CONFLICT: stale marking revision'}};
   review={...review,marks:clone(args.p_marks as Tech105GradedReview['marks']),feedback:String(args.p_feedback),review_revision:review.review_revision+1};
   return {data:clone(review),error:null};
  }
  if(name==='release_tech105_graded_review'){
   review={...review,released_at:timestamp,released_score:Object.values(review.marks).reduce((sum,mark)=>sum+(mark.score||0),0)};
   return {data:clone(review),error:null};
  }
  throw Error('Unexpected RPC '+name);
 });
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});

async function startStudent(){render(<GradedAssessment code={code}/>);fireEvent.change(await screen.findByLabelText('Student ID'),{target:{value:'STUDENT-1'}});fireEvent.click(screen.getByRole('button',{name:'Begin assessment'}));await screen.findByLabelText('Your response to question 1');}
async function openInstructorReview(){window.history.replaceState({},'', '/classroom/tech105?section=section-1&assessment='+assessment.id);render(<Tech105Instructor/>);fireEvent.click(await screen.findByRole('button',{name:new RegExp(assessment.title+' · '+code)}));fireEvent.click(await screen.findByRole('button',{name:'Review'}));await screen.findByLabelText('Score for question 1');}

describe('graded student recovery and receipts',()=>{
 it('retains offline work across a remount and sends it only after resuming the same attempt',async()=>{
  await startStudent();offline=true;
  fireEvent.change(screen.getByLabelText('Your response to question 1'),{target:{value:'5/16 inch; supplied dimension'}});
  await screen.findByText('Network unavailable');
  expect(localDraft().answers.Q1).toBe('5/16 inch; supplied dimension');expect(localDraft().dirty).toBe(true);expect(server.answers).toEqual({});
  cleanup();offline=false;render(<GradedAssessment code={code}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Resume saved attempt'}));
  await screen.findByText('Saved to classroom');
  expect(server.answers.Q1).toBe('5/16 inch; supplied dimension');expect(localDraft().dirty).toBe(false);
  expect((screen.getByLabelText('Your response to question 1') as HTMLTextAreaElement).value).toBe(server.answers.Q1);
  expect(calls('submit_tech105_graded_attempt')).toHaveLength(0);
 });

 it('saves an offline response on reconnect without requiring another edit',async()=>{
  await startStudent();offline=true;
  fireEvent.change(screen.getByLabelText('Your response to question 2'),{target:{value:'QA-1 reference'}});
  await screen.findByText('Network unavailable');offline=false;
  await act(async()=>{window.dispatchEvent(new Event('online'));});
  await screen.findByText('Saved to classroom');expect(server.answers.Q2).toBe('QA-1 reference');expect(localDraft().dirty).toBe(false);
 });

 it('accepts identical server answers with reversed JSON key order and does not create a false conflict',async()=>{
  storeDraft({Q2:'reference',Q1:'calculation'},1,true);server={...server,revision:2,answers:{Q1:'calculation',Q2:'reference'}};
  render(<GradedAssessment code={code}/>);fireEvent.click(await screen.findByRole('button',{name:'Resume saved attempt'}));
  await screen.findByText('Saved to classroom');expect(screen.queryByText('A newer classroom copy exists')).toBeNull();expect(calls('save_tech105_graded_attempt')).toHaveLength(0);expect(localDraft().revision).toBe(2);expect(localDraft().dirty).toBe(false);
 });

 it('stops saving once reordered server JSON contains the same responses',async()=>{
  await startStudent();
  const original=rpc.getMockImplementation()!;
  rpc.mockImplementation(async(name:string,args:Record<string,unknown>)=>{
   const result=await original(name,args);
   if(name==='save_tech105_graded_attempt'&&result.data){result.data.answers=Object.fromEntries(Object.entries(result.data.answers).sort(([a],[b])=>a.localeCompare(b)));if(calls(name).length>2)return {data:null,error:{message:'Repeated equivalent save detected'}};}
   return result;
  });
  fireEvent.change(screen.getByLabelText('Your response to question 2'),{target:{value:'reference'}});
  fireEvent.change(screen.getByLabelText('Your response to question 1'),{target:{value:'calculation'}});
  await screen.findByText('Saved to classroom');expect(calls('save_tech105_graded_attempt')).toHaveLength(1);expect(localDraft().dirty).toBe(false);
 });

 it('saves an edit made while a previous save is in flight instead of replacing it with the older response',async()=>{
  await startStudent();const original=rpc.getMockImplementation()!;let finishFirst:()=>void=()=>{};
  const firstPending=new Promise<void>(resolve=>{finishFirst=resolve;});let first=true;
  rpc.mockImplementation(async(name:string,args:Record<string,unknown>)=>{if(name==='save_tech105_graded_attempt'&&first){first=false;await firstPending;}return original(name,args);});
  fireEvent.change(screen.getByLabelText('Your response to question 1'),{target:{value:'Initial working'}});
  await waitFor(()=>expect(calls('save_tech105_graded_attempt')).toHaveLength(1));
  fireEvent.change(screen.getByLabelText('Your response to question 1'),{target:{value:'Revised working with inch units'}});
  await act(async()=>{finishFirst();await firstPending;});await screen.findByText('Saved to classroom');
  expect(calls('save_tech105_graded_attempt')).toHaveLength(2);expect(calls('save_tech105_graded_attempt')[1][1].p_revision).toBe(1);expect(server.answers.Q1).toBe('Revised working with inch units');expect(localDraft().answers.Q1).toBe(server.answers.Q1);expect(localDraft().dirty).toBe(false);
 });

 it('preserves conflicting local work for export and requires an explicit choice before replacing it',async()=>{
  storeDraft({Q1:'UNSAVED LOCAL METHOD'},1,true);server={...server,revision:2,answers:{Q1:'NEWER CLASSROOM METHOD'}};
  render(<GradedAssessment code={code}/>);fireEvent.click(await screen.findByRole('button',{name:'Resume saved attempt'}));await screen.findByText('A newer classroom copy exists');
  expect((screen.getByLabelText('Your response to question 1') as HTMLTextAreaElement).value).toBe('UNSAVED LOCAL METHOD');expect((screen.getByRole('button',{name:'Review submission'}) as HTMLButtonElement).disabled).toBe(true);expect(calls('save_tech105_graded_attempt')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button',{name:'Download response copy'}));expect(await readBlob(downloads[0])).toContain('UNSAVED LOCAL METHOD');
  fireEvent.click(screen.getByRole('button',{name:'Replace local answers with classroom copy'}));expect((screen.getByLabelText('Your response to question 1') as HTMLTextAreaElement).value).toBe('NEWER CLASSROOM METHOD');expect(localDraft().revision).toBe(2);expect(localDraft().dirty).toBe(false);expect(calls('save_tech105_graded_attempt')).toHaveLength(0);
 });

 it('recovers a committed pending receipt after a lost response without assigning a grade or submitting twice',async()=>{
  await startStudent();fireEvent.change(screen.getByLabelText('Your response to question 1'),{target:{value:'Typed calculation'}});loseReceipt=true;
  fireEvent.click(screen.getByRole('button',{name:'Review submission'}));fireEvent.click(screen.getByRole('button',{name:'Confirm submission'}));
  await screen.findByText('Submission response lost');fireEvent.click(screen.getByRole('button',{name:'Retry save / recover'}));
  await screen.findByRole('heading',{name:'Assessment submitted'});expect(screen.getByText('Your work is awaiting instructor review.')).toBeTruthy();expect(screen.getByText('No grade has been recorded for this submission yet.')).toBeTruthy();expect(screen.queryByText(/^Score:/)).toBeNull();expect(calls('submit_tech105_graded_attempt')).toHaveLength(1);expect(calls('release_tech105_graded_review')).toHaveLength(0);
 });

 it('recovers the authoritative submitted answers and exports the title, numbered prompts, and receipt after closure',async()=>{
  storeDraft({Q1:'STALE DEVICE ANSWER'},1,false);server={...server,revision:3,answers:{Q1:'AUTHORITATIVE SUBMITTED ANSWER',Q2:'QA-1'},receipt:clone(pendingReceipt)};
  render(<GradedAssessment code={code}/>);await screen.findByText('Receipt: receipt-1');
  expect(localDraft().answers).toEqual(server.answers);expect(localDraft().revision).toBe(3);expect(calls('get_tech105_graded_assessment')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button',{name:'Download response copy'}));expect(downloads).toHaveLength(1);
  const content=await readBlob(downloads[0]);expect(content).toContain(assessment.title);expect(content).toContain('Assessment ID: '+assessment.id);expect(content).toContain('Question 1 [Q1]');expect(content).toContain(assessment.questions[0].text);expect(content).toContain('AUTHORITATIVE SUBMITTED ANSWER');expect(content).not.toContain('STALE DEVICE ANSWER');expect(content).toContain('Submission receipt: receipt-1');expect(content).not.toContain('Synthetic private guidance');
 });

 it('shows a released zero as a real score and renders and exports question feedback',async()=>{
  storeDraft({Q1:'response'},1,false);server={...server,revision:1,answers:{Q1:'response'},receipt:{...pendingReceipt,status:'released',score:0,percent:0,released_at:timestamp,feedback:'Please revisit the supplied dimensions.',marks:{Q1:{score:0,feedback:'Include the inch unit in this calculation.'},Q2:{score:0,feedback:'Name the source sheet.'}}}};
  render(<GradedAssessment code={code}/>);await screen.findByText('Score: 0/100 (0%)');expect(screen.getByText('Please revisit the supplied dimensions.')).toBeTruthy();expect(screen.getByText('Include the inch unit in this calculation.')).toBeTruthy();expect(screen.getByText('Name the source sheet.')).toBeTruthy();expect(screen.queryByText('No grade has been recorded for this submission yet.')).toBeNull();expect(calls('submit_tech105_graded_attempt')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button',{name:'Download response copy'}));const content=await readBlob(downloads[0]);expect(content).toContain('Released score: 0/100');expect(content).toContain('Include the inch unit in this calculation.');expect(content).toContain('Name the source sheet.');
 });
});

describe('instructor manual marking and release',()=>{
 it('keeps blank marks pending, saves an explicit zero, and requires saved complete marking before release',async()=>{
  await openInstructorReview();expect(screen.getByText('2 questions still need a score')).toBeTruthy();
  const releaseButton=()=>screen.getByRole('button',{name:'Review score release'}) as HTMLButtonElement;
  expect(releaseButton().disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Score for question 1'),{target:{value:'0'}});fireEvent.change(screen.getByLabelText('Feedback for question 1'),{target:{value:'No dimensional evidence supplied.'}});
  expect(screen.getByText('1 questions still need a score')).toBeTruthy();expect(releaseButton().disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Score for question 2'),{target:{value:'45'}});fireEvent.change(screen.getByLabelText('Overall feedback'),{target:{value:'Review dimension references.'}});
  expect(screen.getByText('Marked score: 45/100')).toBeTruthy();expect(releaseButton().disabled).toBe(true);expect((screen.getByRole('button',{name:'Refresh submissions'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Save marking'}));await screen.findByText('Marking saved. The student grade has not changed.');
  expect(calls('get_tech105_graded_review')).toHaveLength(1);
  expect(calls('save_tech105_graded_review')[0][1]).toMatchObject({p_expected_revision:1,p_marks:{Q1:{score:0,feedback:'No dimensional evidence supplied.'},Q2:{score:45,feedback:''}},p_feedback:'Review dimension references.'});
  expect(calls('release_tech105_graded_review')).toHaveLength(0);expect(releaseButton().disabled).toBe(false);
  fireEvent.click(releaseButton());expect(screen.getByRole('heading',{name:'Confirm score release'})).toBeTruthy();expect(calls('release_tech105_graded_review')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button',{name:'Release score to gradebook'}));await screen.findByText('Score released and recorded in the course gradebook.');expect(calls('release_tech105_graded_review')[0][1]).toMatchObject({p_expected_revision:2,p_expected_gradebook_revision:null});
 });

 it('blocks out-of-range marks and invalidates release confirmation when feedback changes',async()=>{
  review.marks={Q1:{score:30,feedback:''},Q2:{score:50,feedback:''}};
  await openInstructorReview();fireEvent.click(screen.getByRole('button',{name:'Review score release'}));await screen.findByRole('heading',{name:'Confirm score release'});
  fireEvent.change(screen.getByLabelText('Feedback for question 1'),{target:{value:'New feedback must be saved.'}});expect(screen.queryByRole('heading',{name:'Confirm score release'})).toBeNull();expect((screen.getByRole('button',{name:'Review score release'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Score for question 1'),{target:{value:'41'}});expect(screen.getByText('Invalid mark for Q1')).toBeTruthy();expect((screen.getByRole('button',{name:'Save marking'}) as HTMLButtonElement).disabled).toBe(true);expect(calls('release_tech105_graded_review')).toHaveLength(0);
 });

 it('warns before correcting an externally changed grade and releases against its current revision',async()=>{
  review={...review,marks:{Q1:{score:35,feedback:'Method shown.'},Q2:{score:50,feedback:'Reference supplied.'}},released_at:timestamp,released_score:85,gradebook_attempt_id:'grade-attempt-1',gradebook_revision:2,current_gradebook_revision:4,review_revision:7};
  await openInstructorReview();fireEvent.click(screen.getByRole('button',{name:'Review grade correction'}));
  await screen.findByRole('heading',{name:'Confirm grade correction'});expect(screen.getByText('The gradebook was changed outside this marking screen. This release will create a new audited correction to the current grade.')).toBeTruthy();expect(calls('release_tech105_graded_review')).toHaveLength(0);
  expect((screen.getByRole('button',{name:'Release score to gradebook'}) as HTMLButtonElement).disabled).toBe(true);fireEvent.change(screen.getByLabelText('Reason for grade correction'),{target:{value:'Rechecked the documented drawing evidence.'}});
  fireEvent.click(screen.getByRole('button',{name:'Release score to gradebook'}));await screen.findByText('Score released and recorded in the course gradebook.');expect(calls('release_tech105_graded_review')[0][1]).toMatchObject({p_expected_revision:7,p_expected_gradebook_revision:4,p_note:'Rechecked the documented drawing evidence.'});
 });

 it('recovers committed marking after a lost save response without overwriting its newer revision',async()=>{
  await openInstructorReview();const original=rpc.getMockImplementation()!;
  rpc.mockImplementation(async(name:string,args:Record<string,unknown>)=>{const result=await original(name,args);return name==='save_tech105_graded_review'?{data:null,error:{message:'Marking save response lost'}}:result;});
  fireEvent.change(screen.getByLabelText('Score for question 1'),{target:{value:'25'}});fireEvent.change(screen.getByLabelText('Score for question 2'),{target:{value:'40'}});fireEvent.change(screen.getByLabelText('Feedback for question 2'),{target:{value:'Evidence needs a sheet reference.'}});
  fireEvent.click(screen.getByRole('button',{name:'Save marking'}));await screen.findByText('Marking save response lost');expect(review.review_revision).toBe(2);expect((screen.getByRole('button',{name:'Review score release'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByText('Recover saved marking'));fireEvent.click(screen.getByRole('button',{name:'Replace displayed marking with saved copy'}));await screen.findByText('Marking is saved');
  expect((screen.getByLabelText('Score for question 1') as HTMLInputElement).value).toBe('25');expect((screen.getByLabelText('Feedback for question 2') as HTMLTextAreaElement).value).toBe('Evidence needs a sheet reference.');expect(calls('save_tech105_graded_review')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:'Review score release'}));fireEvent.click(screen.getByRole('button',{name:'Release score to gradebook'}));await screen.findByText('Score released and recorded in the course gradebook.');expect(calls('release_tech105_graded_review')[0][1]).toMatchObject({p_expected_revision:2});
 });
});
