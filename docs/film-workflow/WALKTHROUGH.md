# Walkthrough manifest (V11-T02)

The headless run `packages/core/src/walkthrough/walkthrough.test.ts` dispatches exactly the commands and queries below (commands in this order, queries as a set). Source: `packages/core/src/walkthrough/manifest.ts`; a test keeps this file, the manifest, the command list and the run in step. A card that adds a stage or command adds its entry in both places.

## project

Commands:

- `project.create`
- `project.open`

## idea

Commands:

- `idea.update`
- `idea.expand`
- `script.generate`

## script

Commands:

- `script.paste`
- `treatment.write`
- `treatment.update`
- `script.approve`
- `script.review`

Queries:

- `project.stages`
- `treatment.get`
- `director.story`
- `treatment.differ`
- `project.next`

## scenes

Commands:

- `scene.approve`

Queries:

- `project.stages`
- `project.next`

## scene

Commands:

- `scene.writeBible`
- `scene.setBible`
- `scene.writePlan`
- `scene.setPlan`
- `scene.confirmPlan`
- `scene.reopenPlan`

Queries:

- `project.next`

## shot

Commands:

- `scene.generateVideos`
- `shot.setCuts`
- `undo`
- `redo`
- `scene.pack`
- `shot.writePrompts`
- `media.import`
- `take.runQc`
- `take.review`
- `take.writeEndState`
- `take.setEndState`
- `take.select`
- `take.approve`

Queries:

- `scene.packPreview`
- `shot.promptPreview`
- `project.next`

## sound plan

Commands:

- `scene.writeSoundPlan`

Queries:

- `project.next`

## director review

Commands:

- `director.review`

Queries:

- `project.next`

## credits

Commands:

- `credits.writeManifest`

Queries:

- `project.next`

## workspace

Commands:

- `project.setBenchmark`
- `project.setDraftDefault`
- `project.setPromptSwitches`
- `project.setCarryContinuity`
- `project.setPreferences`
- `project.rename`

## app level

Commands:

- `settings.update`
- `onboarding.complete`
- `project.resume`
- `skill.save`
- `skill.duplicate`
- `skill.setEnabled`
- `skill.select`

Queries:

- `skill.list`

## entities

Commands:

- `scene.create`
- `scene.update`
- `scene.reorder`
- `scene.delete`
- `subject.create`
- `subject.update`
- `look.create`
- `look.update`
- `look.delete`
- `subject.delete`
- `credits.upsert`
- `credits.delete`

## structure

Commands:

- `sequence.update`
- `sequence.split`
- `sequence.moveScene`
- `sequence.merge`
- `shot.create`
- `shot.update`
- `shot.preflight`
- `shot.dismissStaleChain`
- `shot.reorder`
- `shot.delete`
- `storage.deleteUnselectedTakes`
- `storage.purgeProxies`

## llm steps

Commands:

- `style.derive`
- `shot.check`
- `shot.fixIssues`
- `scene.editWithClaude`
- `sheet.writePrompt`
- `sheet.inspect`
- `take.reportIssue`
- `take.analyzeIssue`
- `issue.remember`

## edits

Commands:

- `editor.save`
- `editor.assemble`
- `editor.sync`
- `editor.saveWaveform`
- `idea.skip`
- `node.update`
- `node.place`
- `canvas.arrange`
- `film.updateBrief`
- `film.updateGuide`
- `filmContext.update`
- `filmContext.update`
- `style.update`
- `style.setPolicy`
- `scene.styleOverride`
- `project.setVideoType`
- `lesson.update`
- `lesson.approve`
- `lesson.setEnabled`
- `lesson.setUseAppLessons`
- `scene.setSoundPlan`
- `script.duplicate`
- `script.edit`
- `scene.undoEdit`
- `scene.reopen`
- `studio.favorite`
- `studio.attach`
- `style.lock`
- `lesson.dismiss`
- `look.lock`
- `look.setCrops`
- `sheet.revise`
- `take.contentRewrite`
- `lesson.promoteToApp`
- `scene.recheckFixRound`
- `node.retry`
- `shot.updateMany`
- `card.createKeyframe`
- `scene.resume`
- `shot.setLook`

Queries:

- `film.context`
- `editor.get`
- `editor.waveform`

## exports

Commands:

- `export.takes`
- `export.timeline`
- `export.cancel`
- `export.retryDelivery`
- `export.editor`

## close

Commands:

- `project.close`

Queries:

- `project.stages`

## Excluded

Each command here would spend, need a provider, open an OS dialog, destroy data outside the run, or runs an external process.

| Command | Reason |
|---|---|
| `card.generate` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `sheet.generate` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `shots.generateDrafts` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `scene.runFixRound` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `studio.generate` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `studio.retry` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `take.revise` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `attempt.retry` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `take.finalize` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `shots.finalizeApproved` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `look.registerIdentity` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `provider.resume` | would spend on a provider; the walkthrough never calls one (a take is imported instead) |
| `app.pickDirectory` | opens an OS dialog, the shell or the file manager; headless has none |
| `app.revealDataFolder` | opens an OS dialog, the shell or the file manager; headless has none |
| `media.reveal` | opens an OS dialog, the shell or the file manager; headless has none |
| `export.reveal` | opens an OS dialog, the shell or the file manager; headless has none |
| `export.chooseDestination` | opens an OS dialog, the shell or the file manager; headless has none |
| `shell.openUrl` | opens an OS dialog, the shell or the file manager; headless has none |
| `llm.openLogin` | opens an OS dialog, the shell or the file manager; headless has none |
| `llm.detect` | opens an OS dialog, the shell or the file manager; headless has none |
| `llm.setPath` | opens an OS dialog, the shell or the file manager; headless has none |
| `project.locate` | opens an OS dialog, the shell or the file manager; headless has none |
| `project.import` | opens an OS dialog, the shell or the file manager; headless has none |
| `project.exportFolder` | opens an OS dialog, the shell or the file manager; headless has none |
| `sheet.upload` | opens an OS dialog, the shell or the file manager; headless has none |
| `skill.import` | opens an OS dialog, the shell or the file manager; headless has none |
| `provider.saveKey` | needs a provider key or the real Claude CLI |
| `provider.testAndSave` | needs a provider key or the real Claude CLI |
| `provider.testKey` | needs a provider key or the real Claude CLI |
| `llm.test` | needs a provider key or the real Claude CLI |
| `provider.removeKey` | needs a provider key or the real Claude CLI |
| `provider.updateSettings` | needs a provider key or the real Claude CLI |
| `attempt.confirmUnknown` | needs a provider key or the real Claude CLI |
| `sound.search` | needs the user's own Freesound key and the network (E5-T05a) |
| `sound.import` | needs the user's own Freesound key and the network (E5-T05a) |
| `project.trash` | destroys or moves data outside the run (OS trash, a user-chosen folder) |
| `skill.delete` | destroys or moves data outside the run (OS trash, a user-chosen folder) |
| `look.setVoiceRef` | runs ffmpeg or another external process; the headless host has none |
| `transcribe.downloadModel` | downloads a model from Hugging Face; the headless walkthrough makes no network call |
| `transcribe.cancelDownload` | acts only on a running model download (E8-T01b), which the walkthrough never starts |
| `transcribe.removeModel` | removes files under the app-level model folder, outside the walkthrough film |
| `transcribe.run` | decodes with ffmpeg and runs a local model in a worker; the headless host has neither (E8-T01c) |
| `transcribe.cancel` | acts only on a running transcription, which the walkthrough never starts (E8-T01c) |
