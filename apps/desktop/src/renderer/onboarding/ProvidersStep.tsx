// Setup step 3, Providers (setup-a3-providers.html, setup-spec.html "Provider key field"): one `k-setup` row per provider from `provider.list`.
// A key is masked to its last four, tested only when Test key is pressed (O5), and saved only when it works (A-24: `provider.testAndSave`).
import type { KineClient } from '@kine/schema/client';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { BytePlusAssetLibrary } from './BytePlusAssetLibrary';
import { detectPlatform, type CliPlatform } from './CliStep';
import { Button } from '../ui/kit/Button';
import { TextField } from '../ui/kit/TextField';
import { SetupRow, type SetupRowState } from './SetupRow';

export const BYTEPLUS = 'byteplus';
/** 12 §2 Windows statement, shown in setup. */
export const DPAPI_NOTICE = 'protected from other users, not from other apps running as the same user';

/** One `provider.list` row, the fields setup uses (S6-T04 `ProviderListRowSchema`). */
export interface SetupProvider {
  id: string;
  name: string;
  modelSummary: string;
  state: 'connected' | 'paused' | 'rejected' | 'not_connected';
  last4: string | null;
}

/** The field value of a saved key: only the last four characters are ever shown (O5, 12 §2). */
export const maskKey = (last4: string | null): string => `••••••••••••${last4 ?? ''}`;

export const ADD_PROVIDER_LINE =
  'Add at least one provider to generate. Keys stay on this computer and are sent only to the provider they belong to. Add the rest later in Settings.';
/** The reason beside a disabled Continue (U43: the drawn A3 line). */
export const NO_PROVIDER_REASON = 'Add at least one provider to generate.';
const OFFLINE_HELP = "You're offline. Test it when you're back online.";

export const connectedCount = (rows: readonly SetupProvider[]): number => rows.filter((r) => r.state === 'connected').length;

/** The `k-setup` row state of a provider (setup-a3: works, no key, rejected; paused is A-30). */
export function rowStateOf(r: SetupProvider): SetupRowState {
  if (r.state === 'connected') return 'pass';
  if (r.state === 'rejected') return 'fail';
  if (r.state === 'paused') return 'paused';
  return 'idle';
}

export interface KeyFieldProps {
  id: string;
  name: string;
  /** The saved key's mask (last four only); the field is read-only while it shows. */
  masked: string | null;
  draft: string;
  button: string;
  /** The button opens the field for a new key instead of testing (Replace). */
  replace?: boolean;
  testing?: boolean;
  bad?: boolean;
  help?: string | null;
  onDraft?(v: string): void;
  onTest?(): void;
  onReplace?(): void;
}

