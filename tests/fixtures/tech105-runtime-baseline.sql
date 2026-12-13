-- Synthetic local-only schema contract; never run this fixture on a hosted database.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user_id',true),'')::uuid $$;
create function public.is_platform_owner() returns boolean language sql stable as $$ select false $$;
create table public.schools(id uuid primary key,status text not null);
insert into public.schools values('50000000-0000-4000-8000-000000000001','active');
create table public.assessment_modules (
 slug text primary key, title text not null, instructions text, allow_team_members boolean default false,
 reference_title text, reference_image_url text, reference_body text, show_student_score boolean default false, active boolean default true
);
create table public.assessment_questions (
 id uuid primary key default gen_random_uuid(), assessment_slug text references public.assessment_modules,
 question_key text, question_number integer, question_type text, question_text text, domain text,
 options jsonb, correct_answer text, accepted_answers jsonb, explanation text,
 unique(assessment_slug,question_key)
);
create table public.classroom_sessions (
 id uuid primary key default gen_random_uuid(), join_code text unique, assessment_slug text references public.assessment_modules,
 instructor_id uuid, school_id uuid default '50000000-0000-4000-8000-000000000001', expected_students integer default 17, status text default 'active', expires_at timestamptz default now()+interval '1 hour'
);
create table public.classroom_submissions (
 id uuid primary key default gen_random_uuid(), classroom_session_id uuid references public.classroom_sessions,
 student_name text, student_id text, school_id uuid default '50000000-0000-4000-8000-000000000001', team_members text, answers jsonb, score integer not null,
 possible_score integer not null, domain_scores jsonb, submitted_at timestamptz default now()
);
create function public.get_classroom_assessment(text) returns jsonb language sql as $$ select '{"generic":true}'::jsonb $$;
create function public.get_classroom_submission_report(uuid) returns jsonb language sql as $$ select '{"generic":true}'::jsonb $$;
create function public.submit_classroom_assessment_v2(text,text,text,text,jsonb) returns jsonb language sql as $$ select '{"generic":true}'::jsonb $$;
alter table public.assessment_modules enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.classroom_sessions enable row level security;
alter table public.classroom_submissions enable row level security;
