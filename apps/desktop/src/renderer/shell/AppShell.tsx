// The window: title bar, banner slot, left rail + content, status bar (app-shell.md; reference/*.html outer structure).
import type { ReactNode } from 'react';
import { useSettingsShortcut } from '../app/shortcuts';
import { UpdateBanner } from '../app/UpdateBanner';
import { ToastHost } from '../ui/ToastHost';
import { BannerSlot, type BannerSpec } from './Banner';
import { StatusBar, type StatusBarProps } from './StatusBar';
import { TitleBar, type TitleBarProps } from './TitleBar';

export interface AppShellProps {
  titleBar: TitleBarProps;
  banners?: readonly (BannerSpec | null | undefined)[];
  left?: ReactNode;
  status: StatusBarProps;
  children?: ReactNode;
}

export function AppShell({ titleBar, banners = [], left, status, children }: AppShellProps) {
  useSettingsShortcut();
  return (
    <div style={{ height: '100%', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'var(--font-sans)', overflow: 'hidden', position: 'relative' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
        <TitleBar {...titleBar} />
        <BannerSlot banners={banners} />
        <UpdateBanner />
        <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
          {left}
          <main style={{ flex: 1, overflow: 'auto', minWidth: 0 }}>{children}</main>
        </div>
        <StatusBar {...status} />
      </div>
      <ToastHost />
    </div>
  );
}
