import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// No DOM here: React's state hooks are replaced by a slot array, and the screen function is called again after each handler,
// so the handlers the screen passes down (S6-T10: skip wiring, reopening a done step, the held key draft) are exercised as wired.
const slots: unknown[] = [];
let cursor = 0;
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  return {
    ...actual,
    useCallback: (f: unknown) => f,
    useState: (init: unknown) => {
      const k = cursor++;
      if (!(k in slots)) slots[k] = typeof init === 'function' ? (init as () => unknown)() : init;
      return [slots[k], (v: unknown) => void (slots[k] = typeof v === 'function' ? (v as (o: unknown) => unknown)(slots[k]) : v)];
    },
  };
});
const skipSetup = vi.fn();
vi.mock('../store', async (orig) => ({ ...(await orig<typeof import('../store')>()), skipSetup: (...a: unknown[]) => skipSetup(...a) }));

import OnboardingScreen, { type OnboardingScreenProps } from './OnboardingScreen';
import { CliStep } from './CliStep';
import { ProvidersStep } from './ProvidersStep';
import { SetupFrame, SetupSteps, type StepperStepId } from './SetupFrame';
import { WelcomeStep } from './WelcomeStep';

type El = ReactElement<Record<string, unknown>>;
const frame = (props?: OnboardingScreenProps): El => {
  cursor = 0;
  return (OnboardingScreen(props ?? {}) as El).props['children'] as El;
};
const childOf = (el: El, type: unknown): El | undefined => {
  const kids = ([] as ReactNode[]).concat(el.props['children'] as ReactNode);
  return kids.find((k): k is El => isValidElement(k) && k.type === type);
};
const find = (node: ReactNode, pred: (e: El) => boolean): El[] => {
  if (Array.isArray(node)) return node.flatMap((n) => find(n as ReactNode, pred));
  if (!isValidElement(node)) return [];
  const e = node as El;
  return [...(pred(e) ? [e] : []), ...find(e.props['children'] as ReactNode, pred)];
};
const stepNow = (): string => frame().props['step'] as string;

beforeEach(() => {
  slots.length = 0;
  skipSetup.mockClear();
});

describe('OnboardingScreen wiring (O3, O7)', () => {
  it('Skip for now on Welcome calls skipSetup and does not move on; Get started opens Claude Code', () => {
    const welcome = childOf(frame(), WelcomeStep)!;
    (welcome.props['onSkip'] as () => void)();
    expect(skipSetup).toHaveBeenCalledTimes(1);
    expect(stepNow()).toBe('welcome');
    (childOf(frame(), WelcomeStep)!.props['onContinue'] as () => void)();
    expect(stepNow()).toBe('cli');
    expect(skipSetup).toHaveBeenCalledTimes(1);
  });

  it('a key draft typed on Providers is still there after going back and returning', () => {
    frame({ initialStep: 'providers' });
    (childOf(frame(), ProvidersStep)!.props['onDraft'] as (v: string) => void)('typed-key');
    expect(childOf(frame(), ProvidersStep)!.props['draft']).toBe('typed-key');
    (frame().props['onOpenStep'] as (id: StepperStepId) => void)('cli');
    expect(stepNow()).toBe('cli');
    expect(childOf(frame(), ProvidersStep)).toBeUndefined();
    (childOf(frame(), CliStep)!.props['onDone'] as (r: { llmEnabled: boolean }) => void)({ llmEnabled: true });
    expect(stepNow()).toBe('providers');
    expect(childOf(frame(), ProvidersStep)!.props['draft']).toBe('typed-key');
  });

  it('opens with initialValues as the key draft', () => {
    frame({ initialStep: 'providers', initialValues: { byteplus: 'seeded' } });
    expect(childOf(frame(), ProvidersStep)!.props['draft']).toBe('seeded');
  });
});

describe('SetupFrame never draws Skip for now (U46)', () => {
  it.each(['welcome', 'cli', 'providers', 'storage', 'done'] as const)('%s frame has no Skip for now of its own', (step) => {
    expect(renderToStaticMarkup(<SetupFrame step={step}>x</SetupFrame>)).not.toContain('Skip for now');
  });
});

describe('SetupSteps reopening', () => {
  it('a done step opens itself on click and on Enter, never another one', () => {
    const onOpen = vi.fn();
    const tree = SetupSteps({ current: 'storage', onOpen }) as El;
    const item = (id: string): El => find(tree, (e) => e.props['data-step-id'] === id)[0]!;
    (item('cli').props['onClick'] as () => void)();
    expect(onOpen).toHaveBeenLastCalledWith('cli');
    (item('providers').props['onClick'] as () => void)();
    expect(onOpen).toHaveBeenLastCalledWith('providers');
    const preventDefault = vi.fn();
    (item('providers').props['onKeyDown'] as (e: unknown) => void)({ key: 'Enter', preventDefault });
    expect(onOpen).toHaveBeenLastCalledWith('providers');
    expect(onOpen).toHaveBeenCalledTimes(3);
    (item('cli').props['onKeyDown'] as (e: unknown) => void)({ key: 'a', preventDefault });
    expect(onOpen).toHaveBeenCalledTimes(3);
    expect(item('storage').props['onClick']).toBeUndefined();
    expect(item('done').props['onClick']).toBeUndefined();
  });
});
