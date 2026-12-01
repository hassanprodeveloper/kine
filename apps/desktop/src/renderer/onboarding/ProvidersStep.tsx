// Wizard step 3: providers and API keys (13 §2, 12 §2). Paste a key, Test it, see only the last 4.
import type { KineClient } from '@kine/schema/client';
import { Check, KeyRound, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Badge, Button, Input, Panel, type BadgeTone } from '../ui';
import { BytePlusAssetLibrary } from './BytePlusAssetLibrary';
import { detectPlatform, type CliPlatform } from './CliStep';
import styles from './OnboardingScreen.module.css';
import wizard from './WizardSteps.module.css';

const ICON = { size: 16, strokeWidth: 1.5 } as const;

export const BYTEPLUS = 'byteplus';
/** 13 §2 step 3 lists these too; no client exists for them in slice 1 (slice 9), so their rows are disabled. */
export const COMING_LATER = ['Kling', 'MiniMax', 'Google', 'OpenAI'] as const;
/** 12 §2 Windows statement, shown in onboarding. */
export const DPAPI_NOTICE = 'protected from other users, not from other apps running as the same user';

export type KeyUiStatus = 'untested' | 'testing' | 'valid' | 'invalid' | 'quota';

const TONE: Record<KeyUiStatus, BadgeTone> = { untested: 'neutral', testing: 'accent', valid: 'success', invalid: 'danger', quota: 'warning' };
const LABEL: Record<KeyUiStatus, string> = {
  untested: 'Not tested',
  testing: 'Testing...',
  valid: 'Valid',
  invalid: 'Invalid key',
  quota: 'Quota exhausted',
};

/** The only form a saved key is ever shown in: the last 4 characters (12 §2); a short key has none (Q-1-76). */
export const maskKey = (last4: string | null): string => `••••${last4 ?? ''}`;

export interface ProvidersStepViewProps {
  status: KeyUiStatus;
  hasKey: boolean;
  last4: string | null;
  draft: string;
  busy?: boolean;
  error?: string | null;
  platform: CliPlatform;
  /** Whether LLM steps are on (step 2 not skipped); carried on the root as `data-llm`. */
  llmEnabled?: boolean;
  /** Optional section under the BytePlus row (the asset library, 13 §2 step 3). */
  assetLibrary?: ReactNode;
  onDraft?(v: string): void;
  onTest?(): void;
  onRemove?(): void;
  onContinue?(): void;
}

