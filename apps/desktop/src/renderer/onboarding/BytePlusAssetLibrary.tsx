// BytePlus "Asset library (Advanced Creation Rights)" section of the providers step (13 §2 step 3, DL-05, 05 §8).
// Access Key + Secret Key: pasted once, sent to the engine, kept only as vault ciphertext; the UI shows last 4 and status.
import type { KineClient } from '@kine/schema/client';
import { Check, KeyRound, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { CHARACTERS_FLAG, useDevFlag } from '../store/dev-flags';
import { Badge, ICON, type BadgeTone } from '../ui';
import { Button } from '../ui/kit/Button';
import { TextField } from '../ui/kit/TextField';
import styles from './BytePlusAssetLibrary.module.css';

const BYTEPLUS = 'byteplus';

export type AssetKeyStatus = 'untested' | 'testing' | 'valid' | 'invalid';
const TONE: Record<AssetKeyStatus, BadgeTone> = { untested: 'neutral', testing: 'accent', valid: 'success', invalid: 'danger' };
const LABEL: Record<AssetKeyStatus, string> = {
  untested: 'Not tested',
  testing: 'Testing...',
  valid: 'Access confirmed',
  invalid: 'Rejected',
};
/** 09 §9: 401 = the pair is wrong, 403 = the account lacks Advanced Creation Rights. */
export type InvalidReason = 'auth_invalid' | 'permission_denied';
export const REASON_HINT: Record<InvalidReason, string> = {
  auth_invalid: 'Rejected: check the keys.',
  permission_denied: 'Rejected: check Advanced Creation Rights.',
};

const maskKey = (last4: string | null): string => `••••${last4 ?? ''}`;

export interface SavedPart {
  last4: string | null;
}
export interface SavedPair {
  ak: SavedPart | null;
  sk: SavedPart | null;
  status: AssetKeyStatus;
  reason?: InvalidReason;
}

export interface BytePlusAssetLibraryViewProps {
  ak: SavedPart | null;
  sk: SavedPart | null;
  status: AssetKeyStatus;
  reason?: InvalidReason | undefined;
  akDraft: string;
  skDraft: string;
  busy?: boolean;
  error?: string | null;
  onAkDraft?(v: string): void;
  onSkDraft?(v: string): void;
  onTest?(): void;
  onRemove?(): void;
}

export function BytePlusAssetLibraryView(p: BytePlusAssetLibraryViewProps) {
  const hasAk = p.ak !== null || p.akDraft.trim() !== '';
  const hasSk = p.sk !== null || p.skDraft.trim() !== '';
  const canTest = !p.busy && hasAk && hasSk;
  return (
    <div className={styles['section']} data-section="byteplus-asset-library">
      <div className={styles['header']}>
        <span className={`${styles['title']} body-strong body-strong`}>Asset library (Advanced Creation Rights)</span>
        <span data-testid="asset-key-status" data-status={p.status}>
          <Badge tone={TONE[p.status]}>{LABEL[p.status]}</Badge>
        </span>
      </div>
      <p className={`${styles['help']} caption caption`}>
        Optional. An Access Key and Secret Key let Kine register a character’s locked look with BytePlus so Seedance keeps the same face. They are stored like your API key.
      </p>
      <KeyField
        label="Access Key"
        saved={p.ak}
        draft={p.akDraft}
        busy={p.busy === true}
        onDraft={p.onAkDraft}
        testid="asset-ak"
      />
      <KeyField label="Secret Key" saved={p.sk} draft={p.skDraft} busy={p.busy === true} onDraft={p.onSkDraft} testid="asset-sk" />
      {p.status === 'invalid' && p.reason ? (
        <p className={styles['error']} role="alert" data-testid="asset-key-reason">
          {REASON_HINT[p.reason]}
        </p>
      ) : null}
      {p.error ? (
        <p className={styles['error']} role="alert">
          {p.error}
        </p>
      ) : null}
      <div className={styles['actions']}>
        {p.ak !== null || p.sk !== null ? (
          <Button variant="quiet" data-action="remove-asset-keys" aria-label="Remove Access Key and Secret Key" onPress={p.onRemove} isDisabled={p.busy === true}>
            <Trash2 {...ICON} />
            Remove
          </Button>
        ) : null}
        <Button variant="secondary" data-action="test-asset-keys" onPress={p.onTest} isDisabled={!canTest}>
          <Check {...ICON} />
          Test
        </Button>
      </div>
    </div>
  );
}

function KeyField(p: { label: string; saved: SavedPart | null; draft: string; busy: boolean; onDraft: ((v: string) => void) | undefined; testid: string }) {
  return (
    <div className={styles['field']}>
      <span className={`${styles['label']} caption caption`}>{p.label}</span>
      <div className={styles['fieldRow']}>
        {p.saved !== null ? (
          <>
            <KeyRound {...ICON} />
            <span className={styles['mask']} data-testid={`${p.testid}-mask`}>
              {maskKey(p.saved.last4)}
            </span>
          </>
        ) : null}
        <div className={styles['grow']}>
          <TextField
            type="password"
            autoComplete="off"
            spellCheck="false"
            aria-label={`BytePlus ${p.label}`}
            placeholder={p.saved !== null ? `Paste a new ${p.label} to replace it` : `Paste your ${p.label}`}
            value={p.draft}
            isDisabled={p.busy}
            onChange={(v) => p.onDraft?.(v)}
          />
        </div>
      </div>
    </div>
  );
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Save the pasted Access Key and/or Secret Key (drafts are cleared before they are sent), then test the saved pair
 * with `provider.testKey {kind:'access_key'}`. Reports untested -> testing -> valid | invalid; a failed test
 * leaves `untested` and rethrows.
 */
export async function runAssetKeyTest(
  c: Pick<KineClient, 'command'>,
  input: { akDraft: string; skDraft: string; ak: SavedPart | null; sk: SavedPart | null },
  out: { set(s: SavedPair): void; clearAkDraft(): void; clearSkDraft(): void },
): Promise<void> {
  let ak = input.ak;
  let sk = input.sk;
  const akValue = input.akDraft.trim();
  const skValue = input.skDraft.trim();
  if (akValue !== '') {
    ak = { last4: (await c.command('provider.saveKey', { provider: BYTEPLUS, kind: 'access_key', value: akValue })).last4 };
    out.clearAkDraft(); // only after the save succeeded: a failed save keeps the draft for a retry
    out.set({ ak, sk, status: 'untested' });
  }
  if (skValue !== '') {
    sk = { last4: (await c.command('provider.saveKey', { provider: BYTEPLUS, kind: 'secret_key', value: skValue })).last4 };
    out.clearSkDraft();
    out.set({ ak, sk, status: 'untested' });
  }
  out.set({ ak, sk, status: 'testing' });
  try {
    const r = await c.command('provider.testKey', { provider: BYTEPLUS, kind: 'access_key' });
    if ('paused' in r) {
      out.set({ ak, sk, status: 'untested' }); // offline: the test did not run (PV6)
      return;
    }
    out.set({ ak, sk, status: r.status === 'valid' ? 'valid' : 'invalid', ...(r.reason ? { reason: r.reason } : {}) });
  } catch (e) {
    out.set({ ak, sk, status: 'untested' });
    throw e;
  }
}

/** Clears both keys (12 §2 "cleared on provider.removeKey"); the status resets. */
export async function runAssetKeyRemove(c: Pick<KineClient, 'command'>): Promise<void> {
  await c.command('provider.removeKey', { provider: BYTEPLUS, kind: 'access_key' });
  await c.command('provider.removeKey', { provider: BYTEPLUS, kind: 'secret_key' });
}

export interface BytePlusAssetLibraryProps {
  client?: Pick<KineClient, 'command'>;
}

/** Hidden while `settings.dev.flags.characters` is off (Q-2-30, Q-2-58). */
export function BytePlusAssetLibrary({ client }: BytePlusAssetLibraryProps) {
  const on = useDevFlag(CHARACTERS_FLAG);
  return on ? <AssetLibrary client={client} /> : null;
}

function AssetLibrary({ client }: BytePlusAssetLibraryProps) {
  const c = client ?? getKine();
  // Whatever was saved before arrives in the app snapshot: last4 and status only.
  const akSnap = useKine((s) => s.app.providers.find((r) => r.provider === BYTEPLUS && r.kind === 'access_key'));
  const skSnap = useKine((s) => s.app.providers.find((r) => r.provider === BYTEPLUS && r.kind === 'secret_key'));
  const [saved, setSaved] = useState<SavedPair | undefined>(undefined);
  const [akDraft, setAkDraft] = useState('');
  const [skDraft, setSkDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fromSnap: SavedPair = {
    ak: akSnap ? { last4: akSnap.last4 } : null,
    sk: skSnap ? { last4: skSnap.last4 } : null,
    status: akSnap && skSnap && akSnap.status === 'valid' && skSnap.status === 'valid' ? 'valid' : akSnap?.status === 'invalid' ? 'invalid' : 'untested',
  };
  const current = saved ?? fromSnap;

  const test = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await runAssetKeyTest(
        c,
        { akDraft, skDraft, ak: current.ak, sk: current.sk },
        {
          set: setSaved,
          clearAkDraft: () => setAkDraft(''),
          clearSkDraft: () => setSkDraft(''),
        },
      );
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await runAssetKeyRemove(c);
      setSaved({ ak: null, sk: null, status: 'untested' });
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BytePlusAssetLibraryView
      ak={current.ak}
      sk={current.sk}
      status={current.status}
      reason={current.reason}
      akDraft={akDraft}
      skDraft={skDraft}
      busy={busy}
      error={error}
      onAkDraft={setAkDraft}
      onSkDraft={setSkDraft}
      onTest={() => void test()}
      onRemove={() => void remove()}
    />
  );
}
