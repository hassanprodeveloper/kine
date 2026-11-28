// First-run wizard shell (13 §2). Steps 1-2 are 1.13; steps 3-6 are 1.15b.
import { useCallback, useState } from 'react';
import { closeProject, openProject } from '../store';
import { CliStep } from './CliStep';
import { DoneStep } from './DoneStep';
import { ModelsStep } from './ModelsStep';
import styles from './OnboardingScreen.module.css';
import { ProvidersStep } from './ProvidersStep';
import { StorageStep } from './StorageStep';
import { WelcomeStep } from './WelcomeStep';

type StepId = 'welcome' | 'cli' | 'providers' | 'models' | 'storage' | 'done';

export default function OnboardingScreen() {
  const [step, setStep] = useState<StepId>('welcome');
  const [llmEnabled, setLlmEnabled] = useState(true);
  // Stable identity: CliStep's auto-advance timer depends on it. Skip stays local state (Q-1-91).
  const onCliDone = useCallback((r: { llmEnabled: boolean }) => {
    setLlmEnabled(r.llmEnabled);
    setStep('providers');
  }, []);
  const toModels = useCallback(() => setStep('models'), []);
  const toStorage = useCallback(() => setStep('storage'), []);
  const toDone = useCallback(() => setStep('done'), []);
  const onFinished = useCallback((projectId: string | null) => {
    if (projectId === null) closeProject();
    else openProject(projectId);
  }, []);
  return (
    <main data-screen="onboarding" className={styles['screen']}>
      {step === 'welcome' ? <WelcomeStep onContinue={() => setStep('cli')} /> : null}
      {step === 'cli' ? <CliStep onDone={onCliDone} /> : null}
      {step === 'providers' ? <ProvidersStep llmEnabled={llmEnabled} onDone={toModels} /> : null}
      {step === 'models' ? <ModelsStep onDone={toStorage} /> : null}
      {step === 'storage' ? <StorageStep onDone={toDone} /> : null}
      {step === 'done' ? <DoneStep onFinished={onFinished} /> : null}
    </main>
  );
}
