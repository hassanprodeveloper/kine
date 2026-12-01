// Static view of reference/providers-skills-spec.html (1480x1780): the rules of the Providers and Skills pages and the specimens.
// Provider row states: S6-T13 (this file); the Remove key dialog text is S6-T14's RemoveKeyDialog and the skill rows S6-T15's, drawn here as specimens. Copy exactly as drawn.
import type { CSSProperties, ReactNode } from 'react';
import { ProviderRow, type ProviderRowData } from '../../providers/ProviderList';
import { removeKeyText, removeKeyTitle } from '../../providers/RemoveKeyDialog';
import { Icon } from '../../shell/icons';

const section: CSSProperties = { padding: '32px 48px', borderBottom: '1px solid var(--border)' };
const intro: CSSProperties = { font: '400 13px/18px var(--font-sans)', color: 'var(--text-muted)', margin: '4px 0 20px', maxWidth: 960 };
const list: CSSProperties = { margin: 0, paddingLeft: 18, font: '400 13px/22px var(--font-sans)', color: 'var(--text-secondary)', maxWidth: 1100 };
const PROVIDER_RULES = [
  'The list shows every provider Kine supports. A provider is Connected, Paused, Rejected or Not connected. Each shows a word and an icon.',
  'Only models from connected providers appear in model menus. Turning a model off hides it from the menus. [A]',
  'A key is masked and only its last four characters are shown. Test key, Replace and Remove key are in the detail panel. Remove key asks for confirmation.',
  'Out of credits or an invalid key pauses that provider only. An app-wide banner names it, unsent jobs stay waiting, and Resume re-tests the key.',
  'Spend is shown only when the provider reports it. It is never estimated.',
  'Offline pauses key tests; the row says so. Nothing is marked failed.',
];
const SKILL_RULES = [
  'Skills are reusable instructions Claude follows in Rewrite with Claude and in the Generate with AI sheet panel.',
  'Built-in skills are read-only and can be duplicated. Skills the user made can be edited and deleted after confirmation. [A]',
  'The enable switch applies at once. A disabled skill disappears from skill pickers. Editing uses an explicit Save skill button. [A]',
  'Import adds skills from a file the user picks. The file format is not defined yet.',
];
const UNSPECIFIED = [
  'Whether Kine skills are Claude Code skills or a Kine-only format, and the import file format.',
  'Skill scopes beyond Prompt rewrite and Sheet prompts, and the order when several skills apply.',
  'Per-project skills and sharing.',
  'What Remove key does to running generations.',
  'Provider list beyond BytePlus, Kling, MiniMax and Higgsfield, and per-provider concurrency limits.',
  'Default model per type.',
];

const base: ProviderRowData = { id: '', name: '', modelSummary: '', state: 'not_connected', reason: null, last4: null, waitingJobs: 0, running: 0, spend: null };
const SPECIMENS: ReadonlyArray<{ name: string; note: string; row: ProviderRowData; offline?: boolean; wide?: number }> = [
  { name: 'Connected', note: '', row: { ...base, id: 'byteplus', name: 'BytePlus', modelSummary: 'Seedance 2.5, Seedream 4.0', state: 'connected', last4: 'a91f' } },
  { name: 'Paused', note: 'Banner names it. Resume re-tests the key.', row: { ...base, id: 'kling', name: 'Kling', state: 'paused', reason: 'quota_exhausted', waitingJobs: 3 } },
  { name: 'Rejected', note: 'Red border and the next step.', row: { ...base, id: 'minimax', name: 'MiniMax', state: 'rejected', reason: 'auth_invalid' } },
  { name: 'Not connected', note: 'Neutral, with Add key.', row: { ...base, id: 'higgsfield', name: 'Higgsfield' } },
  { name: 'Offline', note: 'A pause, never an error.', row: { ...base, id: 'byteplus', name: 'BytePlus', state: 'connected', last4: 'a91f' }, offline: true },
];

