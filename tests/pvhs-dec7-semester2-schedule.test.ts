import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const level1 = read('supabase/migrations/20261202132000_pvhs_bc_block2_dec07_calendar.sql');
const level2 = read('supabase/migrations/20261202132100_pvhs_level2_a_wld214_215_schedule_setup.sql');

const closureDates = new Set([
  '2026-12-24', '2026-12-25', '2026-12-28', '2026-12-29',
  '2026-12-30', '2026-12-31', '2027-01-01',
  '2027-01-18', '2027-02-15',
]);

const instructionalDates = () => {
  const dates: string[] = [];
  let cursor = Date.parse('2026-12-07T00:00:00Z');
  while (dates.length < 55) {
    const stamp = new Date(cursor);
    const day = stamp.toISOString().slice(0, 10);
    if (stamp.getUTCDay() > 0 && stamp.getUTCDay() < 6 && !closureDates.has(day)) {
      dates.push(day);
    }
    cursor += 86_400_000;
  }
  return dates;
};

describe('PVHS December 7, 2026 block-2 schedule', () => {
  it('counts 55 actual weekdays excluding PVHS and PCCC closures', () => {
    const days = instructionalDates();
    expect(days).toHaveLength(55);
    expect(days[0]).toBe('2026-12-07');
    expect(days[54]).toBe('2027-03-04');
    expect(new Set(days).size).toBe(55);
    for (const day of closureDates) expect(days).not.toContain(day);
  });

  it('preserves existing approved level-1 55-day guides and never rewrites prior grades', () => {
    for (const code of ['PVHS-B-WLD114-2627-55','PVHS-B-WLD115-2627-55',
      'PVHS-C-WLD114-2627-55','PVHS-C-WLD115-2627-55']) {
      expect(level1).toContain(code);
    }
    expect(level1).toContain('guide_day_id IS NULL');
    expect(level1).toContain('NOT EXISTS (SELECT 1 FROM public.planner_day_delivery');
    expect(level1).toContain('eligible.day_number=p.planner_day_number');
    expect(level1).not.toMatch(/\bUPDATE public\.course_guide_days\b/i);
    expect(level1).not.toMatch(/\bUPDATE public\.gradebook_revisions\b/i);
    expect(level1).not.toMatch(/\bDELETE FROM public\.planner_days\b/i);
  });

  it('creates Level 2 semester 2 WLD 214/215 shells without pretending a syllabus exists', () => {
    expect(level2).toContain("'WLD 214'");
    expect(level2).toContain("'WLD 215'");
    expect(level2).toContain("'Semester 2'");
    expect(level2).toContain('PVHS-A-WLD214-2627-55');
    expect(level2).toContain('PVHS-A-WLD215-2627-55');
    expect(level2).toContain("TIME '11:30',TIME '12:30',60");
    expect(level2).toContain("TIME '12:30',TIME '14:30',120");
    expect(level2).toContain("'planned'");
    expect(level2).toContain('report_trigger,false');
    expect(level2).not.toMatch(/\bINSERT INTO public\.planner_days\b/i);
    expect(level2).not.toMatch(/\bINSERT INTO public\.course_guide_days\b/i);
    expect(level2).not.toMatch(/\bINSERT INTO public\.gradebook_revisions\b/i);
    expect(level2).not.toMatch(/\b(INSERT|UPDATE|DELETE)\s+(?:INTO\s+|FROM\s+)?public\.attendance_records\b/i);
    expect(level2).not.toMatch(/\b(INSERT|UPDATE|DELETE)\s+(?:INTO\s+|FROM\s+)?public\.gradebook_attempts\b/i);
  });

  it('flags exams and early dismissal for instructor verification rather than treating them as closures', () => {
    for (const migration of [level1, level2]) {
      expect(migration).toContain("DATE '2026-12-23'");
      expect(migration).toContain("DATE '2027-01-19'");
      expect(migration).toContain("DATE '2027-01-22'");
      expect(migration).toContain("DATE '2027-02-12'");
      expect(migration).toContain("'early_dismissal'");
      expect(migration).toContain("'special_schedule'");
      expect(migration).toContain("'2027-02-15'");
    }
  });
});
