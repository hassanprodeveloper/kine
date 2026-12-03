// Renders the app-wide toast queue in the bottom-right corner (Toast.md). Mounted once by AppShell.
import { useSyncExternalStore } from 'react';
import { Toast, toaster as appToaster, type Toaster } from './Toast';
import styles from './ToastHost.module.css';

export interface ToastHostProps {
  toaster?: Toaster;
}

export function ToastHost({ toaster = appToaster }: ToastHostProps) {
  const entries = useSyncExternalStore(toaster.subscribe, toaster.entries, toaster.entries);
  if (entries.length === 0) return null;
  return (
    <div className={styles['host']} data-shell="toasts">
      {entries.map(({ id, ...spec }) => (
        <Toast key={id} {...spec} onDismiss={() => toaster.dismiss(id)} />
      ))}
    </div>
  );
}
