import { homedir } from 'node:os';
import { join } from 'node:path';
import { runAppStep } from '../../llm/app-step';
import { step as triageStep } from '../../llm/steps/skills-triage';
import { defineModule } from '../../modules';
import { createClaudeSkillSource, resolveConfigDir } from '../sources/claude/index.js';
import { createSkillScanner, type SkillScanner } from './scanner.js';
import { createTriager, type Triager } from './triage.js';

declare module '../../modules' {
  interface EngineServices {
    /** Skill scan cache service (FB4-T02). */
    skillIndex: SkillScanner;
    /** Triage of pending skills (FB4-T03); `whenIdle()` lets tests await it. */
    skillTriage: Triager;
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
    const sources = () => [claude];
    ctx.provide(
      'skillTriage',
      createTriager({
        db: ctx.get('appDb'),
        sources,
        registry: ctx.get('llmRegistry'),
        runAppStep: (input, o) => runAppStep(triageStep, input, { ...o, workingDir: join(ctx.paths.userData, 'llm-app') }),
        now: () => ctx.now(),
        emit(c) {
          const db = ctx.get('appDb');
          const events = ctx.get('appEvents');
          events.transaction(
            (fn) => db.sqlite.transaction(fn)(),
            () => void events.emit([{ type: 'skill.index.updated', entityId: 'skills', data: { scanning: false, counts: c } }]),
          );
        },
      }),
    );
    ctx.provide(
      'skillIndex',
      createSkillScanner({
        db: ctx.get('appDb'),
        sources,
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
