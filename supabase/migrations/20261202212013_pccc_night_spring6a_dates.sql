-- Date-only alignment. Retain 24 core lessons/course; Mar 17-18 are review/practice buffers.
DO $night$
DECLARE
 sec public.sections%ROWTYPE; sc_name text; ids uuid[]; old_dates date[]; new_dates date[];
 n integer; before_lessons jsonb; before_sections jsonb; before_calendars jsonb; original_exceptions jsonb;
 hashes jsonb:='{}'; tab text; h text;
 protected text[]:=ARRAY['attendance_sessions','attendance_records','attendance_pairs','attendance_pair_enrollments','attendance_report_queue','planner_day_delivery','planner_day_delivery_archive','section_progress','course_guides','course_guide_days','course_guide_day_segments','course_guide_day_outcomes','course_guide_day_math','course_guide_day_math_segments','course_guide_day_resources','course_curriculum','course_outcomes','gradebooks','gradebook_categories','gradebook_category_weights'];
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('pccc_night_spring6a_dates'));
 SELECT array_agg(s.id ORDER BY s.section_code) INTO ids FROM public.sections s JOIN public.schools sc ON sc.id=s.school_id
 WHERE sc.name IN ('Passaic County Community College','LTG Welding Demonstration School')
  AND s.section_code IN ('PCCC-NIGHT-WLD120-2627','PCCC-NIGHT-WLD150-2627');
 IF cardinality(ids) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Expected exactly two night sections'; END IF;
 SELECT array_agg(d::date ORDER BY d) INTO old_dates FROM generate_series(DATE '2027-02-08',DATE '2027-03-18',interval '1 day') d WHERE extract(isodow FROM d) BETWEEN 1 AND 4;
 SELECT array_agg(d::date ORDER BY d) INTO new_dates FROM generate_series(DATE '2027-02-03',DATE '2027-03-19',interval '1 day') d WHERE extract(isodow FROM d) BETWEEN 1 AND 4;
 IF cardinality(old_dates)<>24 OR cardinality(new_dates)<>26 OR new_dates[24]<>DATE '2027-03-16' THEN RAISE EXCEPTION 'Date calculation mismatch'; END IF;
 SELECT jsonb_agg(CASE WHEN p.section_id=ANY(ids) THEN to_jsonb(p)-'scheduled_date' ELSE to_jsonb(p) END ORDER BY p.id) INTO before_lessons FROM public.planner_days p;
 SELECT jsonb_agg(CASE WHEN s.id=ANY(ids) THEN to_jsonb(s)-ARRAY['start_date','end_date'] ELSE to_jsonb(s) END ORDER BY s.id) INTO before_sections FROM public.sections s;
 SELECT jsonb_agg(CASE WHEN c.section_id=ANY(ids) THEN to_jsonb(c)-ARRAY['start_date','end_date'] ELSE to_jsonb(c) END ORDER BY c.id) INTO before_calendars FROM public.section_calendars c;
 SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.id),'[]') INTO original_exceptions FROM public.section_calendar_exceptions e;
 FOREACH tab IN ARRAY protected LOOP
  IF to_regclass('public.'||tab) IS NOT NULL THEN
   EXECUTE format('SELECT md5(coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),''[]''::jsonb)::text) FROM public.%I x',tab) INTO h;
   hashes=hashes||jsonb_build_object(tab,h);
  END IF;
 END LOOP;
 FOR sec IN SELECT * FROM public.sections WHERE id=ANY(ids) LOOP
  SELECT name INTO sc_name FROM public.schools WHERE id=sec.school_id;
  SELECT count(*) INTO n FROM public.planner_days WHERE section_id=sec.id;
  IF sec.start_date NOT IN (DATE '2027-02-08',DATE '2027-02-03') OR sec.end_date NOT IN (DATE '2027-03-20',DATE '2027-03-19')
   OR sec.planned_instructional_days<>24 OR sec.instructional_block_id IS NOT NULL
   OR NOT (n=24 OR (sc_name='LTG Welding Demonstration School' AND n=5)) THEN RAISE EXCEPTION 'Unexpected section state: %',sec.section_code; END IF;
  IF (SELECT max(planner_day_number) FROM public.planner_days WHERE section_id=sec.id)<>n
   OR EXISTS(SELECT 1 FROM public.planner_days p WHERE p.section_id=sec.id AND
    (p.guide_day_id IS NULL OR p.status<>'planned' OR p.scheduled_date IS NULL OR
     p.scheduled_date NOT IN (old_dates[p.planner_day_number],new_dates[p.planner_day_number]))) THEN RAISE EXCEPTION 'Unexpected lesson sequence'; END IF;
  IF EXISTS(SELECT 1 FROM public.planner_day_delivery WHERE section_id=sec.id)
   THEN RAISE EXCEPTION 'Actual delivery exists; review before rescheduling'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.section_calendars WHERE section_id=sec.id
   AND start_date IN (DATE '2027-02-08',DATE '2027-02-03') AND end_date IN (DATE '2027-03-20',DATE '2027-03-19')
   AND meeting_weekdays=ARRAY[1,2,3,4]) THEN RAISE EXCEPTION 'Unexpected section calendar'; END IF;
  IF EXISTS(SELECT 1 FROM public.section_calendar_exceptions WHERE section_id=sec.id
   AND exception_date BETWEEN DATE '2027-02-03' AND DATE '2027-03-19' AND NOT counts_as_teaching_day) THEN RAISE EXCEPTION 'Conflicting local closure'; END IF;
  UPDATE public.sections SET start_date=DATE '2027-02-03',end_date=DATE '2027-03-19'
   WHERE id=sec.id AND (start_date<>DATE '2027-02-03' OR end_date<>DATE '2027-03-19');
  UPDATE public.section_calendars SET start_date=DATE '2027-02-03',end_date=DATE '2027-03-19'
   WHERE section_id=sec.id AND (start_date<>DATE '2027-02-03' OR end_date<>DATE '2027-03-19');
  UPDATE public.planner_days SET scheduled_date=new_dates[planner_day_number] WHERE section_id=sec.id AND scheduled_date IS DISTINCT FROM new_dates[planner_day_number];
  INSERT INTO public.section_calendar_exceptions(school_id,section_id,exception_date,exception_type,reason,counts_as_teaching_day)
   SELECT sec.school_id,sec.id,d,'special_schedule','Spring 6A review/practice/makeup buffer using existing course lessons; no new lesson or attendance completion implied.',true
   FROM unnest(ARRAY[DATE '2027-03-17',DATE '2027-03-18']) d
   ON CONFLICT(section_id,exception_date) DO NOTHING;
  IF (SELECT count(*) FROM public.section_calendar_exceptions WHERE section_id=sec.id
    AND exception_date IN (DATE '2027-03-17',DATE '2027-03-18') AND exception_type='special_schedule'
    AND counts_as_teaching_day AND reason='Spring 6A review/practice/makeup buffer using existing course lessons; no new lesson or attendance completion implied.')<>2 THEN
    RAISE EXCEPTION 'Review dates conflict with an existing calendar event'; END IF;
 END LOOP;
 IF before_lessons IS DISTINCT FROM (SELECT jsonb_agg(CASE WHEN p.section_id=ANY(ids) THEN to_jsonb(p)-'scheduled_date' ELSE to_jsonb(p) END ORDER BY p.id) FROM public.planner_days p)
  OR before_sections IS DISTINCT FROM (SELECT jsonb_agg(CASE WHEN s.id=ANY(ids) THEN to_jsonb(s)-ARRAY['start_date','end_date'] ELSE to_jsonb(s) END ORDER BY s.id) FROM public.sections s)
  OR before_calendars IS DISTINCT FROM (SELECT jsonb_agg(CASE WHEN c.section_id=ANY(ids) THEN to_jsonb(c)-ARRAY['start_date','end_date'] ELSE to_jsonb(c) END ORDER BY c.id) FROM public.section_calendars c)
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(original_exceptions) e WHERE NOT EXISTS(SELECT 1 FROM public.section_calendar_exceptions x WHERE to_jsonb(x)=e)) THEN
  RAISE EXCEPTION 'Protected fields changed'; END IF;
 FOREACH tab IN ARRAY protected LOOP
  IF hashes ? tab THEN
   EXECUTE format('SELECT md5(coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),''[]''::jsonb)::text) FROM public.%I x',tab) INTO h;
   IF h IS DISTINCT FROM hashes->>tab THEN RAISE EXCEPTION 'History/content changed: %',tab; END IF;
  END IF;
 END LOOP;
END;
$night$;
