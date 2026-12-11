// V11-T02 (DM-12): every stage and every command type is walked by walkthrough.test.ts or excluded here with a reason.
// A card that adds a command or a stage adds its entry here and in docs/film-workflow/WALKTHROUGH.md (CONVENTIONS "Demo output rule").
// Operations are listed in the order the run first dispatches them.
export const WALKTHROUGH: { stage: string; operations: string[]; queries: string[] }[] = [
  { stage: 'project', operations: ['project.create', 'project.open'], queries: [] },
  { stage: 'idea', operations: ['idea.update', 'idea.expand', 'script.generate'], queries: [] },
  {
    stage: 'script',
    operations: ['script.paste', 'treatment.write', 'treatment.update', 'script.approve', 'script.review'],
    queries: ['project.stages', 'treatment.get', 'director.story', 'treatment.differ', 'project.next'],
  },
  { stage: 'scenes', operations: ['scene.approve'], queries: ['project.stages', 'project.next'] },
  {
    stage: 'scene',
    operations: ['scene.writeBible', 'scene.setBible', 'scene.writePlan', 'scene.setPlan', 'scene.confirmPlan', 'scene.reopenPlan'],
    queries: ['project.next'],
  },
  {
    stage: 'shot',
    operations: ['scene.generateVideos', 'shot.setCuts', 'undo', 'redo', 'scene.pack', 'shot.writePrompts', 'media.import', 'take.runQc', 'take.review', 'take.writeEndState', 'take.setEndState', 'take.select', 'take.approve'],
    queries: ['scene.packPreview', 'shot.promptPreview', 'project.next'],
  },
  { stage: 'sound plan', operations: ['scene.writeSoundPlan'], queries: ['project.next'] },
  { stage: 'director review', operations: ['director.review'], queries: ['project.next'] },
  { stage: 'credits', operations: ['credits.writeManifest'], queries: ['project.next'] },
  {
    stage: 'workspace',
    operations: ['project.setBenchmark', 'project.setDraftDefault', 'project.setPromptSwitches', 'project.setCarryContinuity', 'project.setPreferences', 'project.rename'],
    queries: [],
  },
  {
    stage: 'app level',
    operations: ['settings.update', 'onboarding.complete', 'project.resume', 'skill.save', 'skill.duplicate', 'skill.setEnabled', 'skill.select'],
    queries: ['skill.list'],
  },
  {
    stage: 'entities',
    operations: ['scene.create', 'scene.update', 'scene.reorder', 'scene.delete', 'subject.create', 'subject.update', 'look.create', 'look.update', 'look.delete', 'subject.delete', 'credits.upsert', 'credits.delete'],
    queries: [],
  },
  {
    stage: 'structure',
    operations: ['sequence.update', 'sequence.split', 'sequence.moveScene', 'sequence.merge', 'shot.create', 'shot.update', 'shot.preflight', 'shot.dismissStaleChain', 'shot.reorder', 'shot.delete', 'storage.deleteUnselectedTakes', 'storage.purgeProxies'],
    queries: [],
  },
  {
    stage: 'llm steps',
    operations: ['style.derive', 'shot.check', 'shot.fixIssues', 'scene.editWithClaude', 'sheet.writePrompt', 'sheet.inspect', 'take.reportIssue', 'take.analyzeIssue', 'issue.remember'],
    queries: [],
  },
  { stage: 'edits', operations: ['editor.save', 'editor.assemble', 'editor.sync', 'editor.saveWaveform', 'idea.skip', 'node.update', 'node.place', 'canvas.arrange', 'film.updateBrief', 'film.updateGuide', 'filmContext.update', 'filmContext.update', 'style.update', 'style.setPolicy', 'scene.styleOverride', 'project.setVideoType', 'lesson.update', 'lesson.approve', 'lesson.setEnabled', 'lesson.setUseAppLessons', 'scene.setSoundPlan', 'script.duplicate', 'script.edit', 'scene.undoEdit', 'scene.reopen', 'studio.favorite', 'studio.attach', 'style.lock', 'lesson.dismiss', 'look.lock', 'look.setCrops', 'sheet.revise', 'take.contentRewrite', 'lesson.promoteToApp', 'scene.recheckFixRound', 'node.retry', 'shot.updateMany', 'card.createKeyframe', 'scene.resume', 'shot.setLook'], queries: ['film.context', 'editor.get', 'editor.waveform'] },
  {
    stage: 'exports',
    operations: ['export.takes', 'export.timeline', 'export.cancel', 'export.retryDelivery', 'export.editor'],
    queries: [],
  },
  { stage: 'close', operations: ['project.close'], queries: ['project.stages'] },
];

export const walkedTypes = (): string[] => WALKTHROUGH.flatMap((w) => w.operations);
export const walkedQueries = (): string[] => [...new Set(WALKTHROUGH.flatMap((w) => w.queries))];

export const SPEND = 'would spend on a provider; the walkthrough never calls one (a take is imported instead)';
export const OS = 'opens an OS dialog, the shell or the file manager; headless has none';
export const PROVIDER = 'needs a provider key or the real Claude CLI';
export const DESTROY = 'destroys or moves data outside the run (OS trash, a user-chosen folder)';
export const EXTERNAL = 'runs ffmpeg or another external process; the headless host has none';
/** The only reasons an entry of `EXCLUDED` may carry (spec 14 "Walkthrough (V11)"); manifest.test.ts enforces it. */
export const ALLOWED_REASONS: readonly string[] = [SPEND, PROVIDER, OS, DESTROY, EXTERNAL];
const ex = (reason: string, ...types: string[]): { type: string; reason: string }[] => types.map((type) => ({ type, reason }));

export const EXCLUDED: { type: string; reason: string }[] = [
  ...ex(SPEND, 'card.generate', 'sheet.generate', 'shots.generateDrafts', 'scene.runFixRound', 'studio.generate', 'studio.retry', 'take.revise', 'attempt.retry', 'take.finalize', 'shots.finalizeApproved', 'look.registerIdentity', 'provider.resume'),
  ...ex(OS, 'app.pickDirectory', 'app.revealDataFolder', 'media.reveal', 'export.reveal', 'export.chooseDestination', 'shell.openUrl', 'llm.openLogin', 'llm.detect', 'llm.setPath', 'project.locate', 'project.import', 'project.exportFolder', 'sheet.upload', 'skill.import'),
  ...ex(PROVIDER, 'provider.saveKey', 'provider.testAndSave', 'provider.testKey', 'llm.test', 'provider.removeKey', 'provider.updateSettings', 'attempt.confirmUnknown', 'sound.search', 'sound.import'),
  ...ex(DESTROY, 'project.trash', 'skill.delete'),
  ...ex(EXTERNAL, 'look.setVoiceRef', 'transcribe.downloadModel', 'transcribe.cancelDownload', 'transcribe.removeModel', 'transcribe.run', 'transcribe.cancel'),
];
