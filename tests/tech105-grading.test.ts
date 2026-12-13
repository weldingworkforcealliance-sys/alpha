import { describe, expect, it } from 'vitest';
import { previewTech105Grade, TECH105_WEIGHTS, type Tech105AssessmentId, type Tech105Mark } from '../lib/tech105-grading';

describe('TECH105 Spring 2027 grading preview', () => {
  it('keeps an unmarked midterm pending, without renormalizing or assigning zero', () => {
    const marks = Object.fromEntries(Object.keys(TECH105_WEIGHTS).map(id => [id, { earned: 80, possible: 100 }])) as Record<Tech105AssessmentId, Tech105Mark>;
    marks.midterm = null;
    expect(previewTech105Grade(marks)).toEqual({ earnedCoursePoints: 72, gradedWeightPercent: 90, pending: ['midterm'], coursePercent: null });
  });
  it('weights the final at 20%, all eight other assessments at 10%', () => {
    const marks = Object.fromEntries(Object.keys(TECH105_WEIGHTS).map(id => [id, { earned: 40, possible: 50 }])) as Record<Tech105AssessmentId, Tech105Mark>;
    marks['final-exam'] = { earned: 100, possible: 100 };
    expect(previewTech105Grade(marks).coursePercent).toBe(84);
    expect(Object.values(TECH105_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it('distinguishes an explicitly awarded zero from missing work', () => {
    expect(previewTech105Grade({ midterm: { earned: 0, possible: 100 } }).pending).not.toContain('midterm');
    expect(previewTech105Grade({}).coursePercent).toBeNull();
  });
  it.each([{ earned: -1, possible: 100 }, { earned: 2, possible: 1 }, { earned: NaN, possible: 100 }, { earned: 0, possible: 0 }, { earned: 1, possible: Infinity }])('rejects invalid marks %o', mark => {
    expect(() => previewTech105Grade({ midterm: mark })).toThrow('Invalid mark');
  });
});
