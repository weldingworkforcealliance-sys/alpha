-- Human-marked course work. No question content or answer keys are seeded here.
-- Private tables have no browser grants; invoker RPC wrappers expose narrow operations.
begin;
create schema if not exists tech105_runtime;
revoke all on schema tech105_runtime from public;
grant usage on schema tech105_runtime to anon,authenticated;

create table tech105_runtime.graded_instruments (
 assessment_id text not null, version integer not null check(version>0),
 school_id uuid not null references public.schools(id), course_id uuid not null references public.courses(id),
 public_payload jsonb not null, private_payload jsonb not null,
 active boolean not null default false, created_at timestamptz not null default now(),
 primary key(assessment_id,version)
);
create table tech105_runtime.graded_assignments (
 id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id),
 section_id uuid not null references public.sections(id), gradebook_id uuid not null references public.gradebooks(id),
 gradebook_item_id uuid not null references public.gradebook_items(id),
 assessment_id text not null, instrument_version integer not null,
 join_code text not null unique, score_status_code text not null,
 status text not null default 'active' check(status in ('active','ended')),
 expires_at timestamptz not null, created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(), ended_at timestamptz,
 foreign key(assessment_id,instrument_version) references tech105_runtime.graded_instruments(assessment_id,version)
);
create index tech105_graded_assignments_section on tech105_runtime.graded_assignments(section_id,created_at desc);
create table tech105_runtime.graded_attempts (
 id uuid primary key default gen_random_uuid(), assignment_id uuid not null references tech105_runtime.graded_assignments(id),
 student_id uuid not null references public.attendance_students(id), external_student_id text not null, token_hash text not null unique,
 answers jsonb not null default '{}'::jsonb, revision integer not null default 0,
 saved_at timestamptz not null default now(), submitted_at timestamptz,
 unique(assignment_id,student_id)
);
create table tech105_runtime.graded_reviews (
 attempt_id uuid primary key references tech105_runtime.graded_attempts(id),
 marks jsonb not null default '{}'::jsonb, feedback text not null default '', revision integer not null default 0,
 saved_by uuid references auth.users(id), saved_at timestamptz not null default now(),
 gradebook_attempt_id uuid references public.gradebook_attempts(id), gradebook_revision bigint,
 released_score numeric, released_feedback text, released_marks jsonb, released_revision integer, released_at timestamptz,
 check((released_score is null)=(released_at is null))
);
create table tech105_runtime.graded_review_history (
 attempt_id uuid not null references tech105_runtime.graded_attempts(id), revision integer not null,
 marks jsonb not null, feedback text not null, recorded_by uuid not null references auth.users(id),
 recorded_at timestamptz not null default now(), primary key(attempt_id,revision)
);
alter table tech105_runtime.graded_instruments enable row level security;
alter table tech105_runtime.graded_assignments enable row level security;
alter table tech105_runtime.graded_attempts enable row level security;
alter table tech105_runtime.graded_reviews enable row level security;
alter table tech105_runtime.graded_review_history enable row level security;
revoke all on table tech105_runtime.graded_instruments,tech105_runtime.graded_assignments,
 tech105_runtime.graded_attempts,tech105_runtime.graded_reviews,tech105_runtime.graded_review_history from public,anon,authenticated;

