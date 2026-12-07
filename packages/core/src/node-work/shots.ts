// Shots node work (S2-T13, W20, Q-1-111): `scene.splitShots` on the scene named by the node's idem key `shots:<sceneId>`.
// The step's `onSuccess` writes the shot rows and their cards with the node's `ready`.
import { kineError } from '../errors';
import { SPLIT_SHOTS_STEP_ID } from '../llm/steps/split-shots';
import { readBible, sceneConstantsBlock } from '../scene/bible';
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
    const maxDurationSec = models()?.capabilities.durations?.max ?? null;
    const bible = readBible(project.db.sqlite, sceneId);
    const constants = bible === null ? null : sceneConstantsBlock(bible);
    return async () => {
      if (inflight.has(node.id)) return;
      inflight.add(node.id);
      try {
        await runner.runStep(
          { project, ...(commandId !== undefined ? { commandId } : {}), ...(clientId !== undefined ? { clientId } : {}) },
          { stepId: SPLIT_SHOTS_STEP_ID, nodeId: node.id, skillsTargetId: sceneId, input: { sceneId, nodeId: node.id, ...scene, maxDurationSec, ...(constants !== null ? { constants } : {}) } },
        );
      } finally {
        inflight.delete(node.id);
      }
    };
  },
});
