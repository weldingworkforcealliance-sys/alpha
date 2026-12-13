// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,configure,fireEvent,render,screen,waitFor} from '@testing-library/react';
import Tech105Assessment, { Tech105Recovery } from '../app/join/Tech105Assessment';
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.setConfig({testTimeout:15000});
configure({asyncUtilTimeout:10000});
vi.mock('@/lib/supabase-browser',()=>({getSupabase:()=>({rpc})}));
const info={session_id:'test',assessment_title:'Synthetic numeric class',instructions:null};
const questions=[{key:'Q1',number:1,text:'Read this length',domain:'measurement',type:'text' as const,options:null,interaction:{kind:'numeric' as const}}];
let server:{revision:number;answers:Record<string,string>;saved_at:string;receipt:null|object};
let offline=false,loseReceipt=false;
beforeEach(()=>{localStorage.clear();rpc.mockReset();offline=false;loseReceipt=false;server={revision:0,answers:{},saved_at:new Date().toISOString(),receipt:null};
rpc.mockImplementation(async(name:string,a:Record<string,unknown>)=>{
 if(name==='open_tech105_classroom_attempt')return {data:{...server},error:null};
 if(name==='save_tech105_classroom_attempt'){if(offline)return {data:null,error:{message:'Network unavailable'}};server={...server,revision:server.revision+1,answers:a.p_answers as Record<string,string>};return {data:{...server},error:null};}
 if(name==='submit_tech105_classroom_attempt'){server.receipt={submission_id:'receipt-1',submitted_at:server.saved_at,score_visible:false};return loseReceipt?{data:null,error:{message:'Response lost'}}:{data:{...server},error:null};}
 throw Error(name);
});});
afterEach(cleanup);
async function start(){render(<Tech105Assessment code="QA1234" info={info} questions={questions}/>);fireEvent.change(await screen.findByLabelText('Student name'),{target:{value:'Synthetic Learner'}});fireEvent.change(screen.getByLabelText('Student ID'),{target:{value:'TEST-1'}});fireEvent.click(screen.getByRole('button',{name:'Begin activity'}));await screen.findByText('Read this length');}
it('retains offline edits and saves them when the browser reconnects',async()=>{
 await start();offline=true;fireEvent.change(screen.getByLabelText('Answer in the requested unit'),{target:{value:'5/16'}});
 await screen.findByText('Network unavailable');expect(JSON.parse(localStorage.getItem('ltg-tech105-v2-QA1234')!).answers.Q1).toBe('5/16');expect(server.answers).toEqual({});
 offline=false;await act(async()=>{window.dispatchEvent(new Event('online'));});
 await waitFor(()=>expect(server.answers.Q1).toBe('5/16'));expect(JSON.parse(localStorage.getItem('ltg-tech105-v2-QA1234')!).dirty).toBe(false);
});
it('recovers a committed submission after its response is lost without submitting twice',async()=>{
 await start();fireEvent.change(screen.getByLabelText('Answer in the requested unit'),{target:{value:'0.3125'}});loseReceipt=true;
 fireEvent.click(screen.getByRole('button',{name:'Submit activity'}));await screen.findByText('Response lost');
 fireEvent.click(screen.getByRole('button',{name:'Retry save / recover'}));await screen.findByText('Activity submitted');
 expect(rpc.mock.calls.filter(c=>c[0]==='submit_tech105_classroom_attempt')).toHaveLength(1);expect(screen.queryByText(/Score:/)).toBeNull();
});
it('does not overwrite a newer classroom version when opening unsaved local work',async()=>{
 localStorage.setItem('ltg-tech105-v2-QA1234',JSON.stringify({token:'saved-token',name:'Synthetic Learner',studentId:'TEST-1',revision:1,answers:{Q1:'local'},dirty:true}));
 server.revision=2;server.answers={Q1:'classroom'};
 render(<Tech105Assessment code="QA1234" info={info} questions={questions}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Resume saved attempt'}));await screen.findByText('A newer classroom copy exists');
 expect((screen.getByLabelText('Answer in the requested unit') as HTMLInputElement).value).toBe('local');
 expect(rpc.mock.calls.filter(c=>c[0]==='save_tech105_classroom_attempt')).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Replace local answers with classroom copy'}));
 expect((screen.getByLabelText('Answer in the requested unit') as HTMLInputElement).value).toBe('classroom');
});

it('refreshes a clean local copy before a later save can overwrite newer server work',async()=>{
 await start();
 server.revision=4;server.answers={Q1:'new classroom answer'};
 fireEvent.click(screen.getByRole('button',{name:'Retry save / recover'}));
 await waitFor(()=>expect((screen.getByLabelText('Answer in the requested unit') as HTMLInputElement).value).toBe('new classroom answer'));
 expect(rpc.mock.calls.filter(c=>c[0]==='save_tech105_classroom_attempt')).toHaveLength(0);
 expect(JSON.parse(localStorage.getItem('ltg-tech105-v2-QA1234')!).revision).toBe(4);
});

it('recovers a confirmed hidden-score receipt after the join session ends',async()=>{
 localStorage.setItem('ltg-tech105-v2-QA1234',JSON.stringify({token:'saved-token',name:'Synthetic Learner',studentId:'TEST-1',revision:1,answers:{Q1:'saved'},dirty:false}));
 server.receipt={submission_id:'receipt-ended',submitted_at:server.saved_at,score_visible:false};
 render(<Tech105Recovery code="QA1234" fallback="Session ended"><p>Unable to Join</p></Tech105Recovery>);
 await screen.findByText('Receipt: receipt-ended');
 expect(screen.queryByText(/Score:/)).toBeNull();
 expect(rpc.mock.calls.filter(c=>c[0]==='submit_tech105_classroom_attempt')).toHaveLength(0);
});

it('leaves ordinary join errors intact when no TECH105 attempt exists',()=>{
 render(<Tech105Recovery code="QA1234" fallback="Invalid code"><p>Unable to Join</p></Tech105Recovery>);
 expect(screen.getByText('Unable to Join')).toBeTruthy();
 expect(rpc).not.toHaveBeenCalled();
});
