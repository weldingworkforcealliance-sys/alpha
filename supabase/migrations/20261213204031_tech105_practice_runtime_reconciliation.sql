-- Additive practice-only runtime. No course content, keys, activation or gradebook writes.
-- Existing generic and October runtime functions are deliberately left intact.
-- Generic submission is wrapped to prevent bypassing the TECH105 attempt contract.
-- Anonymous learners retain the existing join-code model. A high-entropy hashed
-- attempt token scopes every draft/receipt operation; instructor reports require auth.
begin;
do $assets$
begin
 if to_regclass('public.assessment_reference_assets') is null then
  create table public.assessment_reference_assets (
   assessment_slug text not null references public.assessment_modules(slug),
   asset_key text not null, title text not null, image_url text not null,
   original_image_url text, notes text, sort_order integer not null default 0,
   created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
   primary key(assessment_slug,asset_key)
  );
  alter table public.assessment_reference_assets enable row level security;
  revoke all on public.assessment_reference_assets from public,anon,authenticated;
 end if;
end $assets$;
-- TECH105 additive classroom runtime. Preserve existing classroom identity and submissions.
create schema if not exists tech105_runtime;
revoke all on schema tech105_runtime from public;
grant usage on schema tech105_runtime to anon, authenticated;
alter table public.assessment_questions add column if not exists interaction_config jsonb;
alter table public.assessment_questions add column if not exists grading_config jsonb;

create table tech105_runtime.drafts (
 token_hash text primary key,
 classroom_session_id uuid not null references public.classroom_sessions(id) on delete cascade,
 student_name text not null,
 student_id text not null,
 answers jsonb not null default '{}'::jsonb,
 revision integer not null default 0,
 saved_at timestamptz not null default now(),
 submission_id uuid references public.classroom_submissions(id) on delete restrict
);
create unique index drafts_session_identity on tech105_runtime.drafts(classroom_session_id,lower(btrim(student_id)));
create index drafts_submission_idx on tech105_runtime.drafts(submission_id);
alter table tech105_runtime.drafts enable row level security;
revoke all on tech105_runtime.drafts from public,anon,authenticated;

create function tech105_runtime.number_value(p_value text) returns numeric
language plpgsql immutable security invoker set search_path='' as $$
declare v text; m text[]; result numeric;
begin
 if p_value is null or length(p_value)>100 then return null; end if;
 v:=btrim(p_value);
 if v ~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)$' then return v::numeric; end if;
 m:=regexp_match(v,'^([+-]?)([0-9]+)[[:space:]]+([0-9]+)/([0-9]+)$');
 if m is not null then
  if m[4]::numeric=0 then return null; end if;
  result:=m[2]::numeric+m[3]::numeric/m[4]::numeric;
  return case when m[1]='-' then -result else result end;
 end if;
 m:=regexp_match(v,'^([+-]?[0-9]+)/([0-9]+)$');
 if m is not null and m[2]::numeric<>0 then return m[1]::numeric/m[2]::numeric; end if;
 return null;
exception when numeric_value_out_of_range or invalid_text_representation or division_by_zero then return null;
end $$;
revoke all on function tech105_runtime.number_value(text) from public,anon,authenticated;

create function tech105_runtime.grade(p_config jsonb,p_public jsonb,p_answer text) returns boolean
language plpgsql immutable security invoker set search_path='' as $$
declare r jsonb; v numeric; points jsonb; rev jsonb; reading jsonb; z jsonb; distance numeric:=0;
 a jsonb; b jsonb; i integer; actual numeric; factor numeric;
