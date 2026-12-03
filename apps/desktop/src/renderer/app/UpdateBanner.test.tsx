import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { kineStore } from '../store';
import { applyFrame } from '../store/apply-frame';
import { UpdateBanner, UpdateBannerView } from './UpdateBanner';

const update = { version: '1.4.0', url: 'https://github.com/o/r/releases/tag/v1.4.0', prerelease: false, publishedAt: null };

describe('UpdateBanner (V15-T02)', () => {
  it('shows the version, Download and Dismiss', () => {
    const html = renderToStaticMarkup(<UpdateBannerView update={update} onDownload={() => undefined} onDismiss={() => undefined} />);
    expect(html).toContain('Update available — v1.4.0');
    expect(html).toContain('Download');
    expect(html).toContain('k-banner');
  });
  it('Download passes the release url to the open path; Dismiss calls back', () => {
    const onDownload = vi.fn();
    const onDismiss = vi.fn();
    const el = UpdateBannerView({ update, onDownload, onDismiss });
    const buttons = (el.props.children as unknown[]).filter((c): c is { props: { 'data-action': string; onClick(): void } } => typeof c === 'object' && c !== null && 'props' in c && typeof (c as { props: Record<string, unknown> }).props['data-action'] === 'string');
    buttons.find((b) => b.props['data-action'] === 'download-update')?.props.onClick();
    buttons.find((b) => b.props['data-action'] === 'dismiss-update')?.props.onClick();
    expect(onDownload).toHaveBeenCalledWith(update.url);
    expect(onDismiss).toHaveBeenCalledOnce();
  });
  it('the store keeps the reported update; the banner is empty until then', () => {
    expect(renderToStaticMarkup(<UpdateBanner />)).toBe('');
    applyFrame(kineStore, { stream: 'app', fromSeq: 1, toSeq: 1, events: [{ type: 'app.updateAvailable', entityId: 'app', data: update } as never] });
    expect(kineStore.getState().app.updateAvailable).toEqual(update);
  });
});
