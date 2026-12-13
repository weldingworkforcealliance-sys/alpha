// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, configure, render, screen } from '@testing-library/react';
import StudentAssessmentPage from '../app/join/[code]/page';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase-browser', () => ({ getSupabase: () => ({ rpc }) }));
vi.mock('next/navigation', () => ({ useParams: () => ({ code: 'SYNTH2' }) }));
vi.setConfig({ testTimeout: 15000 });
configure({ asyncUtilTimeout: 10000 });

const payload = (version = 0) => ({
  session: {
    runtime_version: version, session_id: 'synthetic', session_name: 'Synthetic classroom',
    assessment_title: 'Synthetic activity', question_count: 1, expected_students: 1,
    instructions: null, allow_team_members: false, reference_title: null,
    reference_image_url: null, reference_body: null, show_student_score: false,
  },
  questions: [{ key: 'S1', number: 1, text: 'Synthetic prompt', domain: 'test', type: 'text', options: null }],
});
beforeEach(() => { localStorage.clear(); rpc.mockReset(); });
afterEach(cleanup);

it('falls back to the standard getter only when the new RPC is absent', async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Missing function' } });
  rpc.mockResolvedValueOnce({ data: payload(), error: null });
  render(<StudentAssessmentPage />);
  await screen.findByRole('button', { name: 'Begin Live Activity' });
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(['get_tech105_classroom_assessment', 'get_classroom_assessment']);
});

it('does not bypass an invalid/ended session through the legacy getter', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Session ended' } });
  render(<StudentAssessmentPage />);
  await screen.findByText('Session ended');
  expect(rpc).toHaveBeenCalledTimes(1);
});

it('uses runtime v2 without treating a historical v1 local draft as migrated', async () => {
  localStorage.setItem('ltg-tech105-SYNTH2', JSON.stringify({ token: 'historical-token', name: 'Old learner', studentId: 'OLD', answers: {}, revision: 4 }));
  rpc.mockResolvedValue({ data: payload(2), error: null });
  render(<StudentAssessmentPage />);
  await screen.findByRole('button', { name: 'Begin activity' });
  expect((screen.getByLabelText('Student name') as HTMLInputElement).value).toBe('');
  expect(localStorage.getItem('ltg-tech105-SYNTH2')).not.toBeNull();
  expect(localStorage.getItem('ltg-assessment-SYNTH2')).toBeNull();
});

it('does not submit old measurement activities through the ordinary text runtime', async () => {
  rpc.mockResolvedValue({ data: payload(1), error: null });
  render(<StudentAssessmentPage />);
  await screen.findByText('Activity unavailable');
  expect(screen.queryByRole('button', { name: 'Begin Live Activity' })).toBeNull();
});