begin
 if p_config->>'kind'='numeric' then
  v:=tech105_runtime.number_value(p_answer);
  return coalesce(abs(v-(p_config->>'value')::numeric)<=(p_config->>'tolerance')::numeric,false);
 end if;
 if p_config->>'kind'<>'measurement' or p_answer is null or length(p_answer)>2000 then return false; end if;
 begin r:=p_answer::jsonb; exception when invalid_text_representation then return false; end;
 if jsonb_typeof(r) is distinct from 'object' then return false; end if;
 v:=tech105_runtime.number_value(r->>'value');
 if v is null or r->>'viewport_id' is distinct from p_public->>'viewport_id'
  or r->>'unit' is distinct from p_public->'reference'->>'unit'
  or r->>'mode' is distinct from p_config->>'mode' then return false; end if;
 if r->'reference_points' not in ('["R0","R1"]'::jsonb,'["R1","R0"]'::jsonb) or r->'reference_points' is null then return false; end if;
 if tech105_runtime.number_value(r->>'reference_length') is distinct from (p_public->'reference'->>'actual_length')::numeric then return false; end if;
 points:=p_config->'points';
 select jsonb_agg(value order by ord desc) into rev from jsonb_array_elements(points) with ordinality as e(value,ord);
 if r->'points' is distinct from points and r->'points' is distinct from rev then return false; end if;
 if jsonb_typeof(r->'readings') is distinct from 'array' or jsonb_array_length(r->'readings') not between 1 and 8 then return false; end if;
 -- Recompute length from the stored model geometry; never trust a client-computed score.
 for i in 0..jsonb_array_length(points)-2 loop
  a:=p_public->'points'->(points->>i);b:=p_public->'points'->(points->>(i+1));
  if r->>'mode'='horizontal_offset' then distance:=distance+abs((a->>0)::numeric-(b->>0)::numeric);
  elsif r->>'mode'='vertical_offset' then distance:=distance+abs((a->>1)::numeric-(b->>1)::numeric);
  else distance:=distance+sqrt(power((a->>0)::numeric-(b->>0)::numeric,2)+power((a->>1)::numeric-(b->>1)::numeric,2));end if;
 end loop;
 a:=p_public->'reference'->'endpoints'->'R0';b:=p_public->'reference'->'endpoints'->'R1';
 factor:=(p_public->'reference'->>'actual_length')::numeric/sqrt(power((a->>0)::numeric-(b->>0)::numeric,2)+power((a->>1)::numeric-(b->>1)::numeric,2));
 actual:=distance*factor;
 if abs(v-actual)>(p_config->>'tolerance')::numeric then return false; end if;
 if not exists(select 1 from jsonb_array_elements(r->'readings') e where e->'points'=r->'points' and e->>'mode'=r->>'mode' and abs(coalesce(tech105_runtime.number_value(e->>'value'),-1e50)-actual)<=(p_config->>'tolerance')::numeric) then return false; end if;
 for z in select value from jsonb_array_elements(p_config->'required_zooms') loop
  if not exists(select 1 from jsonb_array_elements(r->'readings') e where
    e->'points'=r->'points' and e->>'mode'=r->>'mode' and e->'zoom'=z
    and abs(coalesce(tech105_runtime.number_value(e->>'value'),-1e50)-actual)<=(p_config->>'tolerance')::numeric)
  then return false;end if;
 end loop;
 return true;
exception when others then return false;
end $$;
revoke all on function tech105_runtime.grade(jsonb,jsonb,text) from public,anon,authenticated;

