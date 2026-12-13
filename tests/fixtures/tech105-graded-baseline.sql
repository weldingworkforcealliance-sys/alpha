-- Synthetic local PostgreSQL contract fixture. NEVER run against a hosted project.
do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon;end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated;end if;
end $$;
create schema auth; create schema private;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user_id',true),'')::uuid $$;
create table public.schools(id uuid primary key,status text);
create table public.courses(id uuid primary key,school_id uuid references public.schools);
create table public.sections(id uuid primary key,school_id uuid references public.schools,course_id uuid references public.courses);
create table public.test_instructors(user_id uuid,school_id uuid,section_id uuid,active boolean default true);
create table public.gradebooks(id uuid primary key,school_id uuid,section_id uuid);
create table public.gradebook_items(id uuid primary key,school_id uuid,gradebook_id uuid,title text,assessment_slug text);
create table public.gradebook_statuses(gradebook_id uuid,code text,label text,active boolean,requires_score boolean);
create table public.attendance_students(id uuid primary key,school_id uuid,display_name text,external_student_id text,active boolean);
create table public.gradebook_students(gradebook_id uuid,student_id uuid,active boolean);
create view public.gradebook_roster as select e.gradebook_id,e.student_id,s.display_name,e.active from public.gradebook_students e join public.attendance_students s on s.id=e.student_id;
create table public.gradebook_attempts(id uuid primary key default gen_random_uuid(),gradebook_id uuid,item_id uuid,student_id uuid,attempted_at timestamptz default clock_timestamp());
create table public.gradebook_revisions(id bigint generated always as identity primary key,gradebook_id uuid,attempt_id uuid,status_code text,score numeric,possible_score numeric,note text);
create view public.gradebook_latest_attempts as select a.*,r.id revision_id,r.score,r.possible_score from public.gradebook_attempts a join public.gradebook_revisions r on r.attempt_id=a.id where not exists(select 1 from public.gradebook_revisions x where x.attempt_id=a.id and x.id>r.id);
create function public.is_platform_owner() returns boolean language sql stable as $$ select auth.uid()='00000000-0000-4000-8000-000000000003'::uuid $$;
create function public.can_manage_school(uuid) returns boolean language sql stable as $$ select public.is_platform_owner() $$;
create function public.is_section_instructor(uuid,uuid) returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.test_instructors where user_id=auth.uid() and school_id=$1 and section_id=$2 and active) $$;
create function public.can_access_gradebook(uuid) returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.gradebooks g where g.id=$1 and (public.can_manage_school(g.school_id) or public.is_section_instructor(g.school_id,g.section_id))) $$;
create function private.require_rpc_school(schools uuid[]) returns void language plpgsql stable security definer set search_path='' as $$
declare s uuid;first_school uuid;
begin
 if auth.uid() is null then raise exception 'School access denied' using errcode='42501';end if;
 foreach s in array schools loop
  if s is null or not (public.is_platform_owner() or exists(select 1 from public.test_instructors m join public.schools c on c.id=m.school_id
   where m.user_id=auth.uid() and m.school_id=s and m.active and c.status='active')) then raise exception 'School access denied' using errcode='42501';end if;
  if first_school is not null and first_school<>s then raise exception 'Cross-school references';end if;first_school:=s;
 end loop;
end $$;
-- Stubs exercise the real native RPC contract, including auth and revision checks.
create function public.record_gradebook_attempt(p_gradebook_id uuid,p_item_id uuid,p_student_id uuid,p_status_code text,p_score numeric default null,p_possible_score numeric default null,p_note text default '',p_attempt_id uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not public.can_access_gradebook(p_gradebook_id) then raise exception 'Gradebook access denied';end if;
 if p_attempt_id is not null then raise exception 'Use correction RPC';end if;
 if not exists(select 1 from public.gradebook_students where gradebook_id=p_gradebook_id and student_id=p_student_id and active) then raise exception 'Student is not actively enrolled';end if;
 if not exists(select 1 from public.gradebook_statuses where gradebook_id=p_gradebook_id and code=p_status_code and active and requires_score) then raise exception 'Choose an active grade status';end if;
 insert into public.gradebook_attempts(gradebook_id,item_id,student_id) values(p_gradebook_id,p_item_id,p_student_id) returning id into result;
 insert into public.gradebook_revisions(gradebook_id,attempt_id,status_code,score,possible_score,note) values(p_gradebook_id,result,p_status_code,p_score,p_possible_score,p_note);
 return result;
end $$;
create function public.correct_gradebook_attempt(p_gradebook_id uuid,p_item_id uuid,p_student_id uuid,p_status_code text,p_score numeric,p_possible_score numeric,p_note text,p_attempt_id uuid,p_expected_revision bigint)
returns uuid language plpgsql security definer set search_path='' as $$
declare latest bigint;
begin
 if not public.can_access_gradebook(p_gradebook_id) then raise exception 'Gradebook access denied';end if;
 perform 1 from public.gradebook_attempts where id=p_attempt_id and gradebook_id=p_gradebook_id and item_id=p_item_id and student_id=p_student_id for update;
 if not found then raise exception 'Attempt does not belong to this student and item';end if;
 select max(id) into latest from public.gradebook_revisions where attempt_id=p_attempt_id;
 if latest is distinct from p_expected_revision then raise exception 'Another instructor changed this grade' using errcode='40001';end if;
 if length(btrim(p_note))=0 then raise exception 'A correction requires a reason';end if;
 insert into public.gradebook_revisions(gradebook_id,attempt_id,status_code,score,possible_score,note) values(p_gradebook_id,p_attempt_id,p_status_code,p_score,p_possible_score,p_note);
 return p_attempt_id;
end $$;
