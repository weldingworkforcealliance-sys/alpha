-- PVHS B/C Semester 2 WLD 114/115, December 7, 2026, 55 teaching days.
-- Calendar intersection: PVHS + PCCC. Closed: Dec 24, 2026-Jan 1, 2027;
-- Jan 18, 2027; Feb 15, 2027. No weekend counts.
-- Early dismissal / exams are NOT closures; mark their special schedules and
-- retain teaching-day status pending an instructor's actual delivery verification.
-- Preserve all existing approved curriculum, guide-day links, grades, history,
-- attendance, shop attempts, and instructor assignments.

DO $preflight$
DECLARE v_ready integer;
        v_end date;
BEGIN
  SELECT COUNT(*) INTO v_ready
  FROM public.sections s
  WHERE s.section_code IN (
      'PVHS-B-WLD114-2627-55', 'PVHS-B-WLD115-2627-55',
      'PVHS-C-WLD114-2627-55', 'PVHS-C-WLD115-2627-55')
    AND s.status = 'active'
    AND s.planned_instructional_days = 55
    AND (SELECT COUNT(*) FROM public.planner_days p WHERE p.section_id = s.id) = 55
    AND (SELECT COUNT(*) FROM public.planner_days p WHERE p.section_id = s.id AND p.guide_day_id IS NULL) = 0
    AND NOT EXISTS (SELECT 1 FROM public.planner_day_delivery d WHERE d.section_id = s.id)
    AND s.start_date IN (DATE '2026-12-21',DATE '2026-12-07');
  IF v_ready <> 4 THEN
    RAISE EXCEPTION 'Expected four undelivered, curriculum-linked 55-day PVHS B/C WLD114/115 sections; found %',v_ready;
  END IF;

  WITH eligible AS (
    SELECT d::date AS day,
      ROW_NUMBER() OVER (ORDER BY d) AS day_number
    FROM generate_series(DATE '2026-12-07', DATE '2027-04-01', INTERVAL '1 day') g(d)
    WHERE EXTRACT(ISODOW FROM d) BETWEEN 1 AND 5
      AND d::date NOT BETWEEN DATE '2026-12-24' AND DATE '2027-01-01'
      AND d::date NOT IN (DATE '2027-01-18',DATE '2027-02-15')
  )
  SELECT day INTO v_end FROM eligible WHERE day_number=55;
  IF v_end IS DISTINCT FROM DATE '2027-03-04' THEN
    RAISE EXCEPTION '55-day date result changed: %',v_end;
  END IF;
END;
$preflight$;

UPDATE public.sections s
SET start_date=DATE '2026-12-07', end_date=DATE '2027-03-04'
WHERE s.section_code IN (
  'PVHS-B-WLD114-2627-55', 'PVHS-B-WLD115-2627-55',
  'PVHS-C-WLD114-2627-55', 'PVHS-C-WLD115-2627-55');

WITH eligible AS (
  SELECT d::date AS day,
     ROW_NUMBER() OVER (ORDER BY d) AS day_number
  FROM generate_series(DATE '2026-12-07', DATE '2027-04-01', INTERVAL '1 day') g(d)
  WHERE EXTRACT(ISODOW FROM d) BETWEEN 1 AND 5
    AND d::date NOT BETWEEN DATE '2026-12-24' AND DATE '2027-01-01'
    AND d::date NOT IN (DATE '2027-01-18',DATE '2027-02-15')
)
UPDATE public.planner_days p
SET scheduled_date=eligible.day
FROM public.sections s,eligible
WHERE p.section_id=s.id
  AND s.section_code IN (
    'PVHS-B-WLD114-2627-55', 'PVHS-B-WLD115-2627-55',
    'PVHS-C-WLD114-2627-55', 'PVHS-C-WLD115-2627-55')
  AND eligible.day_number=p.planner_day_number
  AND eligible.day_number<=55;

UPDATE public.instructional_blocks b
SET start_date=DATE '2026-12-07',end_date=DATE '2027-03-04'
WHERE b.block_number=2
  AND b.cohort_id IN (
    SELECT DISTINCT s.cohort_id FROM public.sections s
    WHERE s.section_code IN (
      'PVHS-B-WLD114-2627-55', 'PVHS-C-WLD114-2627-55'));

