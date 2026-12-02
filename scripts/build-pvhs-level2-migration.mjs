import fs from 'node:fs';
const dir='curriculum/pvhs-level2-20261202';
const payload=JSON.parse(fs.readFileSync(dir+'/migration-payload.json','utf8'));
const fields=Object.keys({...payload[0].common,...payload[0].days[0]}).filter(k=>!['number','date','outcomes'].includes(k));
const sql=`-- Generated from owner-supplied syllabi; edit the generator/lesson sequence, then regenerate.
-- 214/215: 54 days per owner's explicit correction; 220/250: 55 days.
-- Stable section codes retain their legacy -55 suffix. No attendance/marks are entered.
DO $planners$
DECLARE
 payload jsonb := $data$${JSON.stringify(payload)}$data$::jsonb;
 c jsonb; d jsonb; o jsonb; merged jsonb;
 co public.cohorts%ROWTYPE; sec public.sections%ROWTYPE;
 authority_id uuid; guide_id_value uuid; day_id uuid; outcome_id_value uuid;
 day_record public.course_guide_days%ROWTYPE;
 n integer; k integer; t integer; minutes integer; durations integer[];
 fields text[] := ARRAY['opening_review','demonstration','guided_practice','assessment','record_link_expectation'];
 types text[] := ARRAY['opening','demonstration','guided_practice','assessment','closure'];
 titles text[] := ARRAY['Readiness and target','Focused demonstration','Guided and independent work','Evidence review','Safe closeout and next step'];
 existing boolean; expected_dates date[]; calendar_dates date[];
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('pvhs_level2_syllabus_guides_20261202'));
 SELECT c.* INTO STRICT co FROM public.cohorts c JOIN public.schools s ON s.id=c.school_id
 WHERE c.cohort_code='PVHS-A-L2-2627' AND s.name IN ('Passaic County Community College','LTG Welding Demonstration School');
 FOR c IN SELECT value FROM jsonb_array_elements(payload) LOOP
  SELECT * INTO STRICT sec FROM public.sections WHERE school_id=co.school_id AND cohort_id=co.id
   AND section_code='PVHS-A-WLD'||(c->>'code')||'-2627-55';
  n=(c->>'count')::integer; minutes=(c->>'minutes')::integer;
  SELECT array_agg((x->>'date')::date ORDER BY (x->>'number')::integer) INTO expected_dates FROM jsonb_array_elements(c->'days') x;
  IF sec.start_date IS DISTINCT FROM expected_dates[1] OR sec.end_date IS DISTINCT FROM expected_dates[n]
   OR sec.planned_minutes_per_day IS DISTINCT FROM minutes OR sec.planned_instructional_days NOT IN (n,55)
   OR sec.status<>'planned' OR cardinality(expected_dates)<>n THEN
   RAISE EXCEPTION 'Unexpected target section state: %', sec.section_code;
  END IF;
  SELECT id INTO guide_id_value FROM public.course_guides WHERE school_id=co.school_id AND course_id=sec.course_id
   AND academic_year='2026-2027' AND version_label=c->>'version';
  existing=FOUND;
  IF NOT existing THEN
   IF EXISTS(SELECT 1 FROM public.planner_days WHERE section_id=sec.id)
    OR EXISTS(SELECT 1 FROM public.course_guides WHERE school_id=co.school_id AND course_id=sec.course_id)
    OR EXISTS(SELECT 1 FROM public.course_curriculum WHERE school_id=co.school_id AND course_id=sec.course_id) THEN
    RAISE EXCEPTION 'Existing content requires review: %',sec.section_code;
   END IF;
   INSERT INTO public.course_curriculum(school_id,course_id,version,curriculum_text,approved_date,approval_authority,status,locked)
   VALUES(co.school_id,sec.course_id,c->>'version',
    'Source: '||(c->'source'->>'filename')||E'\\nSHA-256: '||(c->'source'->>'sha256')||E'\\n'||(c->>'source_text'),
    DATE '2026-12-02','Owner-selected Genco syllabus for LTG use; not a representation of college or AWS approval','approved',true)
   RETURNING id INTO authority_id;
   FOR o IN SELECT value FROM jsonb_array_elements(c->'outcomes') LOOP
    INSERT INTO public.course_outcomes(school_id,course_id,curriculum_id,outcome_code,outcome_text,locked)
    VALUES(co.school_id,sec.course_id,authority_id,'CLO'||(o->>'number'),o->>'text',true);
   END LOOP;
   INSERT INTO public.course_guides(school_id,course_id,guide_name,academic_year,version_label,planned_instructional_days,status,curriculum_authority_id,time_authority_model,authority_notes)
   VALUES(co.school_id,sec.course_id,'PVHS Level 2 A WLD '||(c->>'code')||' — '||(c->>'title')||' ('||n||' days)',
    '2026-2027',c->>'version',n,'active',authority_id,'ltg_section',
    'Daily sequence authored from owner-supplied syllabus. Owner authorized LTG use December 2, 2026. No institutional/AWS approval inferred. Grading factors: '||(c->>'weights'))
   RETURNING id INTO guide_id_value;
  ELSE
   SELECT curriculum_authority_id INTO authority_id FROM public.course_guides WHERE id=guide_id_value;
   IF NOT EXISTS(SELECT 1 FROM public.course_curriculum WHERE id=authority_id AND locked AND status='approved'
      AND version=c->>'version' AND course_id=sec.course_id AND school_id=co.school_id)
    OR (SELECT count(*) FROM public.course_guide_days WHERE guide_id=guide_id_value)<>n
    OR (SELECT count(*) FROM public.planner_days WHERE section_id=sec.id)<>n THEN
    RAISE EXCEPTION 'Existing version is incomplete or changed: %',sec.section_code;
   END IF;
  END IF;
  IF (c->>'code')::integer IN (214,215) THEN
   IF EXISTS(SELECT 1 FROM public.section_calendar_exceptions WHERE section_id=sec.id AND exception_date=DATE '2027-02-16'
      AND (exception_type<>'closed' OR counts_as_teaching_day)) THEN RAISE EXCEPTION 'Conflicting February 16 exception'; END IF;
   INSERT INTO public.section_calendar_exceptions(school_id,section_id,exception_date,exception_type,reason,counts_as_teaching_day)
   VALUES(co.school_id,sec.id,DATE '2027-02-16','closed','PVHS official 2026-27 calendar: Presidents Day recess',false)
   ON CONFLICT(section_id,exception_date) DO NOTHING;
   IF EXISTS(SELECT 1 FROM public.sections WHERE instructional_block_id=sec.instructional_block_id
       AND section_code NOT IN ('PVHS-A-WLD214-2627-55','PVHS-A-WLD215-2627-55')) THEN
    RAISE EXCEPTION 'Block 2 shared with another section'; END IF;
   UPDATE public.instructional_blocks SET planned_instructional_days=54
    WHERE id=sec.instructional_block_id AND planned_instructional_days<>54;
   UPDATE public.sections SET planned_instructional_days=54,section_name='PVHS A - WLD '||(c->>'code')||' (54 days)'
    WHERE id=sec.id AND planned_instructional_days<>54;
  END IF;
  SELECT array_agg(v::date ORDER BY v) INTO calendar_dates
  FROM public.section_calendars cal CROSS JOIN LATERAL generate_series(cal.start_date::timestamp,cal.end_date::timestamp,interval '1 day') v
  WHERE cal.section_id=sec.id AND extract(isodow FROM v)::integer=ANY(cal.meeting_weekdays)
   AND NOT EXISTS(SELECT 1 FROM public.section_calendar_exceptions e WHERE e.section_id=sec.id AND e.exception_date=v::date AND NOT e.counts_as_teaching_day);
  IF calendar_dates IS DISTINCT FROM expected_dates THEN RAISE EXCEPTION 'Calendar/payload mismatch for %',sec.section_code; END IF;
  FOR d IN SELECT value FROM jsonb_array_elements(c->'days') LOOP
   merged=(c->'common')||d;
   day_record=jsonb_populate_record(NULL::public.course_guide_days,merged);
   IF NOT existing THEN
    INSERT INTO public.course_guide_days(school_id,course_id,guide_id,planner_day_number,${fields.join(',')})
    VALUES(co.school_id,sec.course_id,guide_id_value,(d->>'number')::integer,${fields.map(f=>'day_record.'+f).join(',')}) RETURNING id INTO day_id;
    FOR o IN SELECT value FROM jsonb_array_elements(d->'outcomes') LOOP
     SELECT id INTO STRICT outcome_id_value FROM public.course_outcomes WHERE curriculum_id=authority_id AND outcome_code='CLO'||(o#>>'{}');
     INSERT INTO public.course_guide_day_outcomes(school_id,course_id,guide_day_id,outcome_id) VALUES(co.school_id,sec.course_id,day_id,outcome_id_value);
    END LOOP;
    durations=CASE WHEN minutes=60 THEN ARRAY[5,10,35,5,5] ELSE ARRAY[10,15,75,10,10] END; t=0;
    FOR k IN 1..5 LOOP
     INSERT INTO public.course_guide_day_segments(school_id,course_id,guide_day_id,sequence_number,segment_type,segment_title,planned_minutes,start_minute,end_minute,instructor_actions,student_actions)
     VALUES(co.school_id,sec.course_id,day_id,k,types[k],titles[k],durations[k],t,t+durations[k],
      CASE WHEN k=5 THEN 'Supervise shutdown, tool accountability and cleanup; review evidence identity and carry unfinished work forward as a hold.' ELSE merged->>fields[k] END,
      CASE k WHEN 1 THEN 'Identify the task, reference and hazards; show readiness before work.'
       WHEN 2 THEN 'Explain the demonstrated requirement and identify the first inspection point.'
       WHEN 3 THEN (merged->>'guided_practice')||' '||(merged->>'independent_practice')
       WHEN 4 THEN 'Submit '||lower(merged->>'evidence_check_for_understanding')||' and explain the actual result.'
       ELSE 'Label and store evidence, safely reset the work area and record the next action.' END); t=t+durations[k];
    END LOOP;
    INSERT INTO public.planner_days(school_id,section_id,course_id,guide_day_id,planner_day_number,scheduled_date,title,status)
    VALUES(co.school_id,sec.id,sec.course_id,day_id,(d->>'number')::integer,(d->>'date')::date,d->>'title','planned');
   ELSE
    SELECT id INTO STRICT day_id FROM public.course_guide_days WHERE guide_id=guide_id_value AND planner_day_number=(d->>'number')::integer;
    IF EXISTS(SELECT 1 FROM jsonb_each_text(merged-ARRAY['number','date','outcomes']) f
      WHERE (SELECT to_jsonb(g)->>f.key FROM public.course_guide_days g WHERE id=day_id) IS DISTINCT FROM f.value)
     OR NOT EXISTS(SELECT 1 FROM public.planner_days WHERE section_id=sec.id AND guide_day_id=day_id
       AND planner_day_number=(d->>'number')::integer AND scheduled_date=(d->>'date')::date AND status='planned') THEN
     RAISE EXCEPTION 'Existing lesson changed: % day %',sec.section_code,d->>'number'; END IF;
   END IF;
   IF (SELECT count(*) FROM public.course_guide_day_segments WHERE guide_day_id=day_id)<>5
    OR (SELECT sum(planned_minutes) FROM public.course_guide_day_segments WHERE guide_day_id=day_id)<>minutes
    OR (SELECT count(*) FROM public.course_guide_day_outcomes WHERE guide_day_id=day_id)<>jsonb_array_length(d->'outcomes') THEN
    RAISE EXCEPTION 'Invalid timing/outcome coverage on %',day_id; END IF;
  END LOOP;
  INSERT INTO public.section_progress(school_id,section_id,current_planner_day_number) VALUES(co.school_id,sec.id,1)
   ON CONFLICT(section_id) DO NOTHING;
 END LOOP;
END $planners$;
`;
if(Buffer.byteLength(sql)>990000)throw Error('Migration exceeds tool limit');
fs.writeFileSync('supabase/migrations/20261202183228_pvhs_level2_syllabus_55_day_guides.sql',sql);
console.log('Migration bytes',Buffer.byteLength(sql));