const Caption = ({ name, note }: { name: string; note: string }) => (
  <>
    <div style={{ marginTop: 6, font: '600 12px/16px var(--font-sans)' }}>{name}</div>
    <div style={{ font: '400 11px/15px var(--font-sans)', color: 'var(--text-muted)' }}>{note}</div>
  </>
);

function SkillRow({ title, sub, badges, on, sel }: { title: string; sub: string; badges: ReactNode; on: boolean; sel?: boolean }) {
  return (
    <div className={sel ? 'k-setup k-setup--sel' : 'k-setup'}>
      <div className="k-setup__row">
        <span className="k-setup__status">
          <Icon name="skills" size={15} strokeWidth={2} />
        </span>
        <div className="k-setup__main">
          <div className="k-setup__title">{title}</div>
          <div className="k-setup__sub">{sub}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>{badges}</div>
        </div>
        <button className="k-switch" role="switch" aria-checked={on} aria-label={`Use ${title}`} />
      </div>
    </div>
  );
}

export default function ProvidersSkillsSpec() {
  const rules = (title: string, text: string, items: readonly string[]) => (
    <section style={section}>
      <div className="title">{title}</div>
      <div style={intro}>{text}</div>
      <ul style={list}>
        {items.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </section>
  );
  const yours = <span className="k-badge k-badge--brand">Yours</span>;
  const rewrite = <span className="k-badge">Prompt rewrite</span>;
  return (
    <div style={{ width: 1480, height: 1780, background: 'var(--bg)', color: 'var(--text)', fontFamily: 'var(--font-sans)', overflow: 'hidden', position: 'relative' }}>
      <div style={{ overflow: 'hidden' }}>
        {rules('Providers', 'Page for managing keys and models. Opens from the sidebar.', PROVIDER_RULES)}
        {rules('Skills', 'Page for managing reusable Claude instructions. Opens from the sidebar.', SKILL_RULES)}
        <section style={section}>
          <div className="title">Provider row states</div>
          <div style={intro}>The same row appears in setup and in Settings.</div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {SPECIMENS.map((s) => (
              <div key={s.name} style={{ width: 460 }}>
                <ProviderRow row={s.row} offline={s.offline} />
                <Caption name={s.name} note={s.note} />
              </div>
            ))}
          </div>
        </section>
        <section style={section}>
          <div className="title">Skill rows and confirmation</div>
          <div style={intro} />
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div style={{ width: 460 }}>
              <SkillRow
                title="Cinematic shot prompts"
                sub="Turns a shot idea into camera, light and lens language."
                on
                badges={
                  <>
                    {rewrite}
                    <span className="k-badge">
                      <Icon name="lock" size={12} strokeWidth={2} />
                      Built-in
                    </span>
                  </>
                }
              />
              <Caption name="Built-in, on" note="Lock badge. Read-only." />
            </div>
            <div style={{ width: 460 }}>
              <SkillRow title="Dialogue-free scenes" sub="Keeps shots silent and describes action only." on={false} badges={<>{rewrite}{yours}</>} />
              <Caption name="Yours, off" note="Disabled skills leave the pickers." />
            </div>
            <div style={{ width: 460 }}>
              <SkillRow sel title="Seedance prompt style" sub="One paragraph, one beat per shot." on badges={<>{rewrite}{yours}</>} />
              <Caption name="Selected" note="Brand border. Opens the editor." />
            </div>
            <div style={{ width: 440 }}>
              <div className="k-dialog" style={{ width: 440 }}>
                <div className="k-dialog__title">{removeKeyTitle('BytePlus')}</div>
                <div className="k-dialog__text">{removeKeyText(['Seedance 2.5', 'Seedream 4.0'])}</div>
                <div className="k-dialog__actions">
                  <button className="k-btn k-btn--ghost k-btn--sm">Cancel</button>
                  <button className="k-btn k-btn--danger k-btn--sm">Remove key</button>
                </div>
              </div>
              <Caption name="Remove key dialog" note="Danger action, confirmed in a dialog." />
            </div>
          </div>
        </section>
        {rules('Unspecified', 'The design does not define these. Do not invent them.', UNSPECIFIED)}
      </div>
    </div>
  );
}
