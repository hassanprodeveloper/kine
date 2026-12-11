// Fixture registry (dev and test builds only; App.tsx gates it on __KINE_TEST_MODE__ or import.meta.env.DEV).
// Each entry renders one reference screen from static data that matches docs/kine-system-design-handoff/design/reference.
import type { ComponentType } from 'react';
import { S6_FIXTURES } from './s6';

export const FIXTURES: Record<string, () => Promise<{ default: ComponentType }>> = {
  'shell-home': () => import('./ShellHome'),
  'scene-review': () => import('./ScenePanelFixture').then((m) => ({ default: m.SceneReview })),
  'scene-approve-confirm': () => import('./ScenePanelFixture').then((m) => ({ default: m.SceneApproveConfirm })),
  'scene-approved': () => import('./ScenePanelFixture').then((m) => ({ default: m.SceneApproved })),
  'ui-dialog': () => import('../ui/fixtures/DialogFixture'),
  'ui-toast': () => import('../ui/fixtures/ToastFixture'),
  'ui-kit-spike': () => import('../ui/kit/fixtures/UiKitSpike'),
  'progress-specimen': () => import('./ProgressSpecimen'),
  'home-a-history': () => import('./HomeAHistory'),
  'home-a-empty': () => import('./HomeAEmpty'),
  'canvas-full-pipeline': () => import('./CanvasFullPipeline'),
  'canvas-node-spec': () => import('./CanvasNodeSpec'),
  'canvas-app-view': () => import('./CanvasAppView'),
  'export-dialog': () => import('./ExportDialogFixture'),
  'editor-render-golden': () => import('./EditorRenderGolden'),
  ...S6_FIXTURES,
};

/** `?fixture=<name>` from the current URL, or null. */
export function fixtureName(search: string): string | null {
  const name = new URLSearchParams(search).get('fixture');
  return name !== null && name !== '' ? name : null;
}
