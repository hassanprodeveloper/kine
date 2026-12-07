import { homedir } from 'node:os';
import { defineModule } from '../../modules';
import { createClaudeSkillSource, resolveConfigDir } from '../sources/claude/index.js';
import { createSkillScanner, type SkillScanner } from './scanner.js';

declare module '../../modules' {
  interface EngineServices {
    /** Skill scan cache service (FB4-T02). */
    skillIndex: SkillScanner;
  }
}

export const skillIndexModule = defineModule({
  id: 'skill-index',
  dependsOn: ['app-db', 'llm'],
  init(ctx) {
    const settings = ctx.get('settings');
    const claude = createClaudeSkillSource({
      configDir: () => resolveConfigDir({ setting: settings.get('llm.claude-cli').configDir, env: process.env, homedir: homedir() }),
    });
    ctx.provide(
      'skillIndex',
      createSkillScanner({
        db: ctx.get('appDb'),
        sources: () => [claude],
        now: () => ctx.now(),
        onScanning(scanning, c) {
          const db = ctx.get('appDb');
          const events = ctx.get('appEvents');
          events.transaction(
            (fn) => db.sqlite.transaction(fn)(),
            () => void events.emit([{ type: 'skill.index.updated', entityId: 'skills', data: { scanning, counts: c } }]),
          );
        },
      }),
    );
  },
});

export default skillIndexModule;
