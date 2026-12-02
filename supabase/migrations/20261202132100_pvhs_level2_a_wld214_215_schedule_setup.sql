-- PVHS A (Level II) Semester 2: calendar/course shell for WLD 214 / WLD 215.
-- Starts Dec 7, 2026; fifty-five classroom-capable weekdays finish Mar 4, 2027.
-- No WLD 214/215 curriculum or approved course guides were present at audit.
-- These are PLANNED, not instructor-ready sections; do not invent curriculum
-- authority, guide days, grades, or class attendance.
-- WLD 214 is Pipe Preparation/Fit-Up (PIPE-101); WLD 215 is Advanced Plate.
-- Existing first-block WLD 205/210 student records are retained.
DO $preflight$
DECLARE v_school uuid := '08ccb452-83ab-482f-bb28-5576e02741b2'::uuid;
        v_cohort uuid;
        v_end date;
BEGIN
  SELECT id INTO STRICT v_cohort
  FROM public.cohorts WHERE school_id=v_school AND cohort_code='PVHS-A-L2-2627';
  IF NOT EXISTS(SELECT 1 FROM public.sections
                WHERE school_id=v_school AND cohort_id=v_cohort
                AND section_code='PVHS-A-WLD205-2627') THEN
    RAISE EXCEPTION 'PVHS A Level 2 initial WLD 205 section missing';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sections s JOIN public.planner_day_delivery d ON d.section_id=s.id
             WHERE s.school_id=v_school AND s.section_code IN ('PVHS-A-WLD214-2627-55','PVHS-A-WLD215-2627-55')) THEN
    RAISE EXCEPTION 'Refusing to reset a WLD214/215 section with delivered instruction';
  END IF;
  WITH eligible AS (
    SELECT d::date AS day,ROW_NUMBER() OVER(ORDER BY d) AS n
    FROM generate_series(DATE '2026-12-07',DATE '2027-04-01',INTERVAL '1 day') g(d)
    WHERE EXTRACT(ISODOW FROM d) BETWEEN 1 AND 5
      AND d::date NOT BETWEEN DATE '2026-12-24' AND DATE '2027-01-01'
      AND d::date NOT IN (DATE '2027-01-18',DATE '2027-02-15')
  ) SELECT day INTO v_end FROM eligible WHERE n=55;
  IF v_end IS DISTINCT FROM DATE '2027-03-04' THEN RAISE EXCEPTION 'Schedule date mismatch %',v_end; END IF;
END;
$preflight$;

-- Level II course catalogue; preserve WLD215 when already registered.
INSERT INTO public.courses(school_id,program_id,course_code,course_name,status)
SELECT c.school_id,c.program_id,'WLD 214','Pipe Preparation and Fit-Up','active'
FROM public.courses c WHERE c.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND c.course_code='WLD 205'
  AND NOT EXISTS(SELECT 1 FROM public.courses d WHERE d.school_id=c.school_id AND d.course_code='WLD 214');

INSERT INTO public.courses(school_id,program_id,course_code,course_name,status)
SELECT c.school_id,c.program_id,'WLD 215','Advanced GMAW/FCAW/GTAW (Plate)','active'
FROM public.courses c WHERE c.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND c.course_code='WLD 205'
  AND NOT EXISTS(SELECT 1 FROM public.courses d WHERE d.school_id=c.school_id AND d.course_code='WLD 215');

INSERT INTO public.program_semesters(level_id,semester_number,semester_name)
SELECT co.level_id,2,'Semester 2'
FROM public.cohorts co WHERE co.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND co.cohort_code='PVHS-A-L2-2627'
ON CONFLICT(level_id,semester_number) DO NOTHING;

INSERT INTO public.gradebook_course_pairs(semester_id,pair_name,theory_course_id,lab_course_id)
SELECT sem.id,'WLD 214 / WLD 215',c214.id,c215.id
FROM public.cohorts co
JOIN public.program_semesters sem ON sem.level_id=co.level_id AND sem.semester_number=2
JOIN public.courses c214 ON c214.school_id=co.school_id AND c214.course_code='WLD 214'
JOIN public.courses c215 ON c215.school_id=co.school_id AND c215.course_code='WLD 215'
WHERE co.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND co.cohort_code='PVHS-A-L2-2627'
ON CONFLICT(semester_id,theory_course_id,lab_course_id) DO NOTHING;

-- A Level II block 2 already exists in production, but allow its creation
-- in staging if the synthetic fixture is incomplete.
INSERT INTO public.instructional_blocks(school_id,cohort_id,block_number,block_name,
  planned_instructional_days,start_date,end_date,status)
