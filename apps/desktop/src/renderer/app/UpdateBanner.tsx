// "Update available" banner (V15-T02, DL-30, A-V15-T02-1): not drawn in the handoff; built from `k-banner`. Download opens the
// release page in the browser (`shell.openUrl`, allow-listed in main); the app downloads and installs nothing.
import { useState } from 'react';
import type { AppUpdateAvailableEvent } from '@kine/schema';
import { getKine } from '../kine';
import { Icon, ICONS } from '../shell/icons';
import { Button, IconButton } from '../ui/kit';
import { useKine } from '../store';

export interface UpdateBannerViewProps {
  update: AppUpdateAvailableEvent;
  onDownload(url: string): void;
  onDismiss(): void;
}

export function UpdateBannerView({ update, onDownload, onDismiss }: UpdateBannerViewProps) {
  return (
    <div className="k-banner" role="status" data-shell="banner" data-banner="update-available">
      <Icon name="download" size={16} />
      <span className="k-banner__text">Update available — v{update.version}</span>
      <Button variant="secondary" size="sm" data-action="download-update" onPress={() => onDownload(update.url)}>
        Download
      </Button>
      <IconButton icon={ICONS.x} size="sm" data-action="dismiss-update" aria-label="Dismiss" onPress={onDismiss} />
    </div>
  );
}

/** The engine only reports strictly newer versions, so a different version than the dismissed one is a newer one. */
export function UpdateBanner() {
  const update = useKine((s) => s.app.updateAvailable);
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (update === undefined || update.version === dismissed) return null;
  return (
    <UpdateBannerView
      update={update}
      onDownload={(url) => void getKine().command('shell.openUrl', { url }).catch(() => undefined)}
      onDismiss={() => setDismissed(update.version)}
    />
  );
}
