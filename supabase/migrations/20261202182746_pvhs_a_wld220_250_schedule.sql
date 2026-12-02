-- PVHS Level 2 A Block 3 schedule only. Curriculum supplied separately by owner.
-- Uses the verified PVHS B WLD120 calendar from migration
-- 20261202181057_pvhs_bc_wld120_150_march5_2027.sql.
DO $schedule$
DECLARE
 co public.cohorts%ROWTYPE;
 template_id uuid;
 block_id uuid;
 course_id_value uuid;
 target_id uuid;
 course_number text;
 before_sections jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('pvhs_a_wld220_250_schedule'));
 SELECT c.* INTO STRICT co FROM public.cohorts c JOIN public.schools sc ON sc.id=c.school_id
 WHERE sc.name IN ('Passaic County Community College','LTG Welding Demonstration School')
   AND c.cohort_code='PVHS-A-L2-2627';
 SELECT id INTO STRICT template_id FROM public.sections
 WHERE school_id=co.school_id AND section_code='PVHS-B-WLD120-2627-55'
   AND start_date=DATE '2027-03-05' AND end_date=DATE '2027-06-07';
 IF (SELECT count(*) FROM public.planner_days WHERE section_id=template_id)<>55
    OR (SELECT count(*) FROM public.section_calendar_exceptions WHERE section_id=template_id)<>14
    OR NOT EXISTS(SELECT 1 FROM public.section_calendars WHERE section_id=template_id
       AND start_date=DATE '2027-03-05' AND end_date=DATE '2027-06-07'
       AND meeting_weekdays=ARRAY[1,2,3,4,5]) THEN
   RAISE EXCEPTION 'Verified 55-day source calendar is missing or changed';
 END IF;
 SELECT jsonb_agg(to_jsonb(s) ORDER BY id) INTO before_sections FROM public.sections s
 WHERE NOT (s.school_id=co.school_id AND s.section_code IN
   ('PVHS-A-WLD220-2627-55','PVHS-A-WLD250-2627-55'));
 IF EXISTS(SELECT 1 FROM public.instructional_blocks WHERE cohort_id=co.id AND block_number=3
   AND ((start_date IS NOT NULL AND start_date<>DATE '2027-03-05')
        OR (end_date IS NOT NULL AND end_date<>DATE '2027-06-07'))) THEN
   RAISE EXCEPTION 'Existing Block 3 has conflicting dates';
 END IF;
 INSERT INTO public.instructional_blocks
  (school_id,cohort_id,block_number,block_name,planned_instructional_days,start_date,end_date,status)
 SELECT co.school_id,co.id,3,'Instructional Block 3',55,DATE '2027-03-05',DATE '2027-06-07','planned'
 WHERE NOT EXISTS(SELECT 1 FROM public.instructional_blocks WHERE cohort_id=co.id AND block_number=3);
 SELECT id INTO STRICT block_id FROM public.instructional_blocks WHERE cohort_id=co.id AND block_number=3;
 IF EXISTS(SELECT 1 FROM public.sections WHERE instructional_block_id=block_id
   AND section_code NOT IN ('PVHS-A-WLD220-2627-55','PVHS-A-WLD250-2627-55')) THEN
   RAISE EXCEPTION 'Block 3 already has unrelated sections';
 END IF;
 UPDATE public.instructional_blocks SET start_date=DATE '2027-03-05',end_date=DATE '2027-06-07'
 WHERE id=block_id AND (start_date,end_date) IS DISTINCT FROM (DATE '2027-03-05',DATE '2027-06-07');
 FOREACH course_number IN ARRAY ARRAY['220','250'] LOOP
   INSERT INTO public.courses(school_id,program_id,course_code,course_name,status)
   SELECT co.school_id,co.program_id,'WLD '||course_number,'WLD '||course_number,'active'
   WHERE NOT EXISTS(SELECT 1 FROM public.courses WHERE school_id=co.school_id
     AND course_code='WLD '||course_number);
   SELECT id INTO STRICT course_id_value FROM public.courses
   WHERE school_id=co.school_id AND course_code='WLD '||course_number;
   INSERT INTO public.sections(school_id,course_id,section_name,section_code,cohort_id,term_id,
     instructional_block_id,start_date,end_date,planned_instructional_days,
     start_time,end_time,planned_minutes_per_day,status)
   SELECT co.school_id,course_id_value,'PVHS A - WLD '||course_number||' (55 days)',
     'PVHS-A-WLD'||course_number||'-2627-55',co.id,co.term_id,block_id,
     DATE '2027-03-05',DATE '2027-06-07',55,
     CASE WHEN course_number='220' THEN TIME '11:30' ELSE TIME '12:30' END,
     CASE WHEN course_number='220' THEN TIME '12:30' ELSE TIME '14:30' END,
     CASE WHEN course_number='220' THEN 60 ELSE 120 END,'planned'
   WHERE NOT EXISTS(SELECT 1 FROM public.sections WHERE school_id=co.school_id
     AND section_code='PVHS-A-WLD'||course_number||'-2627-55');
   SELECT id INTO STRICT target_id FROM public.sections WHERE school_id=co.school_id
     AND section_code='PVHS-A-WLD'||course_number||'-2627-55'
     AND cohort_id=co.id AND course_id=course_id_value AND instructional_block_id=block_id
     AND start_date=DATE '2027-03-05' AND end_date=DATE '2027-06-07'
     AND planned_instructional_days=55;
   INSERT INTO public.section_calendars(school_id,section_id,start_date,end_date,meeting_weekdays)
   SELECT co.school_id,target_id,start_date,end_date,meeting_weekdays
   FROM public.section_calendars WHERE section_id=template_id
   ON CONFLICT(section_id) DO NOTHING;
   INSERT INTO public.section_calendar_exceptions
    (school_id,section_id,exception_date,exception_type,reason,counts_as_teaching_day)
   SELECT co.school_id,target_id,exception_date,exception_type,reason,counts_as_teaching_day
   FROM public.section_calendar_exceptions WHERE section_id=template_id
   ON CONFLICT(section_id,exception_date) DO NOTHING;
   IF EXISTS(
     SELECT exception_date,exception_type,reason,counts_as_teaching_day
     FROM public.section_calendar_exceptions WHERE section_id=template_id
     EXCEPT
     SELECT exception_date,exception_type,reason,counts_as_teaching_day
     FROM public.section_calendar_exceptions WHERE section_id=target_id
   ) OR (SELECT count(*) FROM public.section_calendar_exceptions WHERE section_id=target_id)<>14 THEN
     RAISE EXCEPTION 'Target calendar conflicts with verified closure calendar';
   END IF;
 END LOOP;
 IF before_sections IS DISTINCT FROM (
   SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.sections s
   WHERE NOT (s.school_id=co.school_id AND s.section_code IN
    ('PVHS-A-WLD220-2627-55','PVHS-A-WLD250-2627-55'))
 ) THEN RAISE EXCEPTION 'Unrelated sections changed'; END IF;
END;
$schedule$;
