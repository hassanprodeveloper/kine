// Identity module (Task 2.11, Q-2-54): provides `identityRegistration` and resumes/clears polling with the project lifecycle.
// Project hooks run inside the open transaction (`project/hooks.ts`) and cannot own timers, so this listens to `onOpened`/`onClosed`.
import { kineError } from '../errors';
import { defineModule } from '../modules';
import { createIdentityRegistration } from './registration';

/** Strips URLs and bounds length: diagnostics never carry result or API URLs or raw provider text (07 §9). */
const scrub = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/https?:\/\/\S+/gi, '<url>').slice(0, 300);

export interface IdentityRegistrationService {
  /** Registers a locked character look (used by `look.lock` and `look.registerIdentity`). */
  start(projectId: string, lookId: string): { identityId: string; status: 'pending' | 'processing' | 'active' | 'failed' };
  /** Records a failure the caller cannot surface (e.g. a registration that could not start after `look.lock` committed). */
  noteError(where: string, e: unknown): void;
  /** Scrubbed diagnostics (same pattern as the tracker): error count and the last `where: message`, URLs removed. */
  stats(): { errors: number; lastError: string | undefined };
  /** Engine shutdown: unsubscribes and clears every project timer. */
  stop(): void;
}

declare module '../modules' {
  interface EngineServices {
    identityRegistration: IdentityRegistrationService;
  }
}

export const identityModule = defineModule({
  id: 'identity',
  dependsOn: ['project', 'app-db', 'byteplus-control-plane'],
  init(ctx) {
    const projects = ctx.get('projects');
    const diag: { errors: number; last: string | undefined } = { errors: 0, last: undefined };
    const registration = createIdentityRegistration({
      onError(where, e) {
        diag.errors++;
        diag.last = `${where}: ${scrub(e)}`;
      },
      now: () => ctx.now(),
      timers: ctx.host.timers,
      client: ctx.get('byteplusControlPlane'),
      settings: ctx.get('settings'),
    });
    const off = [projects.onOpened((p) => registration.resumeIdentityPolling(p)), projects.onClosed((id) => registration.closeProject(id))];
    ctx.provide('identityRegistration', {
      start(projectId, lookId) {
        const open = projects.current(projectId);
        if (open === undefined) throw kineError('invalid_request', 'project is not open', { at: ctx.now() });
        return registration.startIdentityRegistration(open, lookId);
      },
      noteError(where, e) {
        diag.errors++;
        diag.last = `${where}: ${scrub(e)}`;
      },
      stats: () => ({ errors: diag.errors, lastError: diag.last }),
      stop() {
        for (const f of off) f();
        registration.stop();
      },
    });
  },
  stop(ctx) {
    if (ctx.has('identityRegistration')) ctx.get('identityRegistration').stop();
  },
});

export default identityModule;