create function tech105_runtime.validate_graded_instrument() returns trigger
language plpgsql security invoker set search_path='' as $$
declare q jsonb; sheet jsonb; total numeric:=0; n integer; distinct_n integer;
begin
 if tg_op='UPDATE' and (new.public_payload is distinct from old.public_payload or new.private_payload is distinct from old.private_payload
  or new.school_id<>old.school_id or new.course_id<>old.course_id or new.assessment_id<>old.assessment_id or new.version<>old.version)
  and exists(select 1 from tech105_runtime.graded_assignments a where a.assessment_id=old.assessment_id and a.instrument_version=old.version)
 then raise exception 'Assigned instruments are immutable; import a new version'; end if;
 if not exists(select 1 from public.courses c where c.id=new.course_id and c.school_id=new.school_id) then raise exception 'Instrument course/school mismatch'; end if;
 if jsonb_typeof(new.public_payload) is distinct from 'object' or new.public_payload->>'id' is distinct from new.assessment_id
  or coalesce(length(btrim(new.public_payload->>'title')),0)=0 or jsonb_typeof(new.public_payload->'questions') is distinct from 'array'
  or jsonb_typeof(new.public_payload->'instructions') is distinct from 'array' or jsonb_typeof(new.public_payload->'sheets') is distinct from 'array'
  or jsonb_typeof(new.public_payload->'points') is distinct from 'number' or jsonb_typeof(new.public_payload->'courseWeightPercent') is distinct from 'number'
  or (new.public_payload->>'points')::numeric<=0 or (new.public_payload->>'courseWeightPercent')::numeric not between 0.01 and 100
 then raise exception 'Invalid student instrument'; end if;
 if exists(select 1 from jsonb_object_keys(new.public_payload) k where k not in ('id','title','points','courseWeightPercent','instructions','sheets','questions'))
  or exists(select 1 from jsonb_array_elements(new.public_payload->'instructions') v where jsonb_typeof(v) is distinct from 'string')
 then raise exception 'Student payload contains unsupported fields'; end if;
 n:=jsonb_array_length(new.public_payload->'questions');
 if n not between 1 and 500 then raise exception 'Instrument requires 1 to 500 questions'; end if;
 select count(distinct x->>'key') into distinct_n from jsonb_array_elements(new.public_payload->'questions') x;
 if n<>distinct_n then raise exception 'Question keys must be unique'; end if;
 for q in select value from jsonb_array_elements(new.public_payload->'questions') loop
  if jsonb_typeof(q) is distinct from 'object' or coalesce(length(q->>'key'),0) not between 1 and 120
   or q->>'type' not in ('mc','text') or q->>'type' is null or coalesce(length(btrim(q->>'text')),0)=0
   or jsonb_typeof(q->'number') is distinct from 'number' or jsonb_typeof(q->'points') is distinct from 'number' or (q->>'points')::numeric<=0
   or exists(select 1 from jsonb_object_keys(q) k where k not in ('key','number','type','text','options','points','domain','section'))
  then raise exception 'Invalid public question'; end if;
  if q->>'type'='mc' and (jsonb_typeof(q->'options') is distinct from 'object' or q->'options'='{}'::jsonb) then raise exception 'MC options required'; end if;
  if q->>'type'='mc' and exists(select 1 from jsonb_each(q->'options') o where jsonb_typeof(o.value) is distinct from 'string') then raise exception 'MC options must be text'; end if;
  if new.private_payload->'rubric_by_question'->(q->>'key') is null then raise exception 'Private rubric is missing a question'; end if;
  total:=total+(q->>'points')::numeric;
 end loop;
 if total<>(new.public_payload->>'points')::numeric then raise exception 'Question points must equal instrument points'; end if;
 for sheet in select value from jsonb_array_elements(new.public_payload->'sheets') loop
  if jsonb_typeof(sheet) is distinct from 'object' or exists(select 1 from jsonb_object_keys(sheet) k where k not in ('key','title','image_url','alt'))
   or coalesce(length(sheet->>'key'),0)=0 or coalesce(length(sheet->>'image_url'),0)=0 then raise exception 'Invalid student sheet'; end if;
 end loop;
 return new;
end $$;
create trigger tech105_graded_instrument_validate before insert or update on tech105_runtime.graded_instruments
for each row execute function tech105_runtime.validate_graded_instrument();

create function tech105_runtime.guard_graded_attempt() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if old.submitted_at is not null or new.assignment_id<>old.assignment_id or new.student_id<>old.student_id or new.token_hash<>old.token_hash or new.external_student_id<>old.external_student_id then
  raise exception 'Submitted work and learner identity are immutable';
 end if;
 return new;
end $$;

