-- Align only PCCC Day WLD205's planned calendar; retain all 30 lessons and actual history.
DO $align$
DECLARE
 target public.sections%ROWTYPE;
 paired public.sections%ROWTYPE;
 expected_tail date[]:=ARRAY[DATE '2026-11-03',DATE '2026-11-04',DATE '2026-11-05',DATE '2026-11-09',DATE '2026-11-10',DATE '2026-11-11',DATE '2026-11-12'];
 history_tables text[]:=ARRAY['attendance_sessions','attendance_records','attendance_pairs','attendance_pair_enrollments','attendance_report_queue','planner_day_delivery','planner_day_delivery_archive','section_progress','course_guides','course_guide_days','course_guide_day_segments','course_guide_day_outcomes','course_guide_day_math','course_guide_day_math_segments','course_guide_day_resources','course_curriculum','course_outcomes','gradebooks','gradebook_categories','gradebook_category_weights'];
 before_hashes jsonb:='{}'; table_name text; fingerprint text;
 before_lessons jsonb; before_other_sections jsonb; before_calendars jsonb; before_section jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('pccc_wld205_end_nov2_preserve_history'));
 SELECT s.* INTO STRICT target FROM public.sections s JOIN public.schools sc ON sc.id=s.school_id
 WHERE s.section_code='PCCC-DAY-L2-WLD205-2627' AND sc.name IN ('Passaic County Community College','LTG Welding Demonstration School');
 SELECT * INTO STRICT paired FROM public.sections WHERE school_id=target.school_id AND section_code='PCCC-DAY-L2-WLD210-2627';
 IF target.start_date<>DATE '2026-09-22' OR target.end_date NOT IN (DATE '2026-11-02',DATE '2026-11-12')
  OR target.planned_instructional_days NOT IN (23,30) OR paired.end_date<>DATE '2026-11-02' THEN
  RAISE EXCEPTION 'Unexpected 205/210 dates or day count'; END IF;
 IF (SELECT count(*) FROM public.planner_days WHERE section_id=target.id)<>30
  OR (SELECT count(*) FROM public.planner_days WHERE section_id=target.id AND planner_day_number BETWEEN 1 AND 23 AND scheduled_date<=DATE '2026-11-02')<>23
  OR NOT EXISTS(SELECT 1 FROM public.planner_days WHERE section_id=target.id AND planner_day_number=23 AND scheduled_date=DATE '2026-11-02')
  OR EXISTS(SELECT 1 FROM public.planner_days WHERE section_id=target.id AND planner_day_number BETWEEN 24 AND 30
     AND (title IS DISTINCT FROM 'WLD 205 supplemental math' OR guide_day_id IS NULL
       OR (scheduled_date IS NOT NULL AND scheduled_date IS DISTINCT FROM expected_tail[planner_day_number-23]))) THEN
  RAISE EXCEPTION 'Unexpected lesson sequence; refusing to unschedule'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.section_calendars WHERE section_id=target.id AND start_date=target.start_date
  AND end_date IN (DATE '2026-11-02',DATE '2026-11-12') AND meeting_weekdays=ARRAY[1,2,3,4]) THEN
  RAISE EXCEPTION 'Unexpected WLD205 calendar'; END IF;
 SELECT jsonb_agg(CASE WHEN p.section_id=target.id AND p.planner_day_number BETWEEN 24 AND 30
  THEN to_jsonb(p)-'scheduled_date' ELSE to_jsonb(p) END ORDER BY p.id) INTO before_lessons FROM public.planner_days p;
 SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) INTO before_other_sections FROM public.sections s WHERE s.id<>target.id;
 before_section=to_jsonb(target)-ARRAY['end_date','planned_instructional_days'];
 SELECT jsonb_agg(CASE WHEN c.section_id=target.id THEN to_jsonb(c)-'end_date' ELSE to_jsonb(c) END ORDER BY c.id)
 INTO before_calendars FROM public.section_calendars c;
 FOREACH table_name IN ARRAY history_tables LOOP
  IF to_regclass('public.'||table_name) IS NOT NULL THEN
   EXECUTE format('SELECT md5(coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),''[]''::jsonb)::text) FROM public.%I x',table_name) INTO fingerprint;
   before_hashes=before_hashes||jsonb_build_object(table_name,fingerprint);
  END IF;
 END LOOP;
 UPDATE public.sections SET end_date=DATE '2026-11-02',planned_instructional_days=23
 WHERE id=target.id AND (end_date IS DISTINCT FROM DATE '2026-11-02' OR planned_instructional_days<>23);
 UPDATE public.section_calendars SET end_date=DATE '2026-11-02' WHERE section_id=target.id AND end_date IS DISTINCT FROM DATE '2026-11-02';
 -- Only planned scheduling dates are cleared. Actual delivery/attendance dates are immutable here.
 UPDATE public.planner_days SET scheduled_date=NULL WHERE section_id=target.id AND planner_day_number BETWEEN 24 AND 30 AND scheduled_date IS NOT NULL;
 IF before_lessons IS DISTINCT FROM (SELECT jsonb_agg(CASE WHEN p.section_id=target.id AND p.planner_day_number BETWEEN 24 AND 30
   THEN to_jsonb(p)-'scheduled_date' ELSE to_jsonb(p) END ORDER BY p.id) FROM public.planner_days p)
  OR before_other_sections IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM public.sections s WHERE s.id<>target.id)
  OR before_section IS DISTINCT FROM (SELECT to_jsonb(s)-ARRAY['end_date','planned_instructional_days'] FROM public.sections s WHERE id=target.id)
  OR before_calendars IS DISTINCT FROM (SELECT jsonb_agg(CASE WHEN c.section_id=target.id THEN to_jsonb(c)-'end_date' ELSE to_jsonb(c) END ORDER BY c.id) FROM public.section_calendars c) THEN
  RAISE EXCEPTION 'Unexpected change outside approved date fields'; END IF;
 FOREACH table_name IN ARRAY history_tables LOOP
  IF before_hashes ? table_name THEN
   EXECUTE format('SELECT md5(coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),''[]''::jsonb)::text) FROM public.%I x',table_name) INTO fingerprint;
   IF fingerprint IS DISTINCT FROM before_hashes->>table_name THEN RAISE EXCEPTION 'Protected history/content changed: %',table_name; END IF;
  END IF;
 END LOOP;
 IF (SELECT count(scheduled_date) FROM public.planner_days WHERE section_id=target.id)<>23
  OR EXISTS(SELECT 1 FROM public.planner_days WHERE section_id=target.id AND scheduled_date>DATE '2026-11-02') THEN
  RAISE EXCEPTION 'Schedule still extends after November 2'; END IF;
END;
$align$;
