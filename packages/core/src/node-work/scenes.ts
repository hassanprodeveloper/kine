// Scenes node work (Q-1-111): `script.extract` on the approved script version named by the node's idem key
// `scenes:<scriptVersionId>`. The step's `onSuccess` writes the scene rows and film.md v1 with the node's `ready`.
import { readFileSync } from 'node:fs';
import { kineError } from '../errors';
import { extractScript } from '../llm/steps/script-extract';
import { resolveInside } from '../storage/paths';
import { defineNodeWork } from './define';

/** Nodes whose extraction is running now; a second run for the same node does nothing. */
const inflight = new Set<string>();

export const starter = defineNodeWork({
  type: 'scenes',
  prepare({ project, runner, node, now, commandId, clientId }) {
    const at = now();
    const versionId = node.idemKey.slice('scenes:'.length);
    const version = project.db.sqlite.prepare('SELECT rel_path FROM script_version WHERE id = ?').get(versionId) as { rel_path: string } | undefined;
    if (version === undefined) throw kineError('invalid_request', `unknown script version ${versionId}`, { at });
    let text: string;
    try {
      text = readFileSync(resolveInside(project.root, version.rel_path), 'utf8');
    } catch {
      throw kineError('internal', 'The approved script file is missing or unreadable', { at });
    }
    // The Scenes skill is saved on the script node (11 §5).
    const scriptNode = project.db.sqlite.prepare("SELECT id FROM node WHERE idem_key = 'script'").get() as { id: string } | undefined;
    return async () => {
      if (inflight.has(node.id)) return;
      inflight.add(node.id);
      try {
        await extractScript(runner, { project, ...(commandId !== undefined ? { commandId } : {}), ...(clientId !== undefined ? { clientId } : {}) }, { nodeId: node.id, text, ...(scriptNode !== undefined ? { skillsTargetId: scriptNode.id } : {}) });
      } finally {
        inflight.delete(node.id);
      }
    };
  },
});
