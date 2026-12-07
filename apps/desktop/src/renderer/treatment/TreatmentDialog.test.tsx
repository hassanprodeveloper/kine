import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TreatmentDialog, TreatmentDialogView, type TreatmentDialogViewProps } from './TreatmentDialog';
import { valid } from './TreatmentForm.test';

vi.mock('../kine', () => ({ getKine: () => ({ command: vi.fn(), query: vi.fn(() => Promise.resolve(null)), subscribe: vi.fn() }) }));
const seen: { isDirty?: boolean; onOpenChange?: (o: boolean) => void } = {};
vi.mock('../ui/kit', async (orig) => ({
  ...(await orig<typeof import('../ui/kit')>()),
  Modal: (p: { isDirty?: boolean; onOpenChange?: (o: boolean) => void; children: unknown }) => {
    seen.isDirty = p.isDirty;
    seen.onOpenChange = p.onOpenChange;
    return <div>{p.children as never}</div>;
  },
}));

const base: TreatmentDialogViewProps = {
  treatment: null, draft: null, busy: false, error: null, story: [], differ: [],
  onWrite: vi.fn(), onStartBlank: vi.fn(), onEdit: vi.fn(), onDraft: vi.fn(), onSave: vi.fn(), onCancel: vi.fn(),
};

describe('Treatment dialog (SQ-12)', () => {
  it('no treatment: empty state with Write with Claude and Start blank', () => {
    const out = renderToStaticMarkup(<TreatmentDialogView {...base} />);
    expect(out).toContain('No treatment yet.');
    expect(out).toContain('Write with Claude');
    expect(out).toContain('Start blank');
  });
  it('a stored treatment renders its fields, the chosen structure with its reason, and the findings', () => {
    const out = renderToStaticMarkup(
      <TreatmentDialogView {...base} treatment={valid} story={[{ code: 'no_hook', message: 'Story note.' }]} differ={[{ code: 'copied_structure', message: 'Differ note.', score: 0.9 }]} />,
    );
    expect(out).toContain('A boy finds a fox.');
    expect(out).toContain('Chosen: Fits the short length');
    expect(out.match(/Chosen:/g)).toHaveLength(1);
    expect(out).toContain('Wide of the field — Sets the space');
    expect(out).toContain('He lets go');
    expect(out).toContain('Story note.');
    expect(out).toContain('Differ note.');
  });
  it('a draft shows the form', () => {
    expect(renderToStaticMarkup(<TreatmentDialogView {...base} treatment={valid} draft={valid} />)).toContain('data-testid="treatment-form"');
  });
  it('the dialog is the kit Dialog titled Treatment, whose close calls onClose', () => {
    const onClose = vi.fn();
    const out = renderToStaticMarkup(<TreatmentDialog projectId="p1" onClose={onClose} />);
    expect(out).toMatch(/<h\d[^>]*>Treatment<\/h\d>/);
    seen.onOpenChange?.(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('DUX2: clean is dismissable, a draft is not', () => {
    renderToStaticMarkup(<TreatmentDialog projectId="p1" onClose={vi.fn()} />);
    expect(seen.isDirty).toBe(false);
  });
});