export function ProvidersStepView(p: ProvidersStepViewProps) {
  const canTest = !p.busy && (p.draft.trim() !== '' || p.hasKey);
  return (
    <div className={styles['column']} data-step="providers" data-llm={p.llmEnabled === false ? 'off' : 'on'}>
      <h1 className={styles['heading']}>Providers</h1>
      <p className={styles['muted']}>Add the key for each service you want to create with. Keys stay on this computer, in your operating system’s protected storage.</p>
      <Panel>
        <div data-provider={BYTEPLUS} className={wizard['keyBlock']}>
          <div className={wizard['providerRow']}>
            <span className={wizard['providerName']}>BytePlus</span>
            <span data-testid="key-status" data-status={p.status}>
              <Badge tone={TONE[p.status]}>{LABEL[p.status]}</Badge>
            </span>
          </div>
          <div className={styles['stack']}>
            {p.hasKey ? (
              <div className={styles['row']}>
                <KeyRound {...ICON} />
                <span className={wizard['keyMask']} data-testid="key-mask">
                  {maskKey(p.last4)}
                </span>
                <Button variant="ghost" aria-label="Remove key" onClick={p.onRemove} disabled={p.busy}>
                  <Trash2 {...ICON} />
                  Remove
                </Button>
              </div>
            ) : null}
            <div className={styles['row']}>
              <div className={wizard['grow']}>
                <Input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="BytePlus API key"
                  placeholder={p.hasKey ? 'Paste a new key to replace it' : 'Paste your BytePlus API key'}
                  value={p.draft}
                  onChange={(e) => p.onDraft?.(e.target.value)}
                />
              </div>
              <Button variant="secondary" data-action="test-key" onClick={p.onTest} disabled={!canTest}>
                <Check {...ICON} />
                Test
              </Button>
            </div>
            {p.error ? (
              <p className={styles['error']} role="alert">
                {p.error}
              </p>
            ) : null}
          </div>
          {p.assetLibrary}
        </div>
        {COMING_LATER.map((name) => (
          <div key={name} className={`${wizard['providerRow']} ${wizard['disabled']}`} data-provider={name.toLowerCase()} aria-disabled="true">
            <span className={wizard['providerName']}>{name}</span>
            <Badge>Coming later</Badge>
          </div>
        ))}
      </Panel>
      {p.platform === 'win' ? (
        <p className={styles['muted']} data-testid="dpapi-notice">
          On Windows, saved keys are {DPAPI_NOTICE}.
        </p>
      ) : null}
      <div className={styles['actions']}>
        <Button variant="primary" onClick={p.onContinue}>
          Continue
        </Button>
      </div>
    </div>
  );
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export interface SavedKey {
  last4: string | null;
  status: KeyUiStatus;
}

/**
 * Save the pasted key (if any), then test the saved one. Reports each state through `setSaved`
 * (untested -> testing -> valid | invalid | quota); a failed test leaves it `untested` and rethrows.
 * The draft is cleared before the key is sent, so it never stays in the DOM.
 */
export async function runKeyTest(
  c: Pick<KineClient, 'command'>,
  input: { draft: string; last4: string | null },
  out: { setSaved(s: SavedKey): void; clearDraft(): void },
): Promise<void> {
  let last4 = input.last4;
  if (input.draft.trim() !== '') {
    const key = input.draft.trim();
    out.clearDraft();
    const r = await c.command('provider.saveKey', { provider: BYTEPLUS, kind: 'api_key', value: key });
    last4 = r.last4;
    out.setSaved({ last4, status: 'untested' });
  }
  out.setSaved({ last4, status: 'testing' });
  try {
    const r = await c.command('provider.testKey', { provider: BYTEPLUS });
    out.setSaved({ last4, status: 'paused' in r ? 'untested' : r.status }); // offline: the test did not run (PV6)
  } catch (e) {
    out.setSaved({ last4, status: 'untested' });
    throw e;
  }
}

export interface ProvidersStepProps {
  client?: Pick<KineClient, 'command'>;
  platform?: CliPlatform;
  llmEnabled?: boolean;
  /** The key draft kept by the setup screen, so Back keeps it (O7); without these the step keeps its own. */
  draft?: string;
  onDraft?(value: string): void;
  onDone(): void;
}

export function ProvidersStep({ client, platform, llmEnabled, draft: heldDraft, onDraft: holdDraft, onDone }: ProvidersStepProps) {
  const c = client ?? getKine();
  // Whatever was saved before (a re-run of the step) arrives in the app snapshot: last4 and status only.
  const snap = useKine((s) => s.app.providers.find((r) => r.provider === BYTEPLUS && r.kind === 'api_key'));
  const [saved, setSaved] = useState<SavedKey | null | undefined>(undefined);
  const [ownDraft, setOwnDraft] = useState('');
  const draft = heldDraft ?? ownDraft;
  const setDraft = holdDraft ?? setOwnDraft;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = saved !== undefined ? saved : snap ? { last4: snap.last4, status: snap.status } : null;

  const test = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await runKeyTest(c, { draft, last4: current?.last4 ?? null }, { setSaved, clearDraft: () => setDraft('') });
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
      await c.command('provider.removeKey', { provider: BYTEPLUS, kind: 'api_key' });
      setSaved(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ProvidersStepView
      status={current?.status ?? 'untested'}
      hasKey={current !== null}
      last4={current?.last4 ?? null}
      draft={draft}
      busy={busy}
      error={error}
      platform={platform ?? detectPlatform()}
      {...(llmEnabled !== undefined ? { llmEnabled } : {})}
      assetLibrary={<BytePlusAssetLibrary client={c} />}
      onDraft={setDraft}
      onTest={() => void test()}
      onRemove={() => void remove()}
      onContinue={onDone}
    />
  );
}
