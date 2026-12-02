-- PVHS B/C WLD 120/150 only: 55 instructional dates, 2027-03-05 through 2027-06-07.
-- Sources and assumptions: docs/pvhs-120-150-march-2027.md.
-- One atomic DO statement; no curriculum, roster, attendance, or historical edits.
DO $migration$
DECLARE
  target_ids uuid[];
  block_ids uuid[];
  school_count integer;
  teaching_dates date[];
  before_links jsonb;
  after_links jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('pvhs_bc_wld120_150_march5_2027'));
  SELECT array_agg(s.id ORDER BY s.id), count(DISTINCT s.school_id),
         array_agg(DISTINCT s.instructional_block_id)
    INTO target_ids, school_count, block_ids
  FROM public.sections s
  JOIN public.schools school ON school.id=s.school_id
  JOIN public.cohorts c ON c.id=s.cohort_id AND c.school_id=s.school_id
  WHERE school.name IN ('Passaic County Community College','LTG Welding Demonstration School')
    AND s.section_code IN ('PVHS-B-WLD120-2627-55','PVHS-B-WLD150-2627-55',
                           'PVHS-C-WLD120-2627-55','PVHS-C-WLD150-2627-55')
    AND c.cohort_code = CASE WHEN s.section_code LIKE 'PVHS-B-%'
                            THEN 'PVHS-B-L1-2627' ELSE 'PVHS-C-L1-2627' END;
  IF cardinality(target_ids) IS DISTINCT FROM 4 OR school_count<>1
     OR cardinality(block_ids) IS DISTINCT FROM 2 OR array_position(block_ids,NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Expected exactly four target sections in one verified school and two blocks';
  END IF;
  PERFORM 1 FROM public.sections WHERE id=ANY(target_ids) FOR UPDATE;
  PERFORM 1 FROM public.planner_days WHERE section_id=ANY(target_ids) FOR UPDATE;
  PERFORM 1 FROM public.instructional_blocks WHERE id=ANY(block_ids) FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.sections s WHERE s.id=ANY(target_ids) AND (
      s.status<>'active' OR s.planned_instructional_days IS DISTINCT FROM 55
      OR s.start_date NOT IN (DATE '2027-03-23',DATE '2027-03-05')
      OR s.start_date IS NULL
      OR s.end_date NOT IN (DATE '2027-06-16',DATE '2027-06-07')
      OR s.end_date IS NULL
      OR (SELECT count(*) FROM public.planner_days p WHERE p.section_id=s.id)<>55
      OR (SELECT min(planner_day_number) FROM public.planner_days p WHERE p.section_id=s.id)<>1
      OR (SELECT max(planner_day_number) FROM public.planner_days p WHERE p.section_id=s.id)<>55
      OR EXISTS (SELECT 1 FROM public.planner_days p WHERE p.section_id=s.id
                 AND (p.guide_day_id IS NULL OR p.status IS DISTINCT FROM 'planned'))
      OR EXISTS (SELECT 1 FROM public.planner_day_delivery d WHERE d.section_id=s.id)
    )
  ) THEN RAISE EXCEPTION 'Target preflight failed: schedule, guide links, or delivery changed'; END IF;
  IF EXISTS (SELECT 1 FROM public.sections WHERE instructional_block_id=ANY(block_ids)
             AND NOT(id=ANY(target_ids)))
     OR EXISTS (SELECT 1 FROM public.instructional_blocks WHERE id=ANY(block_ids)
                AND block_number<>3) THEN
    RAISE EXCEPTION 'Target blocks are shared outside the four target sections';
  END IF;

  SELECT array_agg(day ORDER BY day) INTO teaching_dates FROM (
    SELECT d::date AS day
    FROM generate_series(DATE '2027-03-05',DATE '2027-06-30',INTERVAL '1 day') g(d)
    WHERE extract(isodow FROM d) BETWEEN 1 AND 5
      AND d::date<>DATE '2027-03-09'
      AND d::date NOT BETWEEN DATE '2027-03-22' AND DATE '2027-04-02'
      AND d::date<>DATE '2027-05-31'
    ORDER BY d LIMIT 55
  ) eligible;
  IF cardinality(teaching_dates)<>55 OR teaching_dates[55]<>DATE '2027-06-07' THEN
    RAISE EXCEPTION 'Instructional date calculation failed';
  END IF;
  -- Fail on a new/local closure rather than silently overriding it.
  IF EXISTS (SELECT 1 FROM public.section_calendar_exceptions e
             WHERE e.section_id=ANY(target_ids) AND e.exception_date=ANY(teaching_dates)
             AND (e.counts_as_teaching_day=false OR e.exception_type IN ('closed','cancelled'))) THEN
    RAISE EXCEPTION 'Existing closure conflicts with proposed teaching dates';
  END IF;
  SELECT jsonb_agg(to_jsonb(p)-'scheduled_date' ORDER BY p.id) INTO before_links
  FROM public.planner_days p WHERE p.section_id=ANY(target_ids);

  UPDATE public.sections SET start_date=teaching_dates[1],end_date=teaching_dates[55]
  WHERE id=ANY(target_ids)
    AND (start_date,end_date) IS DISTINCT FROM (teaching_dates[1],teaching_dates[55]);
  UPDATE public.planner_days SET scheduled_date=teaching_dates[planner_day_number]
  WHERE section_id=ANY(target_ids)
    AND scheduled_date IS DISTINCT FROM teaching_dates[planner_day_number];
  UPDATE public.instructional_blocks SET start_date=teaching_dates[1],end_date=teaching_dates[55]
  WHERE id=ANY(block_ids)
    AND (start_date,end_date) IS DISTINCT FROM (teaching_dates[1],teaching_dates[55]);

  INSERT INTO public.section_calendars(school_id,section_id,start_date,end_date,meeting_weekdays)
  SELECT school_id,id,teaching_dates[1],teaching_dates[55],ARRAY[1,2,3,4,5]
  FROM public.sections WHERE id=ANY(target_ids)
  ON CONFLICT(section_id) DO UPDATE SET start_date=EXCLUDED.start_date,
    end_date=EXCLUDED.end_date,meeting_weekdays=EXCLUDED.meeting_weekdays
  WHERE (section_calendars.start_date,section_calendars.end_date,section_calendars.meeting_weekdays)
    IS DISTINCT FROM (EXCLUDED.start_date,EXCLUDED.end_date,EXCLUDED.meeting_weekdays);

  WITH exceptions AS (
    SELECT DATE '2027-03-09' AS day,'closed'::text AS kind,
      'PVHS school closed for staff professional development'::text AS reason,false AS counts
    UNION ALL
    SELECT d::date,'closed',
      CASE WHEN d::date<DATE '2027-03-26' THEN 'PCCC spring break: no classes'
           WHEN d::date=DATE '2027-03-26' THEN 'PVHS school closed and PCCC spring break'
           ELSE 'PVHS spring closure' END,false
    FROM generate_series(DATE '2027-03-22',DATE '2027-04-02',INTERVAL '1 day') g(d)
    WHERE extract(isodow FROM d) BETWEEN 1 AND 5
    UNION ALL SELECT DATE '2027-05-31','closed','PVHS and PCCC Memorial Day closure',false
    UNION ALL SELECT DATE '2027-03-11','early_dismissal',
      'PVHS early dismissal: verify off-site welding delivery; counted as instructional',true
    UNION ALL SELECT DATE '2027-05-28','early_dismissal',
      'PVHS early dismissal: verify off-site welding delivery; counted as instructional',true
  )
  INSERT INTO public.section_calendar_exceptions
    (school_id,section_id,exception_date,exception_type,reason,counts_as_teaching_day)
  SELECT s.school_id,s.id,e.day,e.kind,e.reason,e.counts
  FROM public.sections s CROSS JOIN exceptions e WHERE s.id=ANY(target_ids)
  ON CONFLICT(section_id,exception_date) DO UPDATE SET exception_type=EXCLUDED.exception_type,
    reason=EXCLUDED.reason,counts_as_teaching_day=EXCLUDED.counts_as_teaching_day
  WHERE (section_calendar_exceptions.exception_type,section_calendar_exceptions.reason,
         section_calendar_exceptions.counts_as_teaching_day)
    IS DISTINCT FROM (EXCLUDED.exception_type,EXCLUDED.reason,EXCLUDED.counts_as_teaching_day);

  SELECT jsonb_agg(to_jsonb(p)-'scheduled_date' ORDER BY p.id) INTO after_links
  FROM public.planner_days p WHERE p.section_id=ANY(target_ids);
  IF before_links IS DISTINCT FROM after_links THEN
    RAISE EXCEPTION 'Planner identity, content, status, or guide links changed';
  END IF;
  IF EXISTS (SELECT 1 FROM public.planner_days WHERE section_id=ANY(target_ids)
             AND scheduled_date IS DISTINCT FROM teaching_dates[planner_day_number]) THEN
    RAISE EXCEPTION 'Postflight date mapping failed';
  END IF;
END;
$migration$;
