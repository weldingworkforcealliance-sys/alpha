-- Synthetic practice only. No real course questions or keys.
insert into public.assessment_modules(slug,title) values ('tech105_bp_fixture_v2','Synthetic numeric practice'),('generic_fixture','Generic fixture');
insert into public.assessment_questions(assessment_slug,question_key,question_number,question_type,question_text,domain,correct_answer,grading_config)
values ('tech105_bp_fixture_v2','SYNTH-N',1,'text','Synthetic test input','Synthetic','private-fixture-value','{"kind":"numeric","value":1.5,"tolerance":0.01}');
insert into public.classroom_sessions(id,join_code,assessment_slug,instructor_id) values
('10000000-0000-4000-8000-000000000001','SYNTH27','tech105_bp_fixture_v2','20000000-0000-4000-8000-000000000001'),
('10000000-0000-4000-8000-000000000002','GENERIC27','generic_fixture','20000000-0000-4000-8000-000000000001');

set role anon;
do $$ declare p jsonb; r jsonb; receipt1 jsonb; receipt2 jsonb;
begin
 p:=public.get_tech105_classroom_assessment('SYNTH27');
 if p->'session'->>'runtime_version'<>'2' or p::text like '%private-fixture-value%' or p::text like '%grading_config%' then raise exception 'Unsafe public payload'; end if;
 if public.get_tech105_classroom_assessment('GENERIC27')<>'{"generic":true}'::jsonb then raise exception 'Generic getter regression'; end if;
 begin
  perform public.submit_classroom_assessment_v2('SYNTH27','Synthetic Learner','TEST-01','','{"SYNTH-N":"1.5"}');
  raise exception 'Expected legacy submission rejection';
 exception when others then if SQLERRM<>'Use the TECH105 saved attempt to submit this activity' then raise; end if; end;
 if has_function_privilege('anon','tech105_runtime.legacy_submit_classroom_assessment_v2(text,text,text,text,jsonb)','EXECUTE') then raise exception 'Private legacy bypass'; end if;
 r:=public.open_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000001','Synthetic Learner','TEST-01');
 if r->>'revision'<>'0' then raise exception 'Initial draft revision'; end if;
 r:=public.save_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000001',0,'{"SYNTH-N":"1 1/2"}');
 if r->>'revision'<>'1' then raise exception 'Saved revision'; end if;
 r:=public.save_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000001',0,'{"SYNTH-N":"1 1/2"}');
 if r->>'revision'<>'1' then raise exception 'Lost acknowledgment must be idempotent'; end if;
 begin
  perform public.save_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000001',0,'{"SYNTH-N":"2"}');
  raise exception 'Expected revision conflict';
 exception when others then if SQLERRM not like 'DRAFT_CONFLICT:%' then raise; end if; end;
 begin
  perform public.save_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000001',1,'{"SYNTH-N":1.5}');
  raise exception 'Expected invalid typed answer';
 exception when others then if SQLERRM not like 'Draft contains an invalid answer%' then raise; end if; end;
 begin
  perform public.open_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000002','Another Learner',' test-01 ');
  raise exception 'Expected identity isolation';
 exception when others then if SQLERRM not like 'An attempt already exists%' then raise; end if; end;
 receipt1:=public.submit_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000001',1);
 receipt2:=public.submit_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000001',1);
 if receipt1<>receipt2 or receipt1->'receipt'->>'submission_id' is null or receipt1->'receipt' ? 'score' then raise exception 'Receipt must be idempotent and withhold score'; end if;
 if has_table_privilege('anon','tech105_runtime.drafts','SELECT') or has_function_privilege('anon','public.get_tech105_classroom_submission_report(uuid)','EXECUTE') then raise exception 'Excessive anonymous access'; end if;
end $$;
reset role;

do $$ declare actual integer; p jsonb; synthetic_sub uuid;
begin
 select count(*) into actual from public.classroom_submissions;
 if actual<>1 or (select score from public.classroom_submissions limit 1)<>1 then raise exception 'Server grading/duplicate failure'; end if;
 if not tech105_runtime.grade('{"kind":"numeric","value":1.5,"tolerance":0.01}',null,'1 1/2') then raise exception 'Mixed fraction rejected'; end if;
 if tech105_runtime.grade('{"kind":"numeric","value":1.5,"tolerance":0.01,"format":"decimal"}',null,'1 1/2') then raise exception 'Decimal-only evidence bypassed'; end if;
 if tech105_runtime.number_value('1/0') is not null then raise exception 'Invalid fraction'; end if;
 select id into synthetic_sub from public.classroom_submissions limit 1;
 perform set_config('test.user_id','20000000-0000-4000-8000-000000000002',false);
 begin
  perform public.get_tech105_classroom_submission_report(synthetic_sub);
  raise exception 'Expected report ownership rejection';
 exception when others then if SQLERRM<>'Report not found or permission denied' then raise; end if; end;
 perform set_config('test.user_id','20000000-0000-4000-8000-000000000001',false);
 p:=public.get_tech105_classroom_submission_report(synthetic_sub);
 if p->'questions'->0->>'is_correct'<>'true' then raise exception 'Report/server score parity'; end if;
 update public.classroom_sessions set status='ended',expires_at=now()-interval '1 minute' where join_code='SYNTH27';
 p:=public.open_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000001','Synthetic Learner','TEST-01');
 if p->'receipt'->>'submission_id' is null then raise exception 'Lost ended-session receipt'; end if;
 begin
  perform public.open_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000003','New Learner','TEST-03');
  raise exception 'Expected ended-session rejection';
 exception when others then if SQLERRM not like 'This class session has ended%' then raise; end if; end;
 if public.submit_classroom_assessment_v2('GENERIC27','','','','{}')<>'{"generic":true}'::jsonb then raise exception 'Generic submit changed'; end if;
end $$;
update public.schools set status='inactive';
set role anon;
do $$ begin
 begin
  perform public.get_tech105_classroom_assessment('GENERIC27');
  raise exception 'Expected inactive-school lookup rejection';
 exception when insufficient_privilege then null; end;
 begin
  perform public.open_tech105_classroom_attempt('SYNTH27','30000000-0000-4000-8000-000000000001','Synthetic Learner','TEST-01');
  raise exception 'Expected inactive-school receipt rejection';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.schools set status='active';
select 'TECH105 synthetic database checks passed' as result;
