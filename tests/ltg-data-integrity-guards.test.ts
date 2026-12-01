import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (filename: string) =>
  readFileSync(join(process.cwd(), filename), 'utf8');

const payroll = read('supabase/migrations/20261201101000_timeclock_reporting_exclude_unreviewed_long_shifts.sql');
const attendance = read('supabase/migrations/20261201101100_attendance_guard_empty_finalizations.sql');
const roster = read('supabase/migrations/20261201101200_gradebook_roster_auto_sync.sql');
const timeclockPage = read('app/time-clock/page.tsx');

describe('December 2026 LTG data integrity repair', () => {
  it('excludes anomalous completed shifts from reported totals without inventing payable hours', () => {
    expect(payroll).toContain('private.timeclock_reported_employee_hours');
    expect(payroll).toContain('te.clock_out_at > te.clock_in_at');
    expect(payroll).toContain('long_shift_threshold_hours');
    expect(payroll).toContain("verified.override_mode = 'daily_cap'");
    expect(payroll).not.toMatch(/\bupdate\s+public\.timeclock_entries\b/i);
    expect(payroll).not.toMatch(/\bdelete\s+from\s+public\.timeclock_entries\b/i);
  });

  it('blocks both manual and automatic empty instructional attendance finalization', () => {
    expect(attendance).toContain('private.finalize_attendance_session_core');
    expect(attendance).toContain('public.run_class_end_of_day_cleanup');
    expect(attendance).toContain("v_session.session_type = 'instructional'");
    expect(attendance).toContain('marked.session_id = ats.id');
    expect(attendance).toContain('marked.initial_status is not null');
    expect(attendance).toContain('Cannot finalize instructional attendance with no recorded student marks');
    expect(attendance).not.toMatch(/\bupdate\s+public\.attendance_records\s+set\s+initial_status\b/i);
  });

  it('synchronizes gradebook enrollment without changing any grades', () => {
    expect(roster).toContain('public.gradebook_enrollment_source');
    expect(roster).toContain('ON CONFLICT (gradebook_id, student_id) DO UPDATE');
    expect(roster).toContain('AFTER INSERT OR UPDATE OF active, pair_id, student_id OR DELETE');
    expect(roster).toContain("s.section_code IN ('PCCC-NIGHT-WLD114-2627', 'PCCC-NIGHT-WLD115-2627')");
    expect(roster).not.toMatch(/\b(insert|update|delete)\s+(into\s+|from\s+)?public\.gradebook_(attempts|revisions|finalizations)\b/i);
    expect(roster).toContain('REVOKE ALL ON FUNCTION private.sync_pair_gradebook_rosters(uuid)');
  });

  it('keeps rostered staff visible in reports even with zero punches', () => {
    expect(timeclockPage).toContain('const employeeReportRows = useMemo');
    expect(timeclockPage).toContain('employee.active');
    expect(timeclockPage).toContain('No punches recorded: verify schedule and missing time');
    expect(timeclockPage).toContain('employees.filter((employee) => employee.active).map');
    expect(timeclockPage).not.toContain('disabled={actionLoading || filteredEntries.length === 0}');
  });
});
