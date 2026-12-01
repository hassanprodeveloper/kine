// Shots node work (S2-T13, W20, Q-1-111): `scene.splitShots` on the scene named by the node's idem key `shots:<sceneId>`.
// The step's `onSuccess` writes the shot rows and their cards with the node's `ready`.
import { kineError } from '../errors';
import { shotDurationLimit, SPLIT_SHOTS_STEP_ID } from '../llm/steps/split-shots';
import { defineNodeWork } from './define';

/** Nodes whose split is running now; a second run for the same node does nothing. */
const inflight = new Set<string>();

export const starter = defineNodeWork({
  type: 'shots',
  prepare({ project, runner, models, node, now, commandId, clientId }) {
    const at = now();
    const sceneId = node.idemKey.slice('shots:'.length);
    const scene = project.db.sqlite.prepare('SELECT slugline, summary, text FROM scene WHERE id = ?').get(sceneId) as
      | { slugline: string | null; summary: string | null; text: string | null }
      | undefined;
    if (scene === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at });
    if (models === undefined) throw kineError('internal', 'the model catalog is not available to the shot split', { at });
    const settings = project.db.sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string } | undefined;
    const projectDefault = (JSON.parse(settings?.s ?? '{}') as { defaultVideoModel?: string | null }).defaultVideoModel;
    const { catalog, appDefaultVideoModel } = models();
    const maxDurationSec = shotDurationLimit(catalog, projectDefault, appDefaultVideoModel);
    return async () => {
      if (inflight.has(node.id)) return;
      inflight.add(node.id);
      try {
        await runner.runStep(
          { project, ...(commandId !== undefined ? { commandId } : {}), ...(clientId !== undefined ? { clientId } : {}) },
          { stepId: SPLIT_SHOTS_STEP_ID, nodeId: node.id, skillsTargetId: sceneId, input: { sceneId, nodeId: node.id, ...scene, maxDurationSec } },
        );
      } finally {
        inflight.delete(node.id);
      }
    };
  },
});
