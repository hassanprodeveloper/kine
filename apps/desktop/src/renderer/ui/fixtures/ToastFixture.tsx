// `?fixture=ui-toast`: the Home shell (AppShell mounts ToastHost) with the two example toasts of components/Toast.md.
// Drives tests/behavior/G3-toast-results-only.spec.ts. No reference HTML draws a toast, so there is no PNG diff.
import { useEffect } from 'react';
import ShellHome from '../../fixtures/ShellHome';
import { toaster } from '../Toast';

let shown = false;

export default function ToastFixture() {
  useEffect(() => {
    if (shown) return;
    shown = true;
    toaster.show({ title: 'Drafts ready for review' });
    toaster.show({ title: 'Take deleted' });
  }, []);
  return <ShellHome />;
}
