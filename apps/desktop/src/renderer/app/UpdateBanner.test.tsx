// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { kineStore } from '../store';
import { applyFrame } from '../store/apply-frame';
import { UpdateBanner, UpdateBannerView } from './UpdateBanner';

const update = { version: '1.4.0', url: 'https://github.com/o/r/releases/tag/v1.4.0', prerelease: false, publishedAt: null };

afterEach(cleanup);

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
    render(<UpdateBannerView update={update} onDownload={onDownload} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDownload).toHaveBeenCalledWith(update.url);
    expect(onDismiss).toHaveBeenCalledOnce();
  });
  it('the store keeps the reported update; the banner is empty until then', () => {
    expect(renderToStaticMarkup(<UpdateBanner />)).toBe('');
    applyFrame(kineStore, { stream: 'app', fromSeq: 1, toSeq: 1, events: [{ type: 'app.updateAvailable', entityId: 'app', data: update } as never] });
    expect(kineStore.getState().app.updateAvailable).toEqual(update);
  });
});
