import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TreatmentSchema, type Treatment } from '@kine/schema';
import { TreatmentForm, blankTreatment, saveTreatment, treatmentProblem } from './TreatmentForm';

export const valid: Treatment = {
  structures: [
    { name: 'Three act', outline: 'Setup, turn, end', reason: 'Classic' },
    { name: 'Loop', outline: 'Repeat', reason: 'Odd' },
    { name: 'Reverse', outline: 'End first', reason: 'Bold' },
  ],
  chosenIndex: 1,
  chosenReason: 'Fits the short length',
  logline: 'A boy finds a fox.',
  subject: 'The boy',
  goal: 'Keep the fox',
  openingQuestion: 'Will he keep it?',
  arc: { setup: 'Finds it', turn: 'Loses it', ending: 'Releases it' },
  endingAnswer: 'He lets go.',
  benchmark: { learn: 'Pace', avoid: 'Talk' },
  shotList: [{ shot: 'Wide of the field', reason: 'Sets the space', beatIndex: 0 }],
  beats: [{ kind: 'hook', atSec: 0, text: 'The fox appears' }, { kind: 'ending', atSec: 20, text: 'He lets go' }],
};

describe('Treatment form (SQ-12)', () => {
  it('renders every field, with the chosen structure checked', () => {
    const out = renderToStaticMarkup(<TreatmentForm draft={valid} error={null} busy={false} onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} />);
    for (const l of ['Logline', 'Subject', 'Goal', 'Opening question', 'Arc: setup', 'Arc: turn', 'Arc: ending', 'Ending answer', 'Why this structure', 'Learn', 'Avoid', 'Shot list', 'Beat sheet']) expect(out).toContain(l);
    expect(out.match(/data-testid="treatment-structure"/g)).toHaveLength(3);
    expect(out.match(/data-testid="treatment-beat"/g)).toHaveLength(2);
    expect(out).toMatch(/<input[^>]*aria-label="Chosen structure 2"[^>]*checked|<input[^>]*checked[^>]*aria-label="Chosen structure 2"/);
    expect(out).not.toMatch(/<button[^>]*disabled=""[^>]*>Save/);
  });

  it('Save sends one treatment.update with the full validated object', async () => {
    const edited = { ...valid, beats: valid.beats.map((b, i) => (i === 1 ? { ...b, text: 'He waves goodbye' } : b)) };
    const send = vi.fn().mockResolvedValue({ updatedAt: 1 });
    expect(await saveTreatment(edited, send)).toEqual({ ok: true });
    expect(send).toHaveBeenCalledTimes(1);
    const [type, payload] = send.mock.calls[0] as [string, { treatment: Treatment }];
    expect(type).toBe('treatment.update');
    expect(payload.treatment.beats[1]?.text).toBe('He waves goodbye');
    expect(TreatmentSchema.safeParse(payload.treatment).success).toBe(true);
  });

  it('a fourth structure or an empty logline is invalid: Save disabled and nothing sent', async () => {
    const four = { ...valid, structures: [...valid.structures, valid.structures[0]!] };
    const empty = { ...valid, logline: '' };
    for (const bad of [four, empty]) {
      expect(treatmentProblem(bad)).not.toBeNull();
      const send = vi.fn();
      expect('error' in (await saveTreatment(bad, send))).toBe(true);
      expect(send).not.toHaveBeenCalled();
    }
    const out = renderToStaticMarkup(<TreatmentForm draft={empty} error={null} busy={false} onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} />);
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>Save/);
    expect(treatmentProblem(blankTreatment())).not.toBeNull();
  });

  it('an engine error comes back as the error line', async () => {
    expect(await saveTreatment(valid, vi.fn().mockRejectedValue(new Error('boom')))).toEqual({ error: 'boom' });
  });
});
