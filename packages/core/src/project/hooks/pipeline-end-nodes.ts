// Film and Video editor nodes (A-10, review 2 m6): every open makes sure a project that already has a Shots node has both,
// so projects whose Shots nodes predate `scene.generateVideos` calling the same ensure get them too. Not run read-only.
import { ensurePipelineEndNodes } from '../../domain/film';
import { defineProjectHook } from '../hooks';

export const hook = defineProjectHook({
  id: 'pipeline-end-nodes',
  onOpen(tx, ctx) {
    ensurePipelineEndNodes(tx, ctx);
  },
});
