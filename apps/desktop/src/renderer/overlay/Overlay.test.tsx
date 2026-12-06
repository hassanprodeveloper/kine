import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { TakeDetailResult } from '@kine/schema';
import { OverlayView, hasReviewSection, RewriteProposalView, isContentRejected, formatDuration, mediaUrl, timingOf, toneForState, type OverlayViewProps } from './Overlay';

const detail: TakeDetailResult = {
  take: { id: 't1', cardId: 'c1', number: 2, kind: 'standard', modelId: 'seedance-2.5', provider: 'byteplus', status: 'ready', createdAt: 1000, finishedAt: 62_000, approvedAt: null },
  request: { prompt: 'A fox runs across a rooftop', durationSec: 5, settings: { resolution: '720p', draft: false } },
  media: { assetId: 'a1', kind: 'video', hasProxy: true },
  usage: null,
  file: { displayPath: 'Rooftop Film/scenes/S001_rooftop/SH01/takes/T02.mp4' },
  lessonsUsed: [],
  attempts: [
    { id: 'at1', number: 1, trigger: 'user', state: 'failed', error: { code: 'provider_error', message: 'Generation failed', retryable: true, at: 5000 }, createdAt: 1000, submittedAt: 2000, finishedAt: 5000, providerJobId: null },
    { id: 'at2', number: 2, trigger: 'user', state: 'ready', error: null, createdAt: 6000, submittedAt: 7000, finishedAt: 62_000, providerJobId: 'cgt-abc' },
  ],
};
const props = (over: Partial<OverlayViewProps> = {}): OverlayViewProps => ({ projectId: 'p1', detail, variant: 'proxy', onVariant: () => undefined, onClose: () => undefined, onReveal: () => undefined, revealBusy: false, revealError: null, ...over });
// The kit Modal (in `Overlay`) portals and renders nothing on the server: `OverlayView` is the Dialog, so render the Dialog's content.
const dialogOf = (over: Partial<OverlayViewProps> = {}): ReactElement<{ children: unknown; [k: string]: unknown }> => OverlayView(props(over)) as ReactElement<{ children: unknown; [k: string]: unknown }>;
const html = (over: Partial<OverlayViewProps> = {}): string => renderToStaticMarkup(<>{dialogOf(over).props.children as never}</>);

describe('overlay helpers', () => {
  it('addresses media by asset id and variant only', () => {
    expect(mediaUrl('p1', 'a1', 'original')).toBe('app-media://p/p1/a1?v=original');
  });
  it('formats durations', () => {
    expect([formatDuration(1500), formatDuration(42_000), formatDuration(125_000)]).toEqual(['1.5 s', '42 s', '2 min 5 s']);
  });
  it('timing uses the last submitted attempt and the latest job id', () => {
    expect(timingOf(detail)).toEqual({ submittedAt: 7000, finishedAt: 62_000, durationMs: 55_000, providerJobId: 'cgt-abc' });
    expect(timingOf({ take: { ...detail.take, finishedAt: null }, attempts: [] })).toEqual({ submittedAt: null, finishedAt: null, durationMs: null, providerJobId: null });
  });
  it('maps states to tones', () => {
    expect([toneForState('ready'), toneForState('failed'), toneForState('unknown'), toneForState('generating'), toneForState('waiting')]).toEqual(['success', 'danger', 'warning', 'accent', 'neutral']);
  });
});

