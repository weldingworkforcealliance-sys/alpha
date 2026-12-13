/** Spring 2027 instructor-approved weights; practice never contributes. */
export const TECH105_WEIGHTS = {
  'exam-01': 10,
  'exam-02': 10,
  midterm: 10,
  'project-01': 10,
  'project-02': 10,
  'project-03': 10,
  'lab-01': 10,
  'lab-02': 10,
  'final-exam': 20,
} as const;

export type Tech105AssessmentId = keyof typeof TECH105_WEIGHTS;
export type Tech105Mark = { earned: number; possible: number } | null;

/** Preview only: never infer a zero for work awaiting marking or finalize a grade. */
export function previewTech105Grade(marks: Partial<Record<Tech105AssessmentId, Tech105Mark>>) {
  let earnedCoursePoints = 0;
  let gradedWeightPercent = 0;
  const pending: Tech105AssessmentId[] = [];
  for (const id of Object.keys(TECH105_WEIGHTS) as Tech105AssessmentId[]) {
    const mark = marks[id];
    if (mark == null) {
      pending.push(id);
      continue;
    }
    if (!Number.isFinite(mark.earned) || !Number.isFinite(mark.possible) || mark.possible <= 0 || mark.earned < 0 || mark.earned > mark.possible) {
      throw new Error(`Invalid mark for ${id}`);
    }
    earnedCoursePoints += (mark.earned / mark.possible) * TECH105_WEIGHTS[id];
    gradedWeightPercent += TECH105_WEIGHTS[id];
  }
  return {
    earnedCoursePoints,
    gradedWeightPercent,
    pending,
    coursePercent: pending.length === 0 ? earnedCoursePoints : null,
  };
}