/** Kit `TextField` (password) with its button (setup-spec.html "Provider key field"); the help line is the field's description, or its error when `bad` (A-U2-T03-2). */
export function KeyField(p: KeyFieldProps) {
  const act = p.replace ? p.onReplace : p.onTest;
  return (
    <div data-key-field={p.id} style={{ display: 'flex', gap: 'var(--spacing-2)', alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <TextField
          label={`${p.name} key`}
          type="password"
          autoComplete="off"
          spellCheck="false"
          placeholder={p.masked !== null ? '' : `Paste your ${p.name} key`}
          value={p.masked ?? p.draft}
          isReadOnly={p.masked !== null}
          isInvalid={p.bad === true}
          {...(p.bad && p.help ? { errorMessage: p.help } : {})}
          {...(!p.bad && p.help ? { description: p.help } : {})}
          onChange={(v) => p.onDraft?.(v)}
          onKeyDown={(e) => {
            // DUX13: Enter runs the button, never during IME composition; nothing while Replace shows (A-U2-T04-1).
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            if (p.replace || p.testing) return;
            p.onTest?.();
          }}
        />
      </div>
      {/* Aligned with the input row: the label's line plus its margin (kit Label). */}
      <div style={{ flexShrink: 0, marginTop: 'calc(var(--space-5) + var(--space-2))' }}>
        <Button
          variant="secondary"
          size="sm"
          data-action={p.replace ? 'replace-key' : 'test-key'}
          isDisabled={p.testing === true}
          onPress={act}
        >
          {p.testing ? <Icon name="loader" size={15} /> : null}
          {/* A span, so the kit's icon-only rule (svg:only-child) does not shrink the Testing button. */}
          <span>{p.button}</span>
        </Button>
      </div>
    </div>
  );
}

export interface ProviderRowViewProps {
  provider: SetupProvider;
  /** What is typed in the field; never a saved key. */
  draft: string;
  /** The key field is open for a new key although one is saved (after Replace). */
  replacing?: boolean;
  testing?: boolean;
  /** The provider-named failure of the last test (a rejected key). */
  error?: string | null;
  offline?: boolean;
  onDraft?(v: string): void;
  onTest?(): void;
  onReplace?(): void;
}

/** One provider row with its key field (copy as drawn; the field is a password input). */
export function ProviderRowView(p: ProviderRowViewProps) {
  const { provider: r } = p;
  const saved = r.last4 !== null && r.state !== 'not_connected';
  const showMask = saved && p.draft === '' && p.replacing !== true;
  const bad = p.error != null || r.state === 'rejected';
  // PV6, O6: an offline test did not run, so the row reads Paused (setup-spec.html "Paused (offline)"), never a failure.
  const paused = p.offline === true && p.error == null;
  const state = paused ? 'paused' : rowStateOf(r);
  const badgeWord = r.state === 'connected' ? 'Key works' : r.state === 'rejected' ? 'Rejected' : undefined;
  const statusIcon = paused ? undefined : r.state === 'connected' ? undefined : r.state === 'rejected' ? undefined : 'key';
  const help =
    p.error != null
      ? p.error
      : p.offline
        ? OFFLINE_HELP
        : r.state === 'connected'
          ? `Ends in ${r.last4 ?? ''}. Tested just now.`
          : r.state === 'rejected'
            ? `Key rejected by ${r.name}. Paste it again.`
            : r.state === 'paused'
              ? `Ends in ${r.last4 ?? ''}. ${r.name} is paused: quota exhausted.`
              : `Create a key in your ${r.name} account, then paste it here.`;
  const button = p.testing ? 'Testing' : showMask && r.state !== 'rejected' ? 'Replace' : 'Test key';
  const field = (
    <KeyField
      id={r.id}
      name={r.name}
      masked={showMask ? maskKey(r.last4) : null}
      draft={p.draft}
      button={button}
      replace={showMask}
      testing={p.testing === true}
      bad={bad}
      help={help}
      {...(p.onDraft ? { onDraft: p.onDraft } : {})}
      {...(p.onTest ? { onTest: p.onTest } : {})}
      {...(p.onReplace ? { onReplace: p.onReplace } : {})}
    />
  );
  return (
    <div data-provider={r.id}>
      <SetupRow
        id={r.id}
        state={state}
        title={r.name}
        sub={r.modelSummary}
        {...(badgeWord !== undefined ? { badgeWord } : {})}
        {...(statusIcon !== undefined ? { statusIcon } : {})}
        more={field}
      />
    </div>
  );
}

export interface ProvidersStepViewProps {
  rows: readonly SetupProvider[];
  drafts: Readonly<Record<string, string>>;
  replacing?: ReadonlySet<string>;
  testingId?: string | null;
  errors?: Readonly<Record<string, string>>;
  offline?: ReadonlySet<string>;
  platform: CliPlatform;
  /** Whether LLM steps are on (Claude Code step not skipped); carried on the root as `data-llm`. */
  llmEnabled?: boolean;
  /** Optional section under the BytePlus row (the asset library, behind its dev flag, U35). */
  assetLibrary?: ReactNode;
  onDraft?(id: string, v: string): void;
  onTest?(id: string): void;
  onReplace?(id: string): void;
  onBack?(): void;
  onContinue?(): void;
}

export function ProvidersStepView(p: ProvidersStepViewProps) {
  const connected = connectedCount(p.rows);
  const ready = connected >= 1;
  return (
    <div data-step="providers" data-llm={p.llmEnabled === false ? 'off' : 'on'}>
      <div className="title-lg">Add provider keys</div>
      <div className="body-lg" style={{ color: 'var(--text-muted)', margin: '6px 0 var(--spacing-6)' }} /* kine-allow: reference lead offset 6px (region diff) */>
        Bring your own keys. Kine lists only the models from providers you connect.
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)' }}>
        {p.rows.map((r) => (
          <div key={r.id}>
            <ProviderRowView
              provider={r}
              draft={p.drafts[r.id] ?? ''}
              replacing={p.replacing?.has(r.id) === true}
              testing={p.testingId === r.id}
              error={p.errors?.[r.id] ?? null}
              offline={p.offline?.has(r.id) === true}
              onDraft={(v) => p.onDraft?.(r.id, v)}
              onTest={() => p.onTest?.(r.id)}
              onReplace={() => p.onReplace?.(r.id)}
            />
            {r.id === BYTEPLUS ? p.assetLibrary : null}
          </div>
        ))}
      </div>
      <div className="k-node__sub" style={{ marginTop: 'var(--spacing-3)', whiteSpace: 'normal',
        font: '400 13px/18px var(--font-sans)' }}>
        {ADD_PROVIDER_LINE}
      </div>
      {p.platform === 'win' ? (
        <div className="k-node__sub" style={{ marginTop: 'var(--spacing-2)', whiteSpace: 'normal' }} data-testid="dpapi-notice">
          On Windows, saved keys are {DPAPI_NOTICE}.
        </div>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-3)', marginTop: 'var(--spacing-8)' }}>
        <Button variant="quiet" data-action="back" onPress={p.onBack}>
          Back
        </Button>
        <span style={{ flex: 1 }} />
        <span className="k-node__sub" style={{ font: '400 13px/16px var(--font-sans)' }} data-testid="connected-count">
          {`${connected} of ${p.rows.length} connected`}
        </span>
        <Button variant="primary" data-action="continue" isDisabled={!ready} onPress={p.onContinue}>
          Continue
        </Button>
      </div>
    </div>
  );
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * One Test key press (O5, A-24): the pasted key goes to `provider.testAndSave` and nowhere else; nothing tests a key on its own.
 * Returns what the row shows afterwards. The key leaves the draft before it is sent, so it never stays in the DOM.
 */
export async function testProviderKey(
  c: Pick<KineClient, 'command'>,
  id: string,
  draft: string,
  out: { clearDraft(): void; restoreDraft(v: string): void },
): Promise<{ kind: 'saved' } | { kind: 'offline' } | { kind: 'failed'; message: string }> {
  const key = draft.trim();
  if (key === '') return { kind: 'failed', message: '' };
  out.clearDraft();
  try {
    const r = await c.command('provider.testAndSave', { provider: id, value: key });
    if (r !== null && typeof r === 'object' && 'paused' in r) {
      out.restoreDraft(draft); // offline: the test did not run, nothing was saved (PV6)
      return { kind: 'offline' };
    }
    return { kind: 'saved' };
  } catch (e) {
    return { kind: 'failed', message: messageOf(e) };
  }
}

export interface ProvidersStepProps {
  client?: Pick<KineClient, 'command' | 'query'>;
  platform?: CliPlatform;
  llmEnabled?: boolean;
  /** The byteplus key draft kept by the setup screen, so Back keeps it (O7). */
  draft?: string;
  /** The drafts of every provider, held by the setup screen. */
  drafts?: Readonly<Record<string, string>>;
  onDraft?(value: string, id?: string): void;
  onBack?(): void;
  onDone(): void;
}

export function ProvidersStep({ client, platform, llmEnabled, draft, drafts, onDraft, onBack, onDone }: ProvidersStepProps) {
  const c = client ?? getKine();
  const [rows, setRows] = useState<SetupProvider[]>([]);
  const [ownDrafts, setOwnDrafts] = useState<Record<string, string>>({});
  const [replacing, setReplacing] = useState<ReadonlySet<string>>(new Set());
  const [testingId, setTestingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [offline, setOffline] = useState<ReadonlySet<string>>(new Set());
  const held: Record<string, string> = { ...ownDrafts, ...(drafts ?? {}), ...(draft !== undefined ? { [BYTEPLUS]: draft } : {}) };
  const setDraft = (id: string, v: string): void => {
    if (onDraft) onDraft(v, id);
    else setOwnDrafts((o) => ({ ...o, [id]: v }));
  };

  // The list is read when the step opens and after a Test key; never on a timer (A-21, O4).
  const load = useCallback(async (): Promise<void> => {
    const r = await c.query('provider.list', {});
    setRows(r.providers);
  }, [c]);
  useEffect(() => {
    void load().catch((e: unknown) => setErrors((o) => ({ ...o, '': messageOf(e) })));
  }, [load]);

  const test = async (id: string): Promise<void> => {
    const typed = held[id] ?? '';
    if (typed.trim() === '') return;
    setTestingId(id);
    setErrors((o) => ({ ...o, [id]: '' }));
    const out = await testProviderKey(c, id, typed, { clearDraft: () => setDraft(id, ''), restoreDraft: (v) => setDraft(id, v) });
    setOffline((o) => {
      const n = new Set(o);
      if (out.kind === 'offline') n.add(id);
      else n.delete(id);
      return n;
    });
    if (out.kind === 'failed') setErrors((o) => ({ ...o, [id]: out.message }));
    if (out.kind === 'saved') {
      setReplacing((o) => {
        const n = new Set(o);
        n.delete(id);
        return n;
      });
      await load().catch(() => undefined);
    }
    setTestingId(null);
  };

  const errorMap = Object.fromEntries(Object.entries(errors).filter(([, v]) => v !== ''));
  return (
    <ProvidersStepView
      rows={rows}
      drafts={held}
      replacing={replacing}
      testingId={testingId}
      errors={errorMap}
      offline={offline}
      platform={platform ?? detectPlatform()}
      {...(llmEnabled !== undefined ? { llmEnabled } : {})}
      assetLibrary={<BytePlusAssetLibrary client={c} />}
      onDraft={setDraft}
      onTest={(id) => void test(id)}
      onReplace={(id) => setReplacing((o) => new Set(o).add(id))}
      {...(onBack ? { onBack } : {})}
      onContinue={onDone}
    />
  );
}
