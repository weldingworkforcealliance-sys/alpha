-- Keep persistent gradebook enrollment in sync with the attendance roster.
-- No grades, attempts, scores, or academic history are created or changed.
-- The existing gradebook_enrollment_source remains the authority.
CREATE OR REPLACE FUNCTION private.sync_pair_gradebook_rosters(p_pair_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_book uuid;
BEGIN
  IF p_pair_id IS NULL THEN RETURN; END IF;
  FOR v_book IN
    SELECT g.id FROM public.gradebooks g
    JOIN public.attendance_pairs ap ON ap.id = p_pair_id
    JOIN public.sections s ON s.id = g.section_id
      AND s.school_id = ap.school_id
    WHERE s.id IN (ap.primary_section_id, ap.completion_section_id)
  LOOP
    INSERT INTO public.gradebook_students (gradebook_id, student_id, active)
    SELECT v_book, source.student_id, bool_or(source.active)
    FROM public.gradebook_enrollment_source source
    WHERE source.gradebook_id = v_book
    GROUP BY source.student_id
    ON CONFLICT (gradebook_id, student_id) DO UPDATE
      SET active = EXCLUDED.active,
          last_synced_at = now()
      WHERE public.gradebook_students.active IS DISTINCT FROM EXCLUDED.active;

    UPDATE public.gradebook_students enrolled
    SET active = false, last_synced_at = now()
    WHERE enrolled.gradebook_id = v_book
      AND enrolled.active = true
      AND NOT EXISTS (
        SELECT 1 FROM public.gradebook_enrollment_source source
        WHERE source.gradebook_id = enrolled.gradebook_id
          AND source.student_id = enrolled.student_id
          AND source.active = true
      );
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION private.sync_pair_gradebook_rosters_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM private.sync_pair_gradebook_rosters(OLD.pair_id);
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.pair_id IS DISTINCT FROM NEW.pair_id THEN
      PERFORM private.sync_pair_gradebook_rosters(OLD.pair_id);
    END IF;
    PERFORM private.sync_pair_gradebook_rosters(NEW.pair_id);
  ELSE
    PERFORM private.sync_pair_gradebook_rosters(NEW.pair_id);
  END IF;
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS gradebook_sync_enrollment_changes ON public.attendance_pair_enrollments;
CREATE TRIGGER gradebook_sync_enrollment_changes
AFTER INSERT OR UPDATE OF active, pair_id, student_id OR DELETE
ON public.attendance_pair_enrollments
FOR EACH ROW EXECUTE FUNCTION private.sync_pair_gradebook_rosters_trigger();

CREATE OR REPLACE FUNCTION private.sync_gradebook_rosters_for_student_activation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_pair_id uuid;
BEGIN
  IF OLD.active IS DISTINCT FROM NEW.active THEN
    FOR v_pair_id IN
      SELECT DISTINCT e.pair_id FROM public.attendance_pair_enrollments e
      WHERE e.student_id = NEW.id AND e.school_id = NEW.school_id
    LOOP
      PERFORM private.sync_pair_gradebook_rosters(v_pair_id);
    END LOOP;
  END IF;
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS gradebook_sync_student_activation ON public.attendance_students;
CREATE TRIGGER gradebook_sync_student_activation
AFTER UPDATE OF active ON public.attendance_students
FOR EACH ROW EXECUTE FUNCTION private.sync_gradebook_rosters_for_student_activation();

CREATE OR REPLACE FUNCTION private.sync_gradebook_rosters_for_pair_activation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.sync_pair_gradebook_rosters(NEW.id);
  ELSIF OLD.active IS DISTINCT FROM NEW.active
      OR OLD.primary_section_id IS DISTINCT FROM NEW.primary_section_id
      OR OLD.completion_section_id IS DISTINCT FROM NEW.completion_section_id THEN
    PERFORM private.sync_pair_gradebook_rosters(NEW.id);
  END IF;
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS gradebook_sync_pair_activation ON public.attendance_pairs;
CREATE TRIGGER gradebook_sync_pair_activation
AFTER INSERT OR UPDATE OF active, primary_section_id, completion_section_id
ON public.attendance_pairs
FOR EACH ROW EXECUTE FUNCTION private.sync_gradebook_rosters_for_pair_activation();

REVOKE ALL ON FUNCTION private.sync_pair_gradebook_rosters(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.sync_pair_gradebook_rosters_trigger() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.sync_gradebook_rosters_for_student_activation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.sync_gradebook_rosters_for_pair_activation() FROM PUBLIC, anon, authenticated;

-- Recover only the two current Night sections with missing persisted rosters.
DO $backfill$
DECLARE v_pair_id uuid;
BEGIN
  FOR v_pair_id IN
    SELECT DISTINCT ap.id
    FROM public.attendance_pairs ap
    JOIN public.sections s ON s.id IN (ap.primary_section_id, ap.completion_section_id)
    WHERE s.section_code IN ('PCCC-NIGHT-WLD114-2627', 'PCCC-NIGHT-WLD115-2627')
  LOOP
    PERFORM private.sync_pair_gradebook_rosters(v_pair_id);
  END LOOP;
END;
$backfill$;