SELECT co.school_id,co.id,2,'Instructional Block 2',55,
  DATE '2026-12-07',DATE '2027-03-04','planned'
FROM public.cohorts co
WHERE co.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND co.cohort_code='PVHS-A-L2-2627'
  AND NOT EXISTS(SELECT 1 FROM public.instructional_blocks ib
    WHERE ib.school_id=co.school_id AND ib.cohort_id=co.id AND ib.block_number=2);

UPDATE public.instructional_blocks b
SET start_date=DATE '2026-12-07',end_date=DATE '2027-03-04'
FROM public.cohorts co
WHERE co.id=b.cohort_id AND b.block_number=2
  AND co.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND co.cohort_code='PVHS-A-L2-2627';

-- Keep these sections PLANNED until school-approved 55-day guides are loaded.
-- WLD214 is theory/preparation, 60 minutes; WLD215 is lab, 120 minutes.
WITH catalog(course_code,section_code,section_name,start_at,end_at,daily_minutes) AS (
 VALUES
 ('WLD 214','PVHS-A-WLD214-2627-55','PVHS A - WLD 214 Pipe Preparation (55 days)',
   TIME '11:30',TIME '12:30',60),
 ('WLD 215','PVHS-A-WLD215-2627-55','PVHS A - WLD 215 Advanced Plate (55 days)',
   TIME '12:30',TIME '14:30',120)
)
INSERT INTO public.sections
 (school_id,course_id,section_name,section_code,cohort_id,term_id,
  instructional_block_id,start_date,end_date,planned_instructional_days,
  start_time,end_time,planned_minutes_per_day,status)
SELECT co.school_id,c.id,v.section_name,v.section_code,co.id,co.term_id,
  ib.id,DATE '2026-12-07',DATE '2027-03-04',55,
  v.start_at,v.end_at,v.daily_minutes,'planned'
FROM catalog v
JOIN public.cohorts co ON co.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid AND co.cohort_code='PVHS-A-L2-2627'
JOIN public.courses c ON c.school_id=co.school_id AND c.course_code=v.course_code
JOIN public.instructional_blocks ib ON ib.school_id=co.school_id AND ib.cohort_id=co.id AND ib.block_number=2
WHERE NOT EXISTS (SELECT 1 FROM public.sections prev WHERE prev.school_id=co.school_id AND prev.section_code=v.section_code);

UPDATE public.sections s
SET start_date=DATE '2026-12-07',end_date=DATE '2027-03-04',planned_instructional_days=55
WHERE s.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND s.section_code IN('PVHS-A-WLD214-2627-55','PVHS-A-WLD215-2627-55');

INSERT INTO public.section_calendars(school_id,section_id,start_date,end_date,meeting_weekdays)
SELECT s.school_id,s.id,DATE '2026-12-07',DATE '2027-03-04',ARRAY[1,2,3,4,5]::int[]
FROM public.sections s WHERE s.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND s.section_code IN('PVHS-A-WLD214-2627-55','PVHS-A-WLD215-2627-55')
ON CONFLICT(section_id) DO UPDATE
  SET start_date=EXCLUDED.start_date,end_date=EXCLUDED.end_date,meeting_weekdays=EXCLUDED.meeting_weekdays;

WITH closures AS (
  SELECT d::date AS exception_date,'PVHS and PCCC winter closure'::text AS reason
  FROM generate_series(DATE '2026-12-24',DATE '2027-01-01',INTERVAL '1 day') g(d)
  WHERE EXTRACT(ISODOW FROM d) BETWEEN 1 AND 5
  UNION ALL SELECT DATE '2027-01-18','PVHS and PCCC Martin Luther King Jr. Day'
  UNION ALL SELECT DATE '2027-02-15','PVHS closed Presidents Day'
)
INSERT INTO public.section_calendar_exceptions
 (school_id,section_id,exception_date,exception_type,reason,counts_as_teaching_day)
SELECT s.school_id,s.id,cl.exception_date,'closed',cl.reason,false
FROM public.sections s CROSS JOIN closures cl
WHERE s.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND s.section_code IN('PVHS-A-WLD214-2627-55','PVHS-A-WLD215-2627-55')
ON CONFLICT(section_id,exception_date) DO UPDATE
 SET exception_type='closed',reason=EXCLUDED.reason,counts_as_teaching_day=false;

