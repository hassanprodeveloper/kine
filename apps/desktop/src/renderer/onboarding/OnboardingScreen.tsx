// First-run wizard shell (13 §2). Steps 1-2 live here (1.13); later steps are added by 1.15b.
import { useCallback, useState } from 'react';
import { CliStep } from './CliStep';
import styles from './OnboardingScreen.module.css';
import { WelcomeStep } from './WelcomeStep';

type StepId = 'welcome' | 'cli' | 'providers';

export default function OnboardingScreen() {
  const [step, setStep] = useState<StepId>('welcome');
  const [llmEnabled, setLlmEnabled] = useState(true);
  // Stable identity: CliStep's auto-advance timer depends on it.
  const onCliDone = useCallback((r: { llmEnabled: boolean }) => {
    setLlmEnabled(r.llmEnabled);
    setStep('providers');
  }, []);
  return (
    <main data-screen="onboarding" className={styles['screen']}>
      {step === 'welcome' ? <WelcomeStep onContinue={() => setStep('cli')} /> : null}
      {step === 'cli' ? (
        <CliStep onDone={onCliDone} />
      ) : null}
      {/* Replaced by the providers step in 1.15b. */}
      {step === 'providers' ? (
        <div className={styles['column']} data-step="providers" data-llm={llmEnabled ? 'on' : 'off'}>
          <h1 className={styles['heading']}>Providers</h1>
        </div>
      ) : null}
    </main>
  );
}
