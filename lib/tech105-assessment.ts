/** Public contracts for the manual TECH105 assessment runtime. No answer keys. */
export type Tech105GradedQuestion = {
  key: string; number: number; type: 'mc' | 'text'; text: string;
  options: Record<string, string> | null; points: number;
  domain: string | null; section: string | null;
};
export type Tech105StudentAssessment = {
  id: string; title: string; points: number; courseWeightPercent: number;
  instructions: string[];
  sheets: Array<{ key: string; title: string; image_url: string; alt: string }>;
  questions: Tech105GradedQuestion[];
};
export type Tech105Assignment = {
  id: string; section_id: string; assessment_id: string; instrument_version: number;
  title: string; join_code: string; status: 'active' | 'ended'; expires_at: string;
  gradebook_id: string; gradebook_item_id: string; possible_score: number;
  course_weight_percent: number; submitted_count: number;
};
export type Tech105Catalog = {
  gradebook_id: string | null;
  instruments: Array<{
    id: string; version: number; title: string; points: number; courseWeightPercent: number;
    gradebook_id: string | null; gradebook_item_id: string | null;
  }>;
  scoreStatusOptions: Array<{ code: string; label: string }>;
};
export type Tech105GradedReceipt = {
  submission_id: string; submitted_at: string;
  status: 'pending_review' | 'released'; score: number | null;
  possible_score: number; percent: number | null;
  released_at: string | null; feedback: string | null; marks?: Tech105Marks | null;
};
export type Tech105GradedSaved = {
  attempt_id: string; revision: number; answers: Record<string, string>; saved_at: string;
  receipt: Tech105GradedReceipt | null; assessment?: Tech105StudentAssessment;
};
export type Tech105QuestionMark = { score: number | null; feedback: string };
export type Tech105Marks = Record<string, Tech105QuestionMark>;
export type Tech105GradedAttemptSummary = {
  id: string; student_id: string; student_name: string; external_student_id: string;
  status: 'draft' | 'pending_review' | 'in_review' | 'ready_to_release' | 'released';
  submitted_at: string | null; saved_at: string; score: number | null; possible_score: number;
};
export type Tech105PrivateRubric = {
  rubric_by_question: Record<string, {
    key?: string; points?: number; answerGuidance?: string;
    criteria: Array<{ label: string; points: number; answerGuidance: string }>;
    cloTags?: string[]; numericTolerance?: unknown;
  }>;
  [key: string]: unknown;
};
export type Tech105GradedReview = {
  attempt: Tech105GradedAttemptSummary;
  assignment: Tech105Assignment; assessment: Tech105StudentAssessment;
  private_payload: Tech105PrivateRubric; answers: Record<string, string>;
  marks: Tech105Marks; feedback: string; review_revision: number;
  gradebook_attempt_id: string | null;
  gradebook_revision: number | null; current_gradebook_revision: number | null;
  released_score: number | null; released_at: string | null;
};
export type Tech105Gradebook = {
  gradebook_id: string | null;
  instruments: Tech105Catalog['instruments'];
  students: Array<{
    student_id: string; student_name: string; external_student_id: string | null;
    marks: Record<string, {
      score: number | null; possible_score: number | null;
      status: 'pending' | 'graded'; gradebook_attempt_id: string | null; revision: number | null;
    }>;
  }>;
};

/** Only a complete set of valid marks may be released; absence never means zero. */
export function summarizeTech105Marks(assessment: Tech105StudentAssessment, marks: Tech105Marks) {
  const allowed = new Set(assessment.questions.map(question => question.key));
  if (Object.keys(marks).some(key => !allowed.has(key))) throw new Error('Unknown question mark');
  const pending: string[] = [];
  let total = 0;
  for (const question of assessment.questions) {
    const mark = marks[question.key];
    if (!mark || mark.score === null) { pending.push(question.key); continue; }
    if (!Number.isFinite(mark.score) || mark.score < 0 || mark.score > question.points) {
      throw new Error(`Invalid mark for ${question.key}`);
    }
    total += mark.score;
  }
  return { pending, score: pending.length ? null : total, possible_score: assessment.points };
}

export const tech105GradedStorageKey = (code: string) => `ltg-tech105-graded-v1-${code.toUpperCase()}`;
