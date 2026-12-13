// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import Tech105Assessment from '../app/join/Tech105Assessment';
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/lib/supabase-browser',()=>({getSupabase:()=>({rpc})}));
const lesson='/courseware/tech105/spring-2027/lessons/module-05/index.html';
const drawing='/courseware/tech105/spring-2027/lessons/module-05/roof-section.svg';
const info={session_id:'reference-test',assessment_title:'Structural practice',instructions:null,reference_title:'Structural drawing references'};
beforeEach(()=>{localStorage.clear();rpc.mockReset();rpc.mockResolvedValue({data:{revision:0,answers:{},saved_at:'2026-12-13T12:00:00Z',receipt:null},error:null});});
afterEach(cleanup);
async function start(extra:Partial<Parameters<typeof Tech105Assessment>[0]['info']>){
 render(<Tech105Assessment code="REF123" info={{...info,...extra}} questions={[]}/>);
 fireEvent.change(await screen.findByLabelText('Student name'),{target:{value:'Synthetic Learner'}});
 fireEvent.change(screen.getByLabelText('Student ID'),{target:{value:'TEST-REF'}});
 fireEvent.click(screen.getByRole('button',{name:'Begin activity'}));
 await screen.findByRole('heading',{name:'Structural drawing references'});
}
it('renders an imported lesson link and its drawing references',async()=>{
 await start({reference_body:`<p><a href="${lesson}">Open the lesson and drawing references</a></p>`,reference_assets:[{key:'roof',title:'Roof section',image_url:drawing,notes:'Use the written dimensions.'}]});
 expect(screen.getByRole('link',{name:'Open the lesson and drawing references'}).getAttribute('href')).toBe(lesson);
 expect(screen.getByRole('link',{name:'Open full-size drawing',hidden:true}).getAttribute('href')).toBe(drawing);
 expect(screen.getByAltText('Roof section').getAttribute('src')).toBe(drawing);
 expect(screen.getByText('Use the written dimensions.')).toBeTruthy();
 expect(screen.queryByText(/<p><a href=/)).toBeNull();
});
it('keeps unsafe or unrelated reference URLs as text and never injects HTML',async()=>{
 const rejected=['javascript:alert(1)','https://example.com/lesson','//example.com/lesson','/classroom/private','/courseware/tech105/spring-2027/lessons/../../private.html','/courseware/tech105/spring-2027/lessons/%2e%2e/private.html','/courseware/tech105/spring-2027/lessons/module-05/index.html?next=https://example.com'];
 const body=rejected.map((href,i)=>`<a href="${href}">Rejected ${i}</a>`).join(' ')+`<script>window.alert('injected')</script><img src="https://example.com/track" onerror="alert(1)"><a href='${lesson}#roof' onclick='alert(1)'><strong>Safe lesson</strong></a>`;
 await start({reference_body:body});
 const links=screen.getAllByRole('link');expect(links).toHaveLength(1);
 expect(links[0].getAttribute('href')).toBe(lesson+'#roof');
 expect(links[0].textContent).toBe('Safe lesson');expect(links[0].getAttribute('onclick')).toBeNull();
 expect(document.querySelector('img')).toBeNull();expect(document.querySelector('script')).toBeNull();
 rejected.forEach((_,i)=>expect(screen.getByText(new RegExp('Rejected '+i))).toBeTruthy());
});
it('preserves plain reference text and supports the single-drawing fallback',async()=>{
 await start({reference_body:'Read the current revision.\nShow the calculation and units.',reference_image_url:drawing});
 expect(screen.getByText(/Read the current revision/).textContent).toBe('Read the current revision.\nShow the calculation and units.');
 expect(screen.getByAltText('Structural drawing references').getAttribute('src')).toBe(drawing);
 expect(screen.getAllByRole('link',{hidden:true})).toHaveLength(1);
});