create function tech105_runtime.graded_get(p_join_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a tech105_runtime.graded_assignments; payload jsonb;
begin
 if p_join_code is null or octet_length(p_join_code)>64 then raise exception 'Invalid classroom code'; end if;
 select x.* into a from tech105_runtime.graded_assignments x join public.schools s on s.id=x.school_id and s.status='active'
 where x.join_code=upper(btrim(p_join_code)) and x.status='active' and x.expires_at>clock_timestamp();
 if not found then raise exception 'This assessment session is unavailable or has ended'; end if;
 select public_payload into payload from tech105_runtime.graded_instruments where assessment_id=a.assessment_id and version=a.instrument_version and active;
 if payload is null then raise exception 'This assessment is unavailable'; end if;
 return jsonb_build_object('assignment',tech105_runtime.graded_assignment_json(a.id),'assessment',payload);
end $$;

create function tech105_runtime.graded_student(p_action text,p_join_code text,p_token text,p_external_student_id text default null,p_revision integer default null,p_answers jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a tech105_runtime.graded_assignments; t tech105_runtime.graded_attempts; instrument jsonb; hash text;
 learner uuid; matches integer; q jsonb;
begin
 if p_action is null or p_action not in ('open','save','submit') then raise exception 'Invalid attempt operation'; end if;
 if p_join_code is null or octet_length(p_join_code)>64 or p_token is null or length(p_token)<>36
  or p_token!~'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then raise exception 'Valid classroom and attempt token required'; end if;
 select x.* into a from tech105_runtime.graded_assignments x join public.schools s on s.id=x.school_id and s.status='active'
 where x.join_code=upper(btrim(p_join_code)) for update of x;
 if not found then raise exception 'This assessment is unavailable'; end if;
 hash:=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 select * into t from tech105_runtime.graded_attempts where token_hash=hash for update;
 if t.id is not null and t.assignment_id<>a.id then raise exception 'This attempt is unavailable'; end if;
 if p_action='open' and (p_external_student_id is null or length(btrim(p_external_student_id)) not between 1 and 80) then raise exception 'Enter your school student ID'; end if;
 if t.id is not null and p_action='open' and lower(btrim(p_external_student_id))<>lower(t.external_student_id) then raise exception 'Use the saved student ID to resume'; end if;
 -- Confirmed receipts remain recoverable after expiry/end or instrument retirement.
 if t.submitted_at is not null then
  select public_payload into instrument from tech105_runtime.graded_instruments where assessment_id=a.assessment_id and version=a.instrument_version;
  return jsonb_build_object('attempt_id',t.id,'revision',t.revision,'answers',t.answers,'saved_at',t.saved_at,'receipt',tech105_runtime.graded_receipt(t.id),'assessment',instrument);
 end if;
 if a.status<>'active' or a.expires_at<=clock_timestamp() then raise exception 'This assessment session has ended; saved work is retained'; end if;
 select public_payload into instrument from tech105_runtime.graded_instruments where assessment_id=a.assessment_id and version=a.instrument_version and active;
 if instrument is null then raise exception 'This assessment is unavailable'; end if;
 if auth.uid() is not null and public.is_platform_owner() then raise exception 'Owner previews cannot create learner work; use a signed-out learner browser'; end if;
 if t.id is null then
  if p_action<>'open' then raise exception 'Open your attempt before saving'; end if;
  select count(*),(array_agg(s.id))[1] into matches,learner from public.gradebook_roster r
   join public.attendance_students s on s.id=r.student_id and s.school_id=a.school_id and s.active
   where r.gradebook_id=a.gradebook_id and r.active and lower(btrim(s.external_student_id))=lower(btrim(p_external_student_id));
  if matches<>1 then raise exception 'Student ID is not uniquely enrolled in this class; contact your instructor'; end if;
  if exists(select 1 from tech105_runtime.graded_attempts where assignment_id=a.id and student_id=learner) then
   raise exception 'An attempt already exists for this student; resume on the original browser'; end if;
  insert into tech105_runtime.graded_attempts(assignment_id,student_id,external_student_id,token_hash)
   values(a.id,learner,btrim(p_external_student_id),hash) returning * into t;
 end if;
 if not exists(select 1 from public.gradebook_roster r join public.attendance_students s on s.id=r.student_id
   where r.gradebook_id=a.gradebook_id and r.student_id=t.student_id and r.active and s.active and s.school_id=a.school_id)
 then raise exception 'Student is no longer actively enrolled; saved work is retained'; end if;
 if p_action='save' then
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text)>524288 then raise exception 'Invalid response draft'; end if;
  if exists(select 1 from jsonb_each(p_answers) e where jsonb_typeof(e.value) is distinct from 'string' or length(e.value#>>'{}')>20000
   or not exists(select 1 from jsonb_array_elements(instrument->'questions') as question(value) where question.value->>'key'=e.key)) then raise exception 'Draft contains an invalid response'; end if;
  if t.answers is distinct from p_answers then
   if p_revision is distinct from t.revision then raise exception 'DRAFT_CONFLICT: newer saved work exists' using errcode='40001'; end if;
   update tech105_runtime.graded_attempts set answers=p_answers,revision=revision+1,saved_at=clock_timestamp() where id=t.id returning * into t;
  end if;
 elsif p_action='submit' then
  if p_revision is distinct from t.revision then raise exception 'DRAFT_CONFLICT: save the latest responses before submitting' using errcode='40001'; end if;
  for q in select value from jsonb_array_elements(instrument->'questions') loop
   if coalesce(length(btrim(t.answers->>(q->>'key'))),0)=0 then raise exception 'Answer question % before submitting',q->>'number'; end if;
   if q->>'type'='mc' and not ((q->'options') ? (t.answers->>(q->>'key'))) then raise exception 'Choose a listed option for question %',q->>'number'; end if;
  end loop;
  update tech105_runtime.graded_attempts set submitted_at=clock_timestamp(),saved_at=clock_timestamp(),revision=revision+1 where id=t.id returning * into t;
  insert into tech105_runtime.graded_reviews(attempt_id) values(t.id);
 end if;
 return jsonb_build_object('attempt_id',t.id,'revision',t.revision,'answers',t.answers,'saved_at',t.saved_at,'receipt',tech105_runtime.graded_receipt(t.id),'assessment',instrument);
end $$;
create trigger tech105_graded_attempt_immutable before update on tech105_runtime.graded_attempts
for each row execute function tech105_runtime.guard_graded_attempt();

create function tech105_runtime.require_graded_access(p_gradebook_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare school uuid;
begin
 select school_id into school from public.gradebooks where id=p_gradebook_id;
 perform private.require_rpc_school(array[school]);
 if not public.can_access_gradebook(p_gradebook_id) then raise exception 'Gradebook access denied' using errcode='42501'; end if;
end $$;

create function tech105_runtime.graded_assignment_json(p_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',a.id,'section_id',a.section_id,'assessment_id',a.assessment_id,'instrument_version',a.instrument_version,
 'title',i.public_payload->>'title','join_code',a.join_code,'status',a.status,'expires_at',a.expires_at,'gradebook_id',a.gradebook_id,
 'gradebook_item_id',a.gradebook_item_id,'possible_score',(i.public_payload->>'points')::numeric,
 'course_weight_percent',(i.public_payload->>'courseWeightPercent')::numeric,
 'submitted_count',(select count(*) from tech105_runtime.graded_attempts t where t.assignment_id=a.id and t.submitted_at is not null))
 from tech105_runtime.graded_assignments a join tech105_runtime.graded_instruments i on i.assessment_id=a.assessment_id and i.version=a.instrument_version where a.id=p_id;
$$;
create function tech105_runtime.graded_receipt(p_attempt_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select case when t.submitted_at is null then null else jsonb_build_object(
 'submission_id',t.id,'submitted_at',t.submitted_at,'status',case when r.released_at is null then 'pending_review' else 'released' end,
 'score',r.released_score,'possible_score',(i.public_payload->>'points')::numeric,
 'percent',case when r.released_at is null then null else round(100*r.released_score/(i.public_payload->>'points')::numeric,2) end,
 'released_at',r.released_at,'feedback',case when r.released_at is null then null else r.released_feedback end,
 'marks',case when r.released_at is null then null else r.released_marks end) end
 from tech105_runtime.graded_attempts t join tech105_runtime.graded_assignments a on a.id=t.assignment_id
 join tech105_runtime.graded_instruments i on i.assessment_id=a.assessment_id and i.version=a.instrument_version
 left join tech105_runtime.graded_reviews r on r.attempt_id=t.id where t.id=p_attempt_id;
$$;

create function tech105_runtime.graded_mark_total(p_public jsonb,p_marks jsonb,p_complete boolean default false) returns numeric
language plpgsql immutable security invoker set search_path='' as $$
declare q jsonb; m jsonb; total numeric:=0; complete boolean:=true; score numeric;
begin
 if jsonb_typeof(p_marks) is distinct from 'object' or octet_length(p_marks::text)>524288 then raise exception 'Invalid marking data'; end if;
 if exists(select 1 from jsonb_object_keys(p_marks) k where not exists(select 1 from jsonb_array_elements(p_public->'questions') as question(value) where question.value->>'key'=k)) then raise exception 'Unknown question mark'; end if;
 for q in select value from jsonb_array_elements(p_public->'questions') loop
  m:=p_marks->(q->>'key');
  if m is null then complete:=false;continue;end if;
  if jsonb_typeof(m) is distinct from 'object' or jsonb_typeof(m->'feedback') is distinct from 'string'
   or length(m->>'feedback')>4000 or exists(select 1 from jsonb_object_keys(m) k where k not in ('score','feedback')) then raise exception 'Invalid question mark'; end if;
  if m->'score' is null or m->'score'='null'::jsonb then complete:=false;continue;end if;
  if jsonb_typeof(m->'score') is distinct from 'number' then raise exception 'Marks must be numeric or pending'; end if;
  score:=(m->>'score')::numeric;
  if score<0 or score>(q->>'points')::numeric then raise exception 'Mark exceeds question points'; end if;
  total:=total+score;
 end loop;
 if not complete then
  if p_complete then raise exception 'Every question must be marked before release'; end if;
  return null;
 end if;
 return total;
end $$;

create function tech105_runtime.graded_catalog(p_section_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.sections; gid uuid; count_g integer; items jsonb; statuses jsonb;
begin
 select * into s from public.sections where id=p_section_id;
 perform private.require_rpc_school(array[s.school_id]);
 if not (public.can_manage_school(s.school_id) or public.is_section_instructor(s.school_id,s.id)) then raise exception 'Section access denied' using errcode='42501'; end if;
 select count(*),(array_agg(id))[1] into count_g,gid from public.gradebooks where section_id=s.id and school_id=s.school_id;
 if count_g>1 then raise exception 'Class gradebook is ambiguous; contact the administrator'; end if;
 if gid is not null then perform tech105_runtime.require_graded_access(gid); end if;
 if exists(select 1 from public.gradebook_items where gradebook_id=gid and assessment_slug like 'tech105:%' group by assessment_slug having count(*)>1) then raise exception 'Assessment item mapping is ambiguous'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',i.assessment_id,'version',i.version,'title',i.public_payload->>'title',
  'points',(i.public_payload->>'points')::numeric,'courseWeightPercent',(i.public_payload->>'courseWeightPercent')::numeric,
  'gradebook_id',gid,'gradebook_item_id',item.id) order by i.assessment_id),'[]'::jsonb) into items
 from tech105_runtime.graded_instruments i left join public.gradebook_items item on item.gradebook_id=gid and item.assessment_slug='tech105:'||i.assessment_id
 where i.school_id=s.school_id and i.course_id=s.course_id and i.active
 and not exists(select 1 from tech105_runtime.graded_instruments newer where newer.assessment_id=i.assessment_id and newer.version>i.version and newer.active);
 select coalesce(jsonb_agg(jsonb_build_object('code',code,'label',label) order by label),'[]'::jsonb) into statuses
 from public.gradebook_statuses where gradebook_id=gid and active and requires_score;
 return jsonb_build_object('gradebook_id',gid,'instruments',items,'scoreStatusOptions',statuses);
end $$;

create function tech105_runtime.graded_start(p_section_id uuid,p_assessment_id text,p_gradebook_item_id uuid,p_score_status_code text,p_expires_at timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.sections; i tech105_runtime.graded_instruments; item public.gradebook_items; aid uuid;
begin
 select * into s from public.sections where id=p_section_id;
 select * into item from public.gradebook_items where id=p_gradebook_item_id;
 perform private.require_rpc_school(array[s.school_id,item.school_id]);
 perform tech105_runtime.require_graded_access(item.gradebook_id);
 if not exists(select 1 from public.gradebooks g where g.id=item.gradebook_id and g.section_id=s.id and g.school_id=s.school_id)
  or item.assessment_slug is distinct from 'tech105:'||p_assessment_id then raise exception 'Assessment item does not belong to this class'; end if;
 select * into i from tech105_runtime.graded_instruments where assessment_id=p_assessment_id and school_id=s.school_id and course_id=s.course_id and active order by version desc limit 1;
 if not found then raise exception 'Assessment is unavailable for this course'; end if;
 if not exists(select 1 from public.gradebook_statuses where gradebook_id=item.gradebook_id and code=p_score_status_code and active and requires_score) then raise exception 'Choose an active scored grade status'; end if;
 if p_expires_at is null or p_expires_at<=clock_timestamp() or p_expires_at>clock_timestamp()+interval '30 days' then raise exception 'Choose an expiry within the next 30 days'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_section_id::text||p_gradebook_item_id::text,0));
 select id into aid from tech105_runtime.graded_assignments where section_id=s.id and gradebook_item_id=item.id and status='active' and expires_at>clock_timestamp() order by created_at desc limit 1;
 if aid is null then
  insert into tech105_runtime.graded_assignments(school_id,section_id,gradebook_id,gradebook_item_id,assessment_id,instrument_version,join_code,score_status_code,expires_at,created_by)
  values(s.school_id,s.id,item.gradebook_id,item.id,i.assessment_id,i.version,upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),p_score_status_code,p_expires_at,auth.uid()) returning id into aid;
 end if;
 return tech105_runtime.graded_assignment_json(aid);
