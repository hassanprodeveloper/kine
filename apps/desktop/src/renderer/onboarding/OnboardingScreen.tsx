// First-run setup (13 §2, wizard per the handoff, C-1): Welcome, Claude Code, Providers, Ready, in a full window with no tabs.
// Entered values are held here so Back keeps them (O7); step changes are instant (no transition class, M rules).
import { setInteractionModality } from 'react-aria-components';
import { useCallback, useEffect, useRef, useState } from 'react';
import { closeProject, openProject, skipSetup } from '../store';
import { CliStep } from './CliStep';
import { DoneStep } from './DoneStep';
import { ProvidersStep } from './ProvidersStep';
import { SetupFrame, type SetupStepId } from './SetupFrame';
import { WelcomeStep } from './WelcomeStep';

export interface OnboardingScreenProps {
  /** The step the setup opens at (the S6 fixtures, rule 5); the app opens at Welcome. */
  initialStep?: SetupStepId;
  /** Values the setup opens with, keyed by field (`byteplus` = the BytePlus key draft). */
  initialValues?: Record<string, string>;
}

/** F4 / A-U2-T04-1: the step's primary action, else what unblocks it. Null while nothing qualifies yet (e.g. the first detect is running). */
function focusTarget(root: HTMLElement): HTMLElement | null {
  const step = root.querySelector<HTMLElement>('[data-step]')?.getAttribute('data-step');
  const q = (sel: string) => root.querySelector<HTMLElement>(`[data-step] ${sel}`);
  const on = (sel: string) => q(`${sel}:not(:disabled)`);
  switch (step) {
    case 'welcome':
      return on('[data-action="get-started"]');
    case 'cli':
      return on('[data-action="continue"]') ?? on('[data-action="check-again"]');
    case 'providers':
      return on('[data-action="continue"]') ?? q('[data-key-field] input:not([readonly])');
    case 'done':
      // Wait for the provider list and drive: Open Kine is disabled until they load (D1).
      if (!root.querySelector('[data-step="done"][data-settled]')) return null;
      return on('[data-action="open-kine"]') ?? on('[data-action="add-provider"]');
    default:
      return null;
  }
}

export default function OnboardingScreen({ initialStep = 'welcome', initialValues }: OnboardingScreenProps = {}) {
  const [step, setStep] = useState<SetupStepId>(initialStep);
  const [llmEnabled, setLlmEnabled] = useState(true);
  const [values, setValues] = useState<Record<string, string>>(initialValues ?? {});
  // Stable identity: CliStep's auto-advance timer depends on it. Skip stays local state (Q-1-91).
  const onCliDone = useCallback((r: { llmEnabled: boolean }) => {
    setLlmEnabled(r.llmEnabled);
    setStep('providers');
  }, []);
  const toDone = useCallback(() => setStep('done'), []);
  const toCli = useCallback(() => setStep('cli'), []);
  const toProviders = useCallback(() => setStep('providers'), []);
  const onFinished = useCallback((projectId: string | null) => {
    if (projectId === null) closeProject();
    else openProject(projectId);
  }, []);
  // Initial focus, once per step open; waits (MutationObserver, no timer) for the step to settle and stops for good once the user presses a key or the pointer.
  const root = useRef<HTMLDivElement>(null);
  // Set once the user has pressed a key or the pointer; a step reached before that is a cold open (D2).
  const touched = useRef(false);
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const touch = () => {
      touched.current = true;
    };
    el.addEventListener('keydown', touch, true);
    el.addEventListener('pointerdown', touch, true);
    return () => {
      el.removeEventListener('keydown', touch, true);
      el.removeEventListener('pointerdown', touch, true);
    };
  }, []);
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    let done = false;
    const stop = () => {
      done = true;
      mo.disconnect();
      el.removeEventListener('keydown', stop, true);
      el.removeEventListener('pointerdown', stop, true);
    };
    const place = () => {
      if (done) return;
      const t = focusTarget(el);
      if (!t) return;
      // Cold open: mark the focus as pointer-like so the default button shows its fill, not the ring. After a key the ring stays.
      if (!touched.current) setInteractionModality('pointer');
      t.focus();
      stop();
    };
    const mo = new MutationObserver(place);
    mo.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'data-action', 'readonly', 'data-settled'] });
    el.addEventListener('keydown', stop, true);
    el.addEventListener('pointerdown', stop, true);
    place();
    return stop;
  }, [step]);
  return (
    <div ref={root} data-screen="onboarding" style={{ height: '100%' }}>
      <SetupFrame step={step} onOpenStep={setStep}>
        {step === 'welcome' ? <WelcomeStep onContinue={() => setStep('cli')} onSkip={() => skipSetup()} /> : null}
        {step === 'cli' ? <CliStep onBack={() => setStep('welcome')} onDone={onCliDone} /> : null}
        {step === 'providers' ? (
          <ProvidersStep
            llmEnabled={llmEnabled}
            draft={values['byteplus'] ?? ''}
            drafts={values}
            onDraft={(v, id = 'byteplus') => setValues((o) => ({ ...o, [id]: v }))}
            onBack={toCli}
            onDone={toDone}
          />
        ) : null}
        {step === 'done' ? <DoneStep onBack={toProviders} onAddProvider={toProviders} onFinished={onFinished} /> : null}
      </SetupFrame>
    </div>
  );
}