INSERT INTO public.section_calendars(school_id,section_id,start_date,end_date,meeting_weekdays)
SELECT s.school_id,s.id,DATE '2026-12-07',DATE '2027-03-04',ARRAY[1,2,3,4,5]::int[]
FROM public.sections s
WHERE s.section_code IN (
    'PVHS-B-WLD114-2627-55', 'PVHS-B-WLD115-2627-55',
    'PVHS-C-WLD114-2627-55', 'PVHS-C-WLD115-2627-55')
ON CONFLICT (section_id) DO UPDATE
SET start_date=EXCLUDED.start_date,end_date=EXCLUDED.end_date,meeting_weekdays=EXCLUDED.meeting_weekdays;

WITH closures AS (
  SELECT d::date AS exception_date, 'PVHS and PCCC winter closure'::text AS reason
  FROM generate_series(DATE '2026-12-24',DATE '2027-01-01',INTERVAL '1 day') g(d)
  WHERE EXTRACT(ISODOW FROM d) BETWEEN 1 AND 5
  UNION ALL SELECT DATE '2027-01-18', 'PVHS and PCCC Martin Luther King Jr. Day'
  UNION ALL SELECT DATE '2027-02-15', 'PVHS school closed: Presidents Day'
)
INSERT INTO public.section_calendar_exceptions
  (school_id,section_id,exception_date,exception_type,reason,counts_as_teaching_day)
SELECT s.school_id,s.id,c.exception_date,'closed',c.reason,false
FROM public.sections s CROSS JOIN closures c
WHERE s.section_code IN (
    'PVHS-B-WLD114-2627-55', 'PVHS-B-WLD115-2627-55',
    'PVHS-C-WLD114-2627-55', 'PVHS-C-WLD115-2627-55')
ON CONFLICT (section_id,exception_date) DO UPDATE
SET exception_type='closed',reason=EXCLUDED.reason,counts_as_teaching_day=false;

WITH notices(exception_date,exception_type,reason) AS (
 VALUES
   (DATE '2026-12-23','early_dismissal','PVHS early dismissal: verify off-site welding session takes place'),
   (DATE '2027-01-19','special_schedule','PVHS examinations/early dismissal: verify off-site welding session'),
   (DATE '2027-01-20','special_schedule','PVHS examinations/early dismissal: verify off-site welding session'),
   (DATE '2027-01-21','special_schedule','PVHS examinations/early dismissal: verify off-site welding session'),
   (DATE '2027-01-22','special_schedule','PVHS examinations/early dismissal: verify off-site welding session'),
   (DATE '2027-02-12','early_dismissal','PVHS early dismissal: verify off-site welding session')
)
INSERT INTO public.section_calendar_exceptions
 (school_id,section_id,exception_date,exception_type,reason,counts_as_teaching_day)
SELECT s.school_id,s.id,n.exception_date,n.exception_type,n.reason,true
FROM public.sections s CROSS JOIN notices n
WHERE s.section_code IN (
    'PVHS-B-WLD114-2627-55', 'PVHS-B-WLD115-2627-55',
    'PVHS-C-WLD114-2627-55', 'PVHS-C-WLD115-2627-55')
ON CONFLICT (section_id,exception_date) DO NOTHING;

DO $verify$
DECLARE v_bad integer;
BEGIN
  SELECT COUNT(*) INTO v_bad FROM public.sections s WHERE s.section_code IN (
    'PVHS-B-WLD114-2627-55', 'PVHS-B-WLD115-2627-55',
    'PVHS-C-WLD114-2627-55', 'PVHS-C-WLD115-2627-55')
    AND (
      (SELECT COUNT(*) FROM public.planner_days p WHERE p.section_id=s.id) <> 55
      OR EXISTS (
        SELECT 1 FROM public.planner_days p WHERE p.section_id=s.id
          AND (p.scheduled_date < DATE '2026-12-07'
           OR p.scheduled_date > DATE '2027-03-04'
           OR EXTRACT(ISODOW FROM p.scheduled_date) NOT BETWEEN 1 AND 5
           OR p.scheduled_date BETWEEN DATE '2026-12-24' AND DATE '2027-01-01'
           OR p.scheduled_date IN (DATE '2027-01-18',DATE '2027-02-15'))
      )
      OR (SELECT MAX(p.scheduled_date) FROM public.planner_days p WHERE p.section_id=s.id) <> DATE '2027-03-04'
      OR (SELECT MIN(p.scheduled_date) FROM public.planner_days p WHERE p.section_id=s.id) <> DATE '2026-12-07'
    );
  IF v_bad>0 THEN RAISE EXCEPTION 'Post-update PVHS B/C calendar validation failed for % sections',v_bad; END IF;
END;
$verify$;