create function tech105_runtime.receipt(p_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('submission_id',s.id,'submitted_at',s.submitted_at,'score_visible',m.show_student_score)
 ||case when m.show_student_score then jsonb_build_object('score',s.score,'possible_score',s.possible_score,'percent',round(100.0*s.score/greatest(s.possible_score,1))) else '{}'::jsonb end
 from public.classroom_submissions s join public.classroom_sessions c on c.id=s.classroom_session_id
 join public.assessment_modules m on m.slug=c.assessment_slug where s.id=p_id;
$$;
revoke all on function tech105_runtime.receipt(uuid) from public,anon,authenticated;

create function tech105_runtime.attempt(
 p_action text,p_join_code text,p_token text,p_name text default null,p_student_id text default null,
 p_revision integer default null,p_answers jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.classroom_sessions; d tech105_runtime.drafts; h text; result jsonb; v_count integer;
begin
 if p_join_code is null or octet_length(p_join_code)>128 or length(btrim(p_join_code)) not between 4 and 32 then raise exception 'A valid class code is required';end if;
 if p_token is null or p_token !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then raise exception 'A valid attempt token is required';end if;
 if p_action not in ('open','save','submit') then raise exception 'Invalid attempt operation';end if;
 h:=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 select * into s from public.classroom_sessions where join_code=upper(btrim(p_join_code)) for update;
 if s.id is null or s.assessment_slug not like 'tech105\_bp\_%' escape '\' then raise exception 'This classroom is unavailable';end if;
 if not exists(select 1 from public.schools sch where sch.id=s.school_id and sch.status='active') then raise exception 'Student session unavailable' using errcode='42501'; end if;
 select * into d from tech105_runtime.drafts where token_hash=h for update;
 if d.token_hash is not null and d.classroom_session_id<>s.id then raise exception 'This attempt is unavailable';end if;
 if d.token_hash is not null and p_action='open' and
  (d.student_name is distinct from btrim(p_name) or lower(d.student_id) is distinct from lower(btrim(p_student_id)))
 then raise exception 'Use the saved attempt identity to resume';end if;
 if d.submission_id is not null then
  return jsonb_build_object('revision',d.revision,'answers',d.answers,'saved_at',d.saved_at,'receipt',tech105_runtime.receipt(d.submission_id));
 end if;
 if not exists(select 1 from public.assessment_modules m where m.slug=s.assessment_slug and m.active) then raise exception 'This assessment is unavailable'; end if;
 if s.status<>'active' or s.expires_at<=clock_timestamp() then raise exception 'This class session has ended. Your local work remains on this device.';end if;
 if p_action='open' and d.token_hash is null then
  if p_name is null or length(btrim(p_name)) not between 2 and 120 or p_student_id is null or length(btrim(p_student_id)) not between 1 and 80 then raise exception 'Enter your name and student ID';end if;
  if exists(select 1 from public.classroom_submissions where classroom_session_id=s.id and lower(btrim(student_id))=lower(btrim(p_student_id)))
   or exists(select 1 from tech105_runtime.drafts where classroom_session_id=s.id and lower(btrim(student_id))=lower(btrim(p_student_id))) then
   raise exception 'An attempt already exists for this identity. Resume on the original browser or ask your instructor.';end if;
  select count(*) into v_count from tech105_runtime.drafts where classroom_session_id=s.id;
  if v_count>=60 then raise exception 'This classroom has reached its attempt capacity';end if;
  insert into tech105_runtime.drafts(token_hash,classroom_session_id,student_name,student_id)
   values(h,s.id,btrim(p_name),btrim(p_student_id)) returning * into d;
 end if;
 if d.token_hash is null then raise exception 'Open the attempt before saving';end if;
 if p_action='save' then
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text)>65536 then raise exception 'Invalid draft';end if;
  if exists(select 1 from jsonb_each(p_answers) e where jsonb_typeof(e.value) is distinct from 'string' or length(e.value#>>'{}')>2000 or not exists(select 1 from public.assessment_questions q where q.assessment_slug=s.assessment_slug and q.question_key=e.key)) then raise exception 'Draft contains an invalid answer';end if;
  -- Retrying an acknowledged-or-lost identical save must not duplicate or reject the work.
  if d.answers is distinct from p_answers then
   if p_revision is distinct from d.revision then raise exception 'DRAFT_CONFLICT: Newer saved work exists. Reload the saved version before editing.';end if;
   update tech105_runtime.drafts set answers=p_answers,revision=revision+1,saved_at=clock_timestamp() where token_hash=h returning * into d;
  end if;
 elsif p_action='submit' then
  if p_revision is distinct from d.revision then raise exception 'DRAFT_CONFLICT: Save the latest answers before submitting';end if;
  result:=tech105_runtime.submit_assessment(p_join_code,d.student_name,d.student_id,'',d.answers);
  if nullif(result->>'submission_id','') is null then raise exception 'Submission receipt unavailable';end if;
  update tech105_runtime.drafts set submission_id=(result->>'submission_id')::uuid,revision=revision+1,saved_at=clock_timestamp() where token_hash=h returning * into d;
 end if;
 return jsonb_build_object('revision',d.revision,'answers',d.answers,'saved_at',d.saved_at,'receipt',case when d.submission_id is not null then tech105_runtime.receipt(d.submission_id) else null end);
end $$;
revoke all on function tech105_runtime.attempt(text,text,text,text,text,integer,jsonb) from public,anon,authenticated;
grant execute on function tech105_runtime.attempt(text,text,text,text,text,integer,jsonb) to anon,authenticated;

create function public.open_tech105_classroom_attempt(p_join_code text,p_token text,p_student_name text,p_student_id text)
returns jsonb language sql security invoker set search_path='' as $$
 select tech105_runtime.attempt('open',p_join_code,p_token,p_student_name,p_student_id);
$$;
create function public.save_tech105_classroom_attempt(p_join_code text,p_token text,p_revision integer,p_answers jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select tech105_runtime.attempt('save',p_join_code,p_token,null,null,p_revision,p_answers);
$$;
create function public.submit_tech105_classroom_attempt(p_join_code text,p_token text,p_revision integer)
returns jsonb language sql security invoker set search_path='' as $$
 select tech105_runtime.attempt('submit',p_join_code,p_token,null,null,p_revision);
$$;
revoke all on function public.open_tech105_classroom_attempt(text,text,text,text) from public;
revoke all on function public.save_tech105_classroom_attempt(text,text,integer,jsonb) from public;
revoke all on function public.submit_tech105_classroom_attempt(text,text,integer) from public;
grant execute on function public.open_tech105_classroom_attempt(text,text,text,text),public.save_tech105_classroom_attempt(text,text,integer,jsonb),public.submit_tech105_classroom_attempt(text,text,integer) to anon,authenticated;


CREATE OR REPLACE FUNCTION tech105_runtime.get_assessment(p_join_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.classroom_sessions; payload jsonb;
begin
  -- Bound raw input before trimming, lookup, or cleanup work.
  if p_join_code is null or octet_length(p_join_code)>128 then raise exception 'A valid class code is required'; end if;
  if char_length(btrim(p_join_code))<4 or char_length(btrim(p_join_code))>32 then raise exception 'A valid class code is required'; end if;
  select * into s from public.classroom_sessions where join_code=upper(trim(p_join_code)) and status='active' and expires_at>now();
  if s.id is null then raise exception 'This class code is invalid or the session has ended'; end if;
 if not exists(select 1 from public.schools sch where sch.id=s.school_id and sch.status='active') then raise exception 'Student session unavailable' using errcode='42501'; end if;
  if s.assessment_slug not like 'tech105\_bp\_%' escape '\' then return public.get_classroom_assessment(p_join_code); end if;
  select jsonb_build_object(
    'session',jsonb_build_object(
      'session_id',s.id,'session_name','Live Welding Class','assessment_title',m.title,'question_count',count(q.id),
      'expected_students',s.expected_students,'instructions',m.instructions,'allow_team_members',m.allow_team_members,
      'reference_title',m.reference_title,'reference_image_url',m.reference_image_url,'reference_body',m.reference_body,
      'reference_assets',coalesce((select jsonb_agg(jsonb_build_object('key',a.asset_key,'title',a.title,'image_url',a.image_url,'original_image_url',a.original_image_url,'notes',a.notes) order by a.sort_order,a.asset_key) from public.assessment_reference_assets a where a.assessment_slug=m.slug),'[]'::jsonb),
      'show_student_score',m.show_student_score,'runtime_version',case when m.slug like 'tech105_bp_%' then 2 else 0 end
    ),
    'questions',coalesce(jsonb_agg(jsonb_build_object('key',q.question_key,'number',q.question_number,'type',q.question_type,'text',q.question_text,'domain',q.domain,'options',q.options,'interaction',q.interaction_config) order by q.question_number),'[]'::jsonb)
  ) into payload
  from public.assessment_modules m join public.assessment_questions q on q.assessment_slug=m.slug
  where m.slug=s.assessment_slug and m.active
  group by m.slug,m.title,m.instructions,m.allow_team_members,m.reference_title,m.reference_image_url,m.reference_body,m.show_student_score;
  if payload is null then raise exception 'This assessment is unavailable'; end if;
  return payload;
end $function$
;
CREATE OR REPLACE FUNCTION tech105_runtime.submit_assessment(p_join_code text, p_student_name text, p_student_id text, p_team_members text, p_answers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s public.classroom_sessions%rowtype; q record; total integer:=0; correct integer:=0; normalized text;
  domains jsonb:='{}'::jsonb; domain_row jsonb; v_count integer:=0; v_submission_id uuid;
begin
  -- Bound raw input before trimming, lookup, or cleanup work.
  if p_join_code is null or octet_length(p_join_code)>128 then raise exception 'A valid class code is required'; end if;
  if p_join_code is null or char_length(btrim(p_join_code))<4 or char_length(btrim(p_join_code))>32 then raise exception 'A valid class code is required'; end if;
  if p_student_name is null or char_length(btrim(p_student_name))<2 or char_length(btrim(p_student_name))>120 then raise exception 'Student name must be between 2 and 120 characters'; end if;
  if p_student_id is null or char_length(btrim(p_student_id))<1 or char_length(btrim(p_student_id))>80 then raise exception 'Student ID must be between 1 and 80 characters'; end if;
  if char_length(coalesce(p_team_members,''))>500 then raise exception 'Team member list is too long'; end if;
  if jsonb_typeof(p_answers) is distinct from 'object' then raise exception 'Every question must be answered'; end if;
  if octet_length(p_answers::text)>65536 then raise exception 'Assessment response is too large'; end if;
  select * into s from public.classroom_sessions
   where join_code=upper(btrim(p_join_code)) and status='active' and expires_at>clock_timestamp() for update;
  if s.id is null then raise exception 'This class session has ended'; end if;
 if not exists(select 1 from public.schools sch where sch.id=s.school_id and sch.status='active') then raise exception 'Student session unavailable' using errcode='42501'; end if;
  if exists(select 1 from public.classroom_submissions sub where sub.classroom_session_id=s.id and lower(btrim(sub.student_id))=lower(btrim(p_student_id))) then raise exception 'This Student ID has already submitted'; end if;
  select count(*)::integer into v_count from public.classroom_submissions sub where sub.classroom_session_id=s.id;
  if v_count>=60 then raise exception 'This class session has reached its student capacity'; end if;
  for q in select * from public.assessment_questions aq where aq.assessment_slug=s.assessment_slug order by aq.question_number loop
    total:=total+1;
    if jsonb_typeof(p_answers->q.question_key) is distinct from 'string' then raise exception 'Answers must be text'; end if;
    if not (p_answers ? q.question_key) or char_length(btrim(coalesce(p_answers->>q.question_key,'')))=0 then raise exception 'Every question must be answered'; end if;
    if char_length(p_answers->>q.question_key)>2000 then raise exception 'An assessment answer is too long'; end if;
    if q.grading_config->>'kind'='numeric' and tech105_runtime.number_value(p_answers->>q.question_key) is null then raise exception 'Question %: enter a valid number or fraction in the requested unit',q.question_number; end if;
    normalized:=lower(btrim(p_answers->>q.question_key));
    domain_row:=coalesce(domains->q.domain,jsonb_build_object('correct',0,'total',0));
    domain_row:=jsonb_set(domain_row,'{total}',to_jsonb((domain_row->>'total')::integer+1));
    if (q.grading_config is not null and tech105_runtime.grade(q.grading_config,q.interaction_config,p_answers->>q.question_key))
       or (q.grading_config is null and ((q.question_type='mc' and upper(normalized)=upper(q.correct_answer))
       or (q.question_type='text' and exists(select 1 from jsonb_array_elements_text(coalesce(q.accepted_answers,'[]'::jsonb)) a where lower(btrim(a))=normalized)))) then
      correct:=correct+1;
      domain_row:=jsonb_set(domain_row,'{correct}',to_jsonb((domain_row->>'correct')::integer+1));
    end if;
    domains:=jsonb_set(domains,array[q.domain],domain_row,true);
  end loop;
  if total=0 then raise exception 'This assessment has no questions'; end if;
  if (select count(*) from jsonb_object_keys(p_answers))<>total then raise exception 'Every question must be answered'; end if;
  insert into public.classroom_submissions(classroom_session_id,student_name,student_id,team_members,answers,score,possible_score,domain_scores)
  values(s.id,btrim(p_student_name),btrim(p_student_id),nullif(btrim(coalesce(p_team_members,'')),''),p_answers,correct,total,domains) returning id into v_submission_id;
  return tech105_runtime.receipt(v_submission_id);
end;
$function$
;
CREATE OR REPLACE FUNCTION tech105_runtime.grade(p_config jsonb, p_public jsonb, p_answer text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare r jsonb; v numeric; points jsonb; rev jsonb; reading jsonb; z jsonb; distance numeric:=0;
 a jsonb; b jsonb; i integer; actual numeric; factor numeric;
begin
 if p_config->>'kind'='numeric' then
  if p_config->>'format'='decimal' and btrim(p_answer) !~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)$' then return false; end if;
  v:=tech105_runtime.number_value(p_answer);
  return coalesce(abs(v-(p_config->>'value')::numeric)<=(p_config->>'tolerance')::numeric,false);
 end if;
 if p_config->>'kind'<>'measurement' or p_answer is null or length(p_answer)>2000 then return false; end if;
 begin r:=p_answer::jsonb; exception when invalid_text_representation then return false; end;
 if jsonb_typeof(r) is distinct from 'object' then return false; end if;
 v:=tech105_runtime.number_value(r->>'value');
 if v is null or r->>'viewport_id' is distinct from p_public->>'viewport_id'
  or r->>'unit' is distinct from p_public->'reference'->>'unit'
  or r->>'mode' is distinct from p_config->>'mode' then return false; end if;
 if r->'reference_points' not in ('["R0","R1"]'::jsonb,'["R1","R0"]'::jsonb) or r->'reference_points' is null then return false; end if;
 if tech105_runtime.number_value(r->>'reference_length') is distinct from (p_public->'reference'->>'actual_length')::numeric then return false; end if;
 points:=p_config->'points';
 select jsonb_agg(value order by ord desc) into rev from jsonb_array_elements(points) with ordinality as e(value,ord);
 if r->'points' is distinct from points and r->'points' is distinct from rev then return false; end if;
 if jsonb_typeof(r->'readings') is distinct from 'array' or jsonb_array_length(r->'readings') not between 1 and 8 then return false; end if;
 -- Recompute length from the stored model geometry; never trust a client-computed score.
 for i in 0..jsonb_array_length(points)-2 loop
  a:=p_public->'points'->(points->>i);b:=p_public->'points'->(points->>(i+1));
  if r->>'mode'='horizontal_offset' then distance:=distance+abs((a->>0)::numeric-(b->>0)::numeric);
  elsif r->>'mode'='vertical_offset' then distance:=distance+abs((a->>1)::numeric-(b->>1)::numeric);
  else distance:=distance+sqrt(power((a->>0)::numeric-(b->>0)::numeric,2)+power((a->>1)::numeric-(b->>1)::numeric,2));end if;
 end loop;
 a:=p_public->'reference'->'endpoints'->'R0';b:=p_public->'reference'->'endpoints'->'R1';
 factor:=(p_public->'reference'->>'actual_length')::numeric/sqrt(power((a->>0)::numeric-(b->>0)::numeric,2)+power((a->>1)::numeric-(b->>1)::numeric,2));
 actual:=distance*factor;
 if abs(v-actual)>(p_config->>'tolerance')::numeric then return false; end if;
 if not exists(select 1 from jsonb_array_elements(r->'readings') e where e->'points'=r->'points' and e->>'mode'=r->>'mode' and abs(coalesce(tech105_runtime.number_value(e->>'value'),-1e50)-actual)<=(p_config->>'tolerance')::numeric) then return false; end if;
 for z in select value from jsonb_array_elements(p_config->'required_zooms') loop
  if not exists(select 1 from jsonb_array_elements(r->'readings') e where
    e->'points'=r->'points' and e->>'mode'=r->>'mode' and e->'zoom'=z
    and abs(coalesce(tech105_runtime.number_value(e->>'value'),-1e50)-actual)<=(p_config->>'tolerance')::numeric)
  then return false;end if;
 end loop;
 return true;
exception when others then return false;
end $function$
;
CREATE OR REPLACE FUNCTION tech105_runtime.get_report(p_submission_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare payload jsonb;
begin
  if to_regprocedure('private.require_rpc_school(uuid[])') is not null then
    perform private.require_rpc_school(case when p_submission_id is null then array[]::uuid[] else array[(select school_id from public.classroom_submissions where id=p_submission_id)] end);
  end if;
  if auth.uid() is null then raise exception 'Instructor login required'; end if;

  if not exists(select 1 from public.classroom_submissions sub join public.classroom_sessions s on s.id=sub.classroom_session_id where sub.id=p_submission_id and s.assessment_slug like 'tech105\_bp\_%' escape '\') then return public.get_classroom_submission_report(p_submission_id); end if;
  select jsonb_build_object(
    'submission',jsonb_build_object(
      'id',sub.id,
      'student_name',sub.student_name,
      'student_id',sub.student_id,
      'team_members',sub.team_members,
      'score',sub.score,
      'possible_score',sub.possible_score,
      'percent',round(100.0*sub.score/greatest(sub.possible_score,1)),
      'submitted_at',sub.submitted_at,
      'domain_scores',sub.domain_scores,
      'assessment_title',m.title
    ),
    'questions',jsonb_agg(
      jsonb_build_object(
        'key',q.question_key,
        'number',q.question_number,
        'domain',q.domain,
        'text',q.question_text,
        'options',q.options,
        'student_answer',sub.answers->>q.question_key,
        'correct_answer',q.correct_answer,
        'is_correct',case
          when q.grading_config is not null then tech105_runtime.grade(q.grading_config,q.interaction_config,sub.answers->>q.question_key)
          when q.question_type='mc' then upper(trim(coalesce(sub.answers->>q.question_key,'')))=upper(q.correct_answer)
          else exists(
            select 1
            from jsonb_array_elements_text(coalesce(q.accepted_answers,'[]'::jsonb)) a
            where lower(trim(a))=lower(trim(coalesce(sub.answers->>q.question_key,'')))
          )
        end,
        'explanation',q.explanation
      ) order by q.question_number
    )
  ) into payload
  from public.classroom_submissions sub
  join public.classroom_sessions s on s.id=sub.classroom_session_id
  join public.assessment_modules m on m.slug=s.assessment_slug
  join public.assessment_questions q on q.assessment_slug=s.assessment_slug
  where sub.id=p_submission_id
    and s.assessment_slug like 'tech105\_bp\_%' escape '\'
    and (s.instructor_id=auth.uid() or public.is_platform_owner())
  group by sub.id,sub.student_name,sub.student_id,sub.team_members,sub.score,
           sub.possible_score,sub.submitted_at,sub.domain_scores,m.title;

  if payload is null then raise exception 'Report not found or permission denied'; end if;
  return payload;
end;
$function$
;

-- Only capability-based operations and authenticated reports are exposed.
revoke all on function tech105_runtime.get_assessment(text) from public,anon,authenticated;
revoke all on function tech105_runtime.submit_assessment(text,text,text,text,jsonb) from public,anon,authenticated;
revoke all on function tech105_runtime.get_report(uuid) from public,anon,authenticated;
grant execute on function tech105_runtime.get_assessment(text) to anon,authenticated;
grant execute on function tech105_runtime.get_report(uuid) to authenticated;

create function public.get_tech105_classroom_assessment(p_join_code text)
returns jsonb language sql security invoker set search_path='' as $$
 select tech105_runtime.get_assessment(p_join_code);
$$;
create function public.get_tech105_classroom_submission_report(p_submission_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select tech105_runtime.get_report(p_submission_id);
$$;
revoke all on function public.get_tech105_classroom_assessment(text) from public,anon,authenticated;
revoke all on function public.get_tech105_classroom_submission_report(uuid) from public,anon,authenticated;
grant execute on function public.get_tech105_classroom_assessment(text) to anon,authenticated;
grant execute on function public.get_tech105_classroom_submission_report(uuid) to authenticated;

-- Retain the installed generic implementation verbatim under a private name.
-- The old public endpoint cannot be used to bypass TECH105 draft/geometry grading.
alter function public.submit_classroom_assessment_v2(text,text,text,text,jsonb) set schema tech105_runtime;
alter function tech105_runtime.submit_classroom_assessment_v2(text,text,text,text,jsonb) rename to legacy_submit_classroom_assessment_v2;
revoke all on function tech105_runtime.legacy_submit_classroom_assessment_v2(text,text,text,text,jsonb) from public,anon,authenticated;
create function tech105_runtime.submit_generic(p_join_code text,p_student_name text,p_student_id text,p_team_members text,p_answers jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_join_code is null or octet_length(p_join_code)>128 or length(btrim(p_join_code)) not between 4 and 32 then raise exception 'A valid class code is required'; end if;
 if exists(select 1 from public.classroom_sessions s where s.join_code=upper(btrim(p_join_code)) and s.assessment_slug like 'tech105\_bp\_%' escape '\') then
  raise exception 'Use the TECH105 saved attempt to submit this activity';
 end if;
 return tech105_runtime.legacy_submit_classroom_assessment_v2(p_join_code,p_student_name,p_student_id,p_team_members,p_answers);
end $$;
revoke all on function tech105_runtime.submit_generic(text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function tech105_runtime.submit_generic(text,text,text,text,jsonb) to anon,authenticated;
create function public.submit_classroom_assessment_v2(p_join_code text,p_student_name text,p_student_id text,p_team_members text,p_answers jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select tech105_runtime.submit_generic(p_join_code,p_student_name,p_student_id,p_team_members,p_answers);
$$;
revoke all on function public.submit_classroom_assessment_v2(text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.submit_classroom_assessment_v2(text,text,text,text,jsonb) to anon,authenticated;
commit;
