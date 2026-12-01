// S6 static fixtures (Setup, Providers, Skills; Build amendment 6, S6 rule 5): one entry per reference screen, added by the row that builds
// the screen. Spread into FIXTURES (fixtures/index.ts). Dev and test builds only: nothing outside fixtures/ may import this folder.
import type { ComponentType } from 'react';

export const S6_FIXTURES: Record<string, () => Promise<{ default: ComponentType }>> = {
  'setup-a1-welcome': () => import('./setup-a1-welcome'),
  'setup-a2-claude-code': () => import('./setup-a2-claude-code'),
  'setup-a3-providers': () => import('./setup-a3-providers'),
  'setup-a4-storage': () => import('./setup-a4-storage'),
  'setup-a5-ready': () => import('./setup-a5-ready'),
  'setup-spec': () => import('./setup-spec'),
  'providers-list': () => import('./providers-list'),
  'providers-empty': () => import('./providers-empty'),
  'providers-add-dialog': () => import('./providers-add-dialog'),
  'skills-list-editor': () => import('./skills-list-editor'),
  'skills-picker': () => import('./skill-picker'),
  'providers-skills-spec': () => import('./providers-skills-spec'),
};

/** True for the `?fixture=` names `FixtureRoot` sends to S6LiveFixture on a live run (S6 rule 5). */
export function isS6Name(name: string): boolean {
  return /^(setup|providers|skills)-/.test(name);
}
