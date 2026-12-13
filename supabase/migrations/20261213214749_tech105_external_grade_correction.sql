-- Preserve idempotent retries while allowing an explicitly reviewed native grade correction.
-- The existing correct_gradebook_attempt RPC still validates the expected revision and reason.
begin;
create or replace function tech105_runtime.graded_release(p_attempt_id uuid,p_expected_revision integer,p_expected_gradebook_revision bigint default null,p_note text default '') returns jsonb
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
 select max(id) into native_revision from public.gradebook_revisions
  where gradebook_id=a.gradebook_id and attempt_id=r.gradebook_attempt_id;
 if r.released_revision=r.revision and native_revision is not distinct from r.gradebook_revision then
  return tech105_runtime.graded_review(t.id);
 end if;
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
commit;
