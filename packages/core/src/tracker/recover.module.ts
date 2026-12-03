// Engine module `recover` (Task 1.33): on every project open runs the 04 §3 recovery table (`recoverProject`) and wires the
// poll-time auto-retry (07 §7) to committed `attempt.updated` events (Q-1-40). The tracker (1.27) resumes waiting / generating
// jobs itself; this module owns submitting -> unknown, unknown slots, downloading resume and new retry attempts (Q-1-105).
import { defineModule } from '../modules';
import { createRecoverDiagnostics, onAttemptUpdated, recoverProject, type RecoverContext, type RecoverStats } from './recover';

export interface Recover {
  /** Scrubbed error counter + last message (no URLs), like `tracker.stats()` (PL-23). */
  stats(): RecoverStats;
}

declare module '../modules' {
  interface EngineServices {
    recover: Recover;
  }
}

export const recoverModule = defineModule({
  id: 'recover',
  dependsOn: ['project', 'tracker', 'downloader', 'byteplus', 'diagnostics'],
  init(ctx) {
    const diag = createRecoverDiagnostics(undefined, ctx.has('diagnostics') ? ctx.get('diagnostics') : undefined);
    ctx.provide('recover', { stats: diag.stats });
    const projects = ctx.get('projects');
    const offs = new Map<string, () => void>();
    projects.onOpened((project) => {
      if (project.readOnly) return;
      const adapters = ctx.get('byteplusAdapters');
      const rc: RecoverContext = {
        project,
        now: () => ctx.now(),
        random: Math.random,
        adapterFor: (id) => adapters.for(id),
        tracker: ctx.get('tracker'),
        downloader: ctx.get('downloader'),
        onError: diag.onError,
      };
      offs.get(project.id)?.();
      offs.set(project.id, project.events.on('attempt.updated', (e) => onAttemptUpdated(rc, e)));
      void recoverProject(rc);
    });
    projects.onClosed((id) => {
      offs.get(id)?.();
      offs.delete(id);
    });
  },
});

export default recoverModule;