end $$;

create function tech105_runtime.graded_end(p_assignment_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a tech105_runtime.graded_assignments;
begin
 select * into a from tech105_runtime.graded_assignments where id=p_assignment_id for update;
 perform tech105_runtime.require_graded_access(a.gradebook_id);
 update tech105_runtime.graded_assignments set status='ended',ended_at=coalesce(ended_at,clock_timestamp()) where id=a.id;
 return tech105_runtime.graded_assignment_json(a.id);
end $$;

create function tech105_runtime.graded_list(p_section_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare catalog jsonb; rows jsonb;
begin
 catalog:=tech105_runtime.graded_catalog(p_section_id);
 select coalesce(jsonb_agg(tech105_runtime.graded_assignment_json(id) order by created_at desc),'[]'::jsonb) into rows
 from tech105_runtime.graded_assignments where section_id=p_section_id;
 return rows;
end $$;

create function tech105_runtime.graded_attempt_summary(p_attempt_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',t.id,'student_id',t.student_id,'student_name',s.display_name,'external_student_id',t.external_student_id,
 'submitted_at',t.submitted_at,'saved_at',t.saved_at,'score',case when r.released_revision=r.revision then r.released_score else tech105_runtime.graded_mark_total(i.public_payload,coalesce(r.marks,'{}'::jsonb)) end,
 'possible_score',(i.public_payload->>'points')::numeric,'status',case when t.submitted_at is null then 'draft'
 when r.released_revision=r.revision then 'released' when tech105_runtime.graded_mark_total(i.public_payload,r.marks) is not null then 'ready_to_release'
 when r.marks='{}'::jsonb then 'pending_review' else 'in_review' end)
 from tech105_runtime.graded_attempts t join public.attendance_students s on s.id=t.student_id
 join tech105_runtime.graded_assignments a on a.id=t.assignment_id
 join tech105_runtime.graded_instruments i on i.assessment_id=a.assessment_id and i.version=a.instrument_version
 left join tech105_runtime.graded_reviews r on r.attempt_id=t.id where t.id=p_attempt_id;
$$;

create function tech105_runtime.graded_attempt_list(p_assignment_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a tech105_runtime.graded_assignments; rows jsonb;
begin
 select * into a from tech105_runtime.graded_assignments where id=p_assignment_id;
 perform tech105_runtime.require_graded_access(a.gradebook_id);
 select coalesce(jsonb_agg(tech105_runtime.graded_attempt_summary(id) order by saved_at desc),'[]'::jsonb) into rows from tech105_runtime.graded_attempts where assignment_id=a.id;
 return rows;
end $$;

create function tech105_runtime.graded_review(p_attempt_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a tech105_runtime.graded_assignments; t tech105_runtime.graded_attempts; r tech105_runtime.graded_reviews; i tech105_runtime.graded_instruments; native_revision bigint;
begin
 select * into t from tech105_runtime.graded_attempts where id=p_attempt_id;
 select * into a from tech105_runtime.graded_assignments where id=t.assignment_id;
 perform tech105_runtime.require_graded_access(a.gradebook_id);
 if t.submitted_at is null then raise exception 'Work has not been submitted'; end if;
 select * into r from tech105_runtime.graded_reviews where attempt_id=t.id;
 select * into i from tech105_runtime.graded_instruments where assessment_id=a.assessment_id and version=a.instrument_version;
 select max(id) into native_revision from public.gradebook_revisions where gradebook_id=a.gradebook_id and attempt_id=r.gradebook_attempt_id;
 return jsonb_build_object('attempt',tech105_runtime.graded_attempt_summary(t.id),'assignment',tech105_runtime.graded_assignment_json(a.id),
 'assessment',i.public_payload,'private_payload',i.private_payload,'answers',t.answers,'marks',r.marks,'feedback',r.feedback,'review_revision',r.revision,
 'gradebook_attempt_id',r.gradebook_attempt_id,'gradebook_revision',r.gradebook_revision,'current_gradebook_revision',native_revision,'released_score',r.released_score,'released_at',r.released_at);
end $$;

create function tech105_runtime.graded_review_save(p_attempt_id uuid,p_expected_revision integer,p_marks jsonb,p_feedback text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a tech105_runtime.graded_assignments; t tech105_runtime.graded_attempts; r tech105_runtime.graded_reviews; payload jsonb;
begin
 select * into t from tech105_runtime.graded_attempts where id=p_attempt_id;
 select * into a from tech105_runtime.graded_assignments where id=t.assignment_id;
 perform tech105_runtime.require_graded_access(a.gradebook_id);
 if t.submitted_at is null then raise exception 'Work has not been submitted'; end if;
 select * into r from tech105_runtime.graded_reviews where attempt_id=t.id for update;
 if p_feedback is null or length(p_feedback)>8000 then raise exception 'Feedback must be at most 8000 characters'; end if;
 select public_payload into payload from tech105_runtime.graded_instruments where assessment_id=a.assessment_id and version=a.instrument_version;
 perform tech105_runtime.graded_mark_total(payload,p_marks);
 if r.marks is not distinct from p_marks and r.feedback=p_feedback then return tech105_runtime.graded_review(t.id); end if;
 if r.revision is distinct from p_expected_revision then raise exception 'REVIEW_CONFLICT: another instructor saved newer marks' using errcode='40001'; end if;
 update tech105_runtime.graded_reviews set marks=p_marks,feedback=p_feedback,revision=revision+1,saved_by=auth.uid(),saved_at=clock_timestamp() where attempt_id=t.id returning * into r;
 insert into tech105_runtime.graded_review_history(attempt_id,revision,marks,feedback,recorded_by) values(t.id,r.revision,r.marks,r.feedback,auth.uid());
 return tech105_runtime.graded_review(t.id);
end $$;

create function tech105_runtime.graded_release(p_attempt_id uuid,p_expected_revision integer,p_expected_gradebook_revision bigint default null,p_note text default '') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a tech105_runtime.graded_assignments; t tech105_runtime.graded_attempts; r tech105_runtime.graded_reviews; payload jsonb;
 total numeric; possible numeric; native_id uuid; native_revision bigint;
begin
 select * into t from tech105_runtime.graded_attempts where id=p_attempt_id;
 select * into a from tech105_runtime.graded_assignments where id=t.assignment_id;
 perform tech105_runtime.require_graded_access(a.gradebook_id);
 if t.submitted_at is null then raise exception 'Work has not been submitted'; end if;
 select * into r from tech105_runtime.graded_reviews where attempt_id=t.id for update;
 if r.revision is distinct from p_expected_revision then raise exception 'REVIEW_CONFLICT: reload the saved marking before release' using errcode='40001'; end if;
 -- An acknowledged-or-lost repeat release returns the same gradebook attempt.
 if r.released_revision=r.revision then return tech105_runtime.graded_review(t.id); end if;
 select public_payload into payload from tech105_runtime.graded_instruments where assessment_id=a.assessment_id and version=a.instrument_version;
 total:=tech105_runtime.graded_mark_total(payload,r.marks,true); possible:=(payload->>'points')::numeric;
 if p_note is null or length(p_note)>8000 then raise exception 'Release note must be at most 8000 characters'; end if;
 if not exists(select 1 from public.gradebook_items x where x.id=a.gradebook_item_id and x.gradebook_id=a.gradebook_id and x.school_id=a.school_id and x.assessment_slug='tech105:'||a.assessment_id)
 then raise exception 'Gradebook item mapping has changed; contact the administrator'; end if;
 if r.gradebook_attempt_id is null then
  if p_expected_gradebook_revision is not null then raise exception 'Unexpected existing grade revision' using errcode='40001'; end if;
  native_id:=public.record_gradebook_attempt(a.gradebook_id,a.gradebook_item_id,t.student_id,a.score_status_code,total,possible,'TECH105 submission '||t.id::text||case when p_note='' then '' else ': '||p_note end,null);
 else
  if coalesce(length(btrim(p_note)),0)=0 then raise exception 'A corrected release requires a reason'; end if;
  native_id:=public.correct_gradebook_attempt(a.gradebook_id,a.gradebook_item_id,t.student_id,a.score_status_code,total,possible,p_note,r.gradebook_attempt_id,p_expected_gradebook_revision);
 end if;
 select max(id) into native_revision from public.gradebook_revisions where gradebook_id=a.gradebook_id and attempt_id=native_id;
 if native_revision is null then raise exception 'Gradebook did not confirm a revision'; end if;
 update tech105_runtime.graded_reviews set gradebook_attempt_id=native_id,gradebook_revision=native_revision,released_score=total,
 released_feedback=r.feedback,released_marks=r.marks,released_revision=r.revision,released_at=clock_timestamp() where attempt_id=t.id;
 return tech105_runtime.graded_review(t.id);
end $$;

create function tech105_runtime.graded_gradebook(p_section_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare catalog jsonb; gid uuid; students jsonb;
begin
 catalog:=tech105_runtime.graded_catalog(p_section_id);gid:=(catalog->>'gradebook_id')::uuid;
 select coalesce(jsonb_agg(jsonb_build_object('student_id',s.id,'student_name',s.display_name,'external_student_id',s.external_student_id,
 'marks',coalesce((select jsonb_object_agg(i->>'id',jsonb_build_object('score',latest.score,'possible_score',latest.possible_score,
 'status',case when latest.score is not null and latest.possible_score>0 then 'graded' else 'pending' end,
 'gradebook_attempt_id',latest.id,'revision',latest.revision_id))
 from jsonb_array_elements(catalog->'instruments') i
 left join lateral(select x.* from public.gradebook_latest_attempts x where x.gradebook_id=gid and x.student_id=s.id and x.item_id=(i->>'gradebook_item_id')::uuid order by x.attempted_at desc,x.id desc limit 1) latest on true),'{}'::jsonb))
 order by s.display_name,s.id),'[]'::jsonb) into students
 from public.gradebook_roster r join public.attendance_students s on s.id=r.student_id
 where r.gradebook_id=gid and r.active and s.active;
 return jsonb_build_object('gradebook_id',gid,'instruments',catalog->'instruments','students',students);
end $$;

-- Revoke default EXECUTE for every helper introduced by this migration only.
do $permissions$
declare f record;
begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='tech105_runtime' and (p.proname like 'graded\_%' escape '\' or p.proname in ('require_graded_access','guard_graded_attempt','validate_graded_instrument')) loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 end loop;
end $permissions$;
grant execute on function tech105_runtime.graded_get(text),tech105_runtime.graded_student(text,text,text,text,integer,jsonb) to anon,authenticated;
grant execute on function tech105_runtime.graded_catalog(uuid),tech105_runtime.graded_start(uuid,text,uuid,text,timestamptz),tech105_runtime.graded_end(uuid),
 tech105_runtime.graded_list(uuid),tech105_runtime.graded_attempt_list(uuid),tech105_runtime.graded_review(uuid),
 tech105_runtime.graded_review_save(uuid,integer,jsonb,text),tech105_runtime.graded_release(uuid,integer,bigint,text),tech105_runtime.graded_gradebook(uuid) to authenticated;

create function public.get_tech105_graded_catalog(p_section_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_catalog(p_section_id) $$;
create function public.start_tech105_graded_assignment(p_section_id uuid,p_assessment_id text,p_gradebook_item_id uuid,p_score_status_code text,p_expires_at timestamptz) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_start(p_section_id,p_assessment_id,p_gradebook_item_id,p_score_status_code,p_expires_at) $$;
create function public.end_tech105_graded_assignment(p_assignment_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_end(p_assignment_id) $$;
create function public.list_tech105_graded_assignments(p_section_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_list(p_section_id) $$;
create function public.get_tech105_graded_assessment(p_join_code text) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_get(p_join_code) $$;
create function public.open_tech105_graded_attempt(p_join_code text,p_token text,p_external_student_id text) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_student('open',p_join_code,p_token,p_external_student_id) $$;
create function public.save_tech105_graded_attempt(p_join_code text,p_token text,p_revision integer,p_answers jsonb) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_student('save',p_join_code,p_token,null,p_revision,p_answers) $$;
create function public.submit_tech105_graded_attempt(p_join_code text,p_token text,p_revision integer) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_student('submit',p_join_code,p_token,null,p_revision) $$;
create function public.list_tech105_graded_attempts(p_assignment_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_attempt_list(p_assignment_id) $$;
create function public.get_tech105_graded_review(p_attempt_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_review(p_attempt_id) $$;
create function public.save_tech105_graded_review(p_attempt_id uuid,p_expected_revision integer,p_marks jsonb,p_feedback text) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_review_save(p_attempt_id,p_expected_revision,p_marks,p_feedback) $$;
create function public.release_tech105_graded_review(p_attempt_id uuid,p_expected_revision integer,p_expected_gradebook_revision bigint default null,p_note text default '') returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_release(p_attempt_id,p_expected_revision,p_expected_gradebook_revision,p_note) $$;
create function public.get_tech105_graded_gradebook(p_section_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select tech105_runtime.graded_gradebook(p_section_id) $$;
revoke all on function public.get_tech105_graded_catalog(uuid),public.start_tech105_graded_assignment(uuid,text,uuid,text,timestamptz),
 public.end_tech105_graded_assignment(uuid),public.list_tech105_graded_assignments(uuid),public.get_tech105_graded_assessment(text),
 public.open_tech105_graded_attempt(text,text,text),public.save_tech105_graded_attempt(text,text,integer,jsonb),public.submit_tech105_graded_attempt(text,text,integer),
 public.list_tech105_graded_attempts(uuid),public.get_tech105_graded_review(uuid),public.save_tech105_graded_review(uuid,integer,jsonb,text),
 public.release_tech105_graded_review(uuid,integer,bigint,text),public.get_tech105_graded_gradebook(uuid) from public,anon,authenticated;
grant execute on function public.get_tech105_graded_assessment(text),public.open_tech105_graded_attempt(text,text,text),
 public.save_tech105_graded_attempt(text,text,integer,jsonb),public.submit_tech105_graded_attempt(text,text,integer) to anon,authenticated;
grant execute on function public.get_tech105_graded_catalog(uuid),public.start_tech105_graded_assignment(uuid,text,uuid,text,timestamptz),
 public.end_tech105_graded_assignment(uuid),public.list_tech105_graded_assignments(uuid),public.list_tech105_graded_attempts(uuid),
 public.get_tech105_graded_review(uuid),public.save_tech105_graded_review(uuid,integer,jsonb,text),public.release_tech105_graded_review(uuid,integer,bigint,text),public.get_tech105_graded_gradebook(uuid) to authenticated;
commit;