describe('OverlayView', () => {
  it('says so when the provider reported no usage, and shows reported units otherwise', () => {
    expect(html()).toContain('No usage reported');
    const out = html({ detail: { ...detail, usage: { tokens: 120 } } });
    expect(out).toContain('Usage tokens');
    expect(out).not.toContain('No usage reported');
  });

  it('shows the player on the proxy, prompt, model, timing, job id, file and attempts with their error', () => {
    const out = html();
    expect(dialogOf().props['aria-label']).toBe('Take 2 detail');
    expect(dialogOf().props['data-testid']).toBe('take-overlay');
    expect(out).toContain('src="app-media://p/p1/a1?v=proxy"');
    for (const text of ['A fox runs across a rooftop', 'seedance-2.5', 'byteplus', '720p', 'cgt-abc', '55.0 s'.replace('55.0', '55'), 'Rooftop Film/scenes/S001_rooftop/SH01/takes/T02.mp4', 'Attempt 1', 'provider_error: Generation failed']) {
      expect(out).toContain(text);
    }
  });
  it('lists the lessons the take\'s run was given, and no section without any (S21-T07)', () => {
    expect(html()).not.toContain('Lessons used');
    const out = html({ detail: { ...detail, lessonsUsed: [{ id: 'l1', text: 'Keep the jacket red.', scope: 'film' }] } });
    expect(out).toContain('Lessons used');
    expect(out).toContain('Keep the jacket red.');
  });
  it('the original variant plays the original file', () => {
    expect(html({ variant: 'original' })).toContain('src="app-media://p/p1/a1?v=original"');
  });
  it('disables Proxy when the take has none, and Reveal while busy or without a file', () => {
    const noProxy = html({ detail: { ...detail, media: { assetId: 'a1', kind: 'video', hasProxy: false } } });
    expect(noProxy).toMatch(/<button[^>]*disabled=""[^>]*><span>Proxy<\/span><\/button>/);
    expect(html()).not.toMatch(/<button[^>]*disabled=""[^>]*><span>Proxy<\/span><\/button>/);
    expect(html({ revealBusy: true })).toMatch(/disabled=""[^>]*>(<svg[^>]*>.*?<\/svg>)?<span>Reveal/s);
    expect(html({ detail: { ...detail, media: null } })).toMatch(/disabled=""[^>]*>(<svg[^>]*>.*?<\/svg>)?<span>Reveal/s);
    expect(html()).not.toMatch(/disabled=""[^>]*>(<svg[^>]*>.*?<\/svg>)?<span>Reveal/s);
  });
  it('a draft past expiresAt shows the warning and a disabled Finalize; before day 12 it shows neither warning nor a disabled button (V14-T08)', () => {
    const draft = { ...detail, take: { ...detail.take, kind: 'draft' as const, status: 'ready' as const, approvedAt: 1 } };
    const expired = html({ detail: { ...draft, expiresAt: 1000, expiryWarning: true }, onFinalize: () => undefined, now: 2000 });
    expect(expired).toContain('data-testid="expiry-warning"');
    expect(expired).toMatch(/<button[^>]*disabled=""[^>]*>Finalize<\/button>/);
    const fresh = html({ detail: { ...draft, expiresAt: 5000, expiryWarning: false }, onFinalize: () => undefined, now: 2000 });
    expect(fresh).not.toContain('expiry-warning');
    expect(fresh).not.toMatch(/<button[^>]*disabled=""[^>]*>Finalize<\/button>/);
    expect(html({ detail: { ...draft, expiresAt: 5000, expiryWarning: true }, onFinalize: () => undefined, now: 2000 })).toContain('expiry-warning');
  });
  it('an unapproved draft shows a disabled Finalize and says to approve it first (04 §6: approved -> finalizing)', () => {
    const draft = { ...detail, take: { ...detail.take, kind: 'draft' as const, status: 'ready' as const, approvedAt: null }, expiresAt: 5000, expiryWarning: false };
    const out = html({ detail: draft, onFinalize: () => undefined, now: 2000 });
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>Finalize<\/button>/);
    expect(out).toContain('Approve this take to finalize it.');
  });
  it('the overlay sits below the title bar, so its header is not a drag region (A-U8-T03-1)', () => {
    expect(html()).toMatch(/<header/);
    expect(html()).not.toContain('data-drag-region');
  });
  it('the player has the kit PlayerBar under it and no native controls; Playback source is a single-select group', () => {
    const out = html();
    expect(out).toContain('aria-label="Take 2 player"');
    expect(out).not.toMatch(/<video[^>]*controls/);
    expect(out).toContain('aria-label="Seek"');
    expect(out).toContain('aria-label="Playback source"');
    expect(out).toMatch(/aria-pressed|aria-checked/);
  });
  it('a ready unapproved take offers Approve; an approved one shows Approved instead', () => {
    const out = html({ onApprove: () => undefined });
    expect(out).toMatch(/<button[^>]*>Approve<\/button>/);
    const approved = html({ onApprove: () => undefined, detail: { ...detail, take: { ...detail.take, approvedAt: 5 } } });
    expect(approved).not.toMatch(/<button[^>]*>Approve<\/button>/);
    expect(approved).toContain('Approved');
    expect(html({ onApprove: () => undefined, approveError: 'nope' })).toContain('nope');
  });
  it('a take without media shows an empty state and no player', () => {
    const out = html({ detail: { ...detail, media: null, take: { ...detail.take, status: 'generating', finishedAt: null } } });
    expect(out).toContain('No video yet');
    expect(out).not.toContain('<video');
  });
  it('leaks no absolute path or key', () => {
    expect(html()).not.toMatch(/\/Users\/|file:|[A-Z]:\\/);
  });
});

