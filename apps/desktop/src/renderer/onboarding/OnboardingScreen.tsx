// First-run setup (13 §2, wizard per the handoff, C-1): Welcome, Claude Code, Providers, Storage, Ready, in a full window with no tabs.
// Entered values are held here so Back keeps them (O7); step changes are instant (no transition class, M rules).
import { useCallback, useState } from 'react';
import { closeProject, openProject, skipSetup } from '../store';
import { CliStep } from './CliStep';
import { DoneStep } from './DoneStep';
import { ProvidersStep } from './ProvidersStep';
import { SetupFrame, type SetupStepId } from './SetupFrame';
import { StorageStep } from './StorageStep';
import { WelcomeStep } from './WelcomeStep';

export interface OnboardingScreenProps {
  /** The step the setup opens at (the S6 fixtures, rule 5); the app opens at Welcome. */
  initialStep?: SetupStepId;
  /** Values the setup opens with, keyed by field (`byteplus` = the BytePlus key draft). */
  initialValues?: Record<string, string>;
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
  const toStorage = useCallback(() => setStep('storage'), []);
  const toDone = useCallback(() => setStep('done'), []);
  const toCli = useCallback(() => setStep('cli'), []);
  const toProviders = useCallback(() => setStep('providers'), []);
  const onFinished = useCallback((projectId: string | null) => {
    if (projectId === null) closeProject();
    else openProject(projectId);
  }, []);
  return (
    <div data-screen="onboarding" style={{ height: '100%' }}>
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
            onDone={toStorage}
          />
        ) : null}
        {step === 'storage' ? <StorageStep onBack={toProviders} onDone={toDone} /> : null}
        {step === 'done' ? <DoneStep onBack={toStorage} onAddProvider={toProviders} onFinished={onFinished} /> : null}
      </SetupFrame>
    </div>
  );
}
