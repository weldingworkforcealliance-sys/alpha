import { describe, expect, it } from 'vitest';
import { summarizeTech105Marks, tech105GradedStorageKey, type Tech105StudentAssessment } from '../lib/tech105-assessment';

const assessment: Tech105StudentAssessment = {
  id: 'synthetic', title: 'Synthetic rubric', points: 10, courseWeightPercent: 10,
  instructions: [], sheets: [], questions: [
    { key: 'S1', number: 1, type: 'text', text: 'Work', options: null, points: 4, domain: null, section: null },
    { key: 'S2', number: 2, type: 'text', text: 'Explanation', options: null, points: 6, domain: null, section: null },
  ],
};
describe('manual TECH105 marking', () => {
  it('retains pending marks as null instead of scoring incomplete work as zero', () => {
    expect(summarizeTech105Marks(assessment, {})).toEqual({ pending: ['S1', 'S2'], score: null, possible_score: 10 });
    expect(summarizeTech105Marks(assessment, { S1: { score: 3, feedback: '' }, S2: { score: null, feedback: 'Reviewing' } }).score).toBeNull();
  });
  it('counts an explicit earned zero only when every question has a mark', () => {
    expect(summarizeTech105Marks(assessment, { S1: { score: 0, feedback: '' }, S2: { score: 6, feedback: '' } })).toEqual({ pending: [], score: 6, possible_score: 10 });
  });
  it('rejects unknown question keys, excessive marks and nonfinite values', () => {
    expect(() => summarizeTech105Marks(assessment, { unknown: { score: 2, feedback: '' } })).toThrow('Unknown');
    for (const score of [-1, 5, NaN, Infinity]) expect(() => summarizeTech105Marks(assessment, { S1: { score, feedback: '' } })).toThrow('Invalid');
  });
  it('separates graded submissions from historical practice recovery keys', () => {
    expect(tech105GradedStorageKey('abc123')).toBe('ltg-tech105-graded-v1-ABC123');
  });
});