describe('Rewrite after a content rejection (V14-T10)', () => {
  const rejected: TakeDetailResult = {
    ...detail,
    take: { ...detail.take, status: 'failed' },
    attempts: [{ id: 'at1', number: 1, trigger: 'user', state: 'failed', error: { code: 'content_rejected', message: 'Rejected', retryable: false, at: 5000 }, createdAt: 1000, submittedAt: 2000, finishedAt: 5000, providerJobId: null }],
  };
  it('offers Rewrite only when the latest failure is content_rejected', () => {
    expect(isContentRejected(rejected.attempts)).toBe(true);
    expect(isContentRejected(detail.attempts)).toBe(false);
    expect(html({ detail: rejected, onRewrite: () => undefined })).toContain('>Rewrite<');
    expect(html({ detail, onRewrite: () => undefined })).not.toContain('>Rewrite<');
    expect(html({ detail: rejected })).not.toContain('>Rewrite<');
  });
  it('the proposal shows the change note and Accept, Edit and Dismiss, and no Generate', () => {
    const spec = {} as never;
    const out = renderToStaticMarkup(
      <RewriteProposalView proposal={{ spec, prompt: 'A fox runs softly', changeNote: 'Removed violent wording.' }} editing={false} draft="A fox runs softly" busy={false} error={null} saved={false} onAccept={() => undefined} onEdit={() => undefined} onDraft={() => undefined} onDismiss={() => undefined} />,
    );
    expect(out).toContain('Removed violent wording.');
    expect(out).toContain('A fox runs softly');
    for (const b of ['Accept', 'Edit', 'Dismiss']) expect(out).toContain(`>${b}<`);
    expect(out).not.toContain('Generate');
  });
  it('after Accept it says to press Generate and disables Accept and Edit', () => {
    const out = renderToStaticMarkup(
      <RewriteProposalView proposal={{ spec: {} as never, prompt: 'p', changeNote: 'n' }} editing={false} draft="p" busy={false} error={null} saved onAccept={() => undefined} onEdit={() => undefined} onDraft={() => undefined} onDismiss={() => undefined} />,
    );
    expect(out).toContain('Press Generate when you are ready');
    expect(out).toMatch(/disabled=""[^>]*>Accept/);
  });
});

describe('Review section mount (V9-T09)', () => {
  it('shows for a ready video take only, below the other sections', () => {
    const video = { ...detail, take: { ...detail.take, status: 'ready' as const }, media: { assetId: 'a', kind: 'video' as const, hasProxy: true } };
    expect(hasReviewSection(video)).toBe(true);
    expect(hasReviewSection({ ...video, media: { assetId: 'a', kind: 'image', hasProxy: false } })).toBe(false);
    expect(hasReviewSection({ ...video, take: { ...video.take, status: 'failed' as const } })).toBe(false);
    expect(html({ reviewPanel: <section data-testid="take-review" /> })).toContain('data-testid="take-review"');
    expect(html()).not.toContain('take-review');
  });
});

describe('overlay close button', () => {
  // closeOverlay(store = kineStore) is the real onClose: a click event passed through would be taken as the store and nothing closes.
  it('calls onClose with no arguments, never the press event', () => {
    const calls: unknown[][] = [];
    const find = (n: unknown): { props: { onPress(): void } } | null => {
      if (n === null || typeof n !== 'object') return null;
      if (Array.isArray(n)) return n.map(find).find((x) => x !== null) ?? null;
      const el = n as { props?: { 'aria-label'?: string; children?: unknown } };
      if (el.props?.['aria-label'] === 'Close') return el as { props: { onPress(): void } };
      return find(el.props?.children);
    };
    const close = find(dialogOf({ onClose: (...a: unknown[]) => void calls.push(a) }));
    expect(close).not.toBeNull();
    close!.props.onPress();
    expect(calls).toEqual([[]]);
  });
});