WITH notices(exception_date,exception_type,reason) AS (
 VALUES
 (DATE '2026-12-23','early_dismissal','PVHS early dismissal: verify off-site session'),
 (DATE '2027-01-19','special_schedule','PVHS exams/early dismissal: verify off-site instruction'),
 (DATE '2027-01-20','special_schedule','PVHS exams/early dismissal: verify off-site instruction'),
 (DATE '2027-01-21','special_schedule','PVHS exams/early dismissal: verify off-site instruction'),
 (DATE '2027-01-22','special_schedule','PVHS exams/early dismissal: verify off-site instruction'),
 (DATE '2027-02-12','early_dismissal','PVHS early dismissal: verify off-site session')
)
INSERT INTO public.section_calendar_exceptions
 (school_id,section_id,exception_date,exception_type,reason,counts_as_teaching_day)
SELECT s.school_id,s.id,n.exception_date,n.exception_type,n.reason,true
FROM public.sections s CROSS JOIN notices n
WHERE s.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND s.section_code IN('PVHS-A-WLD214-2627-55','PVHS-A-WLD215-2627-55')
ON CONFLICT(section_id,exception_date) DO NOTHING;

-- Copy prior PVHS A roster into inactive upcoming attendance pair; do not
-- let empty curriculum placeholders masquerade as an active course.
INSERT INTO public.attendance_pairs
  (school_id,pair_name,primary_section_id,completion_section_id,
   attendance_mode,report_email,report_delay_minutes,report_trigger,active)
SELECT prior.school_id,'PVHS Level 2 A · WLD 214/215',
  next214.id,next215.id,prior.attendance_mode,prior.report_email,
  prior.report_delay_minutes,prior.report_trigger,false
FROM public.attendance_pairs prior
JOIN public.sections current205 ON current205.id=prior.primary_section_id
JOIN public.sections next214 ON next214.school_id=prior.school_id AND next214.section_code='PVHS-A-WLD214-2627-55'
JOIN public.sections next215 ON next215.school_id=prior.school_id AND next215.section_code='PVHS-A-WLD215-2627-55'
WHERE current205.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND current205.section_code='PVHS-A-WLD205-2627'
  AND NOT EXISTS(SELECT 1 FROM public.attendance_pairs ap
    WHERE ap.school_id=prior.school_id AND ap.primary_section_id=next214.id AND ap.completion_section_id=next215.id);

INSERT INTO public.attendance_pair_enrollments(school_id,pair_id,student_id,active)
SELECT nextpair.school_id,nextpair.id,prior_enrollment.student_id,prior_enrollment.active
FROM public.attendance_pairs nextpair
JOIN public.sections next214 ON next214.id=nextpair.primary_section_id AND next214.section_code='PVHS-A-WLD214-2627-55'
JOIN public.attendance_pairs prior ON prior.school_id=nextpair.school_id
JOIN public.sections current205 ON current205.id=prior.primary_section_id AND current205.section_code='PVHS-A-WLD205-2627'
JOIN public.attendance_pair_enrollments prior_enrollment ON prior_enrollment.pair_id=prior.id
WHERE nextpair.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
  AND NOT EXISTS(SELECT 1 FROM public.attendance_pair_enrollments next_enrollment
    WHERE next_enrollment.pair_id=nextpair.id AND next_enrollment.student_id=prior_enrollment.student_id);

-- Do NOT populate planner_days with unapproved WLD214/215 lessons.
-- The 55-day schedule is present in section_calendars and sections dates only;
-- instructor planner activation requires protected course guides.

DO $verify$
DECLARE v_sections integer;
DECLARE v_courses integer;
DECLARE v_pairs integer;
BEGIN
  SELECT COUNT(*) INTO v_sections FROM public.sections s
    WHERE s.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
      AND s.section_code IN('PVHS-A-WLD214-2627-55','PVHS-A-WLD215-2627-55')
      AND s.status='planned' AND s.start_date=DATE '2026-12-07'
      AND s.end_date=DATE '2027-03-04' AND s.planned_instructional_days=55;
  SELECT COUNT(*) INTO v_courses FROM public.courses c
    WHERE c.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
      AND c.course_code IN ('WLD 214','WLD 215');
  SELECT COUNT(*) INTO v_pairs FROM public.attendance_pairs ap
    WHERE ap.school_id='08ccb452-83ab-482f-bb28-5576e02741b2'::uuid
      AND ap.pair_name='PVHS Level 2 A · WLD 214/215' AND ap.active=false;
  IF v_sections<>2 OR v_courses<>2 OR v_pairs<>1
    THEN RAISE EXCEPTION 'PVHS A setup incomplete: sections %, courses %, pairs %',v_sections,v_courses,v_pairs;
  END IF;
END;
$verify$